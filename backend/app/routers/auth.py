"""
Auth Router
  POST /auth/sync         → Validate Auth0 token, provision/return user.
                            New users get account_status=pending (need admin approval).
                            Admin emails get active + org_admin immediately.
  POST /auth/set-password → Save bcrypt password for the Auth0-authenticated user.
  POST /auth/login        → Email + password direct login (for returning users).
"""
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from pydantic import BaseModel, EmailStr
from passlib.context import CryptContext

from app.database import get_db
from app.models.user import User, UserRole, AccountStatus
from app.schemas.user import UserResponse
from app.services.auth0 import Auth0Service
from app.config import get_settings

router = APIRouter()
settings = get_settings()
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

oauth2_scheme = OAuth2PasswordBearer(
    tokenUrl=f"https://{settings.AUTH0_DOMAIN}/oauth/token",
    auto_error=False,
)


# ─── Schemas ─────────────────────────────────────────────────────────────────

class SyncResponse(BaseModel):
    user: UserResponse
    needs_password: bool   # Prompt first-time Auth0 users to set a local password
    is_new: bool           # True if this was the very first sign-in


class SetPasswordRequest(BaseModel):
    password: str


class EmailLoginRequest(BaseModel):
    email: EmailStr
    password: str


class EmailLoginResponse(BaseModel):
    user: UserResponse
    access_token: str
    token_type: str = "bearer"
    message: str = "Login successful"


# ─── Helpers ─────────────────────────────────────────────────────────────────

def _admin_emails() -> list[str]:
    return [e.strip().lower() for e in settings.ADMIN_EMAILS.split(",") if e.strip()]


async def _provision_user(
    db: AsyncSession,
    auth0_id: str,
    email: str,
    full_name: str,
    avatar_url: str | None,
) -> tuple[User, bool]:
    """
    Find or create user.  Returns (user, is_new_signup).
    - Admin emails → active + org_admin immediately.
    - Everyone else → pending until admin approves.
    """
    # 1. Lookup by auth0_id
    result = await db.execute(select(User).where(User.auth0_id == auth0_id))
    user = result.scalars().first()
    if user:
        # Sync profile fields if changed
        dirty = False
        if full_name and user.full_name != full_name:
            user.full_name = full_name; dirty = True
        if avatar_url and user.avatar_url != avatar_url:
            user.avatar_url = avatar_url; dirty = True
        if dirty:
            await db.commit()
            await db.refresh(user)
        return user, False

    # 2. Lookup by email (invited / seeded users)
    result = await db.execute(select(User).where(User.email == email.lower()))
    user = result.scalars().first()
    if user:
        user.auth0_id = auth0_id
        if avatar_url:
            user.avatar_url = avatar_url
        await db.commit()
        await db.refresh(user)
        return user, False

    # 3. New signup — determine role + status
    is_admin = email.lower() in _admin_emails()
    user = User(
        auth0_id=auth0_id,
        email=email.lower(),
        full_name=full_name or email.split("@")[0],
        avatar_url=avatar_url,
        role=UserRole.org_admin if is_admin else UserRole.employee,
        account_status=AccountStatus.active if is_admin else AccountStatus.pending,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return user, True


# ─── Endpoints ───────────────────────────────────────────────────────────────

@router.post("/sync", response_model=SyncResponse)
async def sync_auth0_user(
    token: str = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db),
):
    """
    Call this immediately after every Auth0 login.
    Creates the DB record on first sign-in, returns current status.
    """
    if not token:
        raise HTTPException(status_code=401, detail="No token provided")

    payload = await Auth0Service.validate_token(token)
    auth0_id: str = payload.get("sub", "")
    
    if not auth0_id:
        raise HTTPException(status_code=400, detail="Token missing sub claim.")

    # Fetch user details from Auth0
    import httpx
    try:
        async with httpx.AsyncClient() as client:
            userinfo_resp = await client.get(
                f"https://{settings.AUTH0_DOMAIN}/userinfo",
                headers={"Authorization": f"Bearer {token}"}
            )
            if userinfo_resp.status_code != 200:
                raise Exception(f"Userinfo failed: {userinfo_resp.text}")
            
            userinfo = userinfo_resp.json()
    except Exception as e:
        print(f"Error fetching userinfo from Auth0: {e}")
        raise HTTPException(status_code=400, detail="Failed to fetch user profile from Auth0")

    email: str = userinfo.get("email", "")
    full_name: str = userinfo.get("name", "")
    avatar_url: str | None = userinfo.get("picture")

    if not email:
        raise HTTPException(
            status_code=400,
            detail="Auth0 userinfo missing email. Ensure 'email' scope is enabled.",
        )

    user, is_new = await _provision_user(db, auth0_id, email, full_name, avatar_url)

    # Rejected users cannot log in
    if user.account_status == AccountStatus.rejected:
        raise HTTPException(status_code=403, detail="Your account request was rejected by the admin.")

    needs_password = (user.hashed_password is None)

    return SyncResponse(
        user=UserResponse.model_validate(user),
        needs_password=needs_password,
        is_new=is_new,
    )


@router.post("/set-password", response_model=UserResponse)
async def set_password(
    body: SetPasswordRequest,
    token: str = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db),
):
    """Set / update bcrypt password for the current Auth0 user."""
    if not token:
        raise HTTPException(status_code=401, detail="No token provided")
    if len(body.password) < 8:
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters.")

    payload = await Auth0Service.validate_token(token)
    auth0_id = payload.get("sub", "")

    result = await db.execute(select(User).where(User.auth0_id == auth0_id))
    user = result.scalars().first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found. Call /auth/sync first.")

    user.hashed_password = pwd_context.hash(body.password)
    await db.commit()
    await db.refresh(user)
    return user


@router.post("/login", response_model=EmailLoginResponse)
async def email_password_login(
    body: EmailLoginRequest,
    db: AsyncSession = Depends(get_db),
):
    """
    Direct email + password login. Issues a signed local JWT valid for 24h.
    """
    result = await db.execute(select(User).where(User.email == body.email.lower()))
    user = result.scalars().first()

    if not user or not user.hashed_password:
        raise HTTPException(status_code=401, detail="Invalid credentials or account not set up for password login.")

    if not pwd_context.verify(body.password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Invalid credentials.")

    if user.account_status == AccountStatus.pending:
        raise HTTPException(status_code=403, detail="Your account is pending admin approval.")
    if user.account_status == AccountStatus.rejected:
        raise HTTPException(status_code=403, detail="Your account request was rejected.")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account is deactivated.")

    # Issue a local HS256 JWT using python-jose (already installed for Auth0)
    from jose import jwt as jose_jwt
    from datetime import datetime, timezone, timedelta
    expire = datetime.now(timezone.utc) + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    token_payload = {
        "sub": str(user.id),
        "email": user.email,
        "iss": "local",
        "exp": expire,
    }
    access_token = jose_jwt.encode(token_payload, settings.SECRET_KEY, algorithm="HS256")

    return EmailLoginResponse(
        user=UserResponse.model_validate(user),
        access_token=access_token,
    )
