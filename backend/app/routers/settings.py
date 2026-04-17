from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from typing import Optional
import os, uuid, shutil

from app.core.dependencies import get_db, get_current_user
from app.models.user import User, UserRole
from app.models.org_settings import OrgSettings
from app.schemas.org_settings import OrgSettingsUpdate, OrgSettingsResponse
from app.config import get_settings

router = APIRouter()
_cfg = get_settings()


def _assert_admin(user: User):
    if user.role not in [UserRole.org_admin, UserRole.super_admin]:
        raise HTTPException(status_code=403, detail="Admin access required")


async def get_or_create_settings(db: AsyncSession) -> OrgSettings:
    result = await db.execute(select(OrgSettings))
    settings = result.scalars().first()
    if not settings:
        settings = OrgSettings()
        db.add(settings)
        await db.commit()
        await db.refresh(settings)
    return settings


@router.get("/", response_model=OrgSettingsResponse)
async def get_org_settings(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Get the organization's settings. Available to everyone for things like week start."""
    return await get_or_create_settings(db)


@router.patch("/", response_model=OrgSettingsResponse)
async def update_org_settings(
    body: OrgSettingsUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Admin: Update organization settings."""
    _assert_admin(current_user)

    settings = await get_or_create_settings(db)

    update_data = body.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(settings, key, value)

    await db.commit()
    await db.refresh(settings)

    # When org_name or org_logo_url changes, propagate to all active users
    if "org_name" in update_data or "org_logo_url" in update_data:
        from app.models.user import AccountStatus
        from sqlalchemy import update as sa_update
        update_fields = {}
        if "org_name" in update_data:
            update_fields["org_name"] = update_data["org_name"]
        if "org_logo_url" in update_data:
            update_fields["org_logo_url"] = update_data["org_logo_url"]
        if update_fields:
            await db.execute(
                sa_update(User)
                .where(User.account_status == AccountStatus.active)
                .values(**update_fields)
            )
            await db.commit()

    return settings


@router.post("/logo", response_model=OrgSettingsResponse)
async def upload_org_logo(
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Admin: Upload organisation logo (PNG/JPG/SVG, max 2MB)."""
    _assert_admin(current_user)

    # Validate file type
    allowed = {"image/png", "image/jpeg", "image/jpg", "image/svg+xml", "image/webp"}
    if file.content_type not in allowed:
        raise HTTPException(status_code=400, detail=f"Unsupported file type: {file.content_type}")

    # Read and check size
    content = await file.read()
    if len(content) > 2 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Logo file must be ≤ 2 MB")

    # Save to storage
    logos_dir = os.path.join(_cfg.STORAGE_BASE_PATH, "logos")
    os.makedirs(logos_dir, exist_ok=True)
    ext = file.filename.rsplit(".", 1)[-1] if "." in file.filename else "png"
    filename = f"org_logo_{uuid.uuid4().hex}.{ext}"
    dest = os.path.join(logos_dir, filename)
    with open(dest, "wb") as f:
        f.write(content)

    relative_path = f"logos/{filename}"

    settings = await get_or_create_settings(db)
    settings.org_logo_url = relative_path
    await db.commit()
    await db.refresh(settings)

    # Propagate to all active users
    from app.models.user import AccountStatus
    from sqlalchemy import update as sa_update
    await db.execute(
        sa_update(User)
        .where(User.account_status == AccountStatus.active)
        .values(org_logo_url=relative_path)
    )
    await db.commit()

    return settings
