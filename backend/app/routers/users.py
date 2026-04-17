"""
Users Router
  GET  /users/me                → Current user profile (identity sync)
  GET  /users/                  → Admin: all active users
  GET  /users/pending           → Admin: pending approval queue
  POST /users/{uid}/approve     → Admin: approve + assign role
  POST /users/{uid}/reject      → Admin: reject user
  PATCH /users/{uid}/role       → Admin: change role
  PATCH /users/{uid}/activate   → Admin: enable/disable account
  PATCH /users/{uid}            → Admin: update user profile fields
  GET  /users/work-hours        → Admin: org-wide weekly hours
  GET  /users/{uid}/work-hours  → Admin/Manager/Self: individual hours
  GET  /users/stats/overview    → Admin: org stats card
"""
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, and_
from typing import List, Optional
import uuid
from datetime import date, timedelta
from pydantic import BaseModel

from app.schemas.user import UserResponse, ApproveUserRequest, UserUpdate
from app.core.dependencies import get_db, get_current_user
from app.services.user_service import UserService
from app.models.user import User, UserRole, AccountStatus
from app.models.time_entry import TimeEntry
from app.models.org_settings import OrgSettings

router = APIRouter()


def _assert_admin(user: User):
    if user.role not in [UserRole.org_admin, UserRole.super_admin]:
        raise HTTPException(status_code=403, detail="Admin access required")


# ─── Identity sync ────────────────────────────────────────────────────────────

@router.get("/me", response_model=UserResponse)
async def get_my_profile(current_user: User = Depends(get_current_user)):
    return current_user


class UserMeUpdate(BaseModel):
    signature_text: Optional[str] = None
    phone: Optional[str] = None

@router.patch("/me", response_model=UserResponse)
async def update_my_profile(
    body: UserMeUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """User: Update personal profile fields (like signature)"""
    if body.signature_text is not None:
        current_user.signature_text = body.signature_text
    if body.phone is not None:
        current_user.phone = body.phone
    await db.commit()
    await db.refresh(current_user)
    return current_user


# ─── Admin: user directory ────────────────────────────────────────────────────

@router.get("/", response_model=List[UserResponse])
async def list_users(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Admin: All active/approved users."""
    _assert_admin(current_user)
    result = await db.execute(
        select(User)
        .where(User.account_status == AccountStatus.active)
        .order_by(User.created_at.desc())
    )
    return result.scalars().all()


@router.get("/pending", response_model=List[UserResponse])
async def list_pending_users(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Admin: Pending sign-up requests waiting for approval."""
    _assert_admin(current_user)
    result = await db.execute(
        select(User)
        .where(User.account_status == AccountStatus.pending)
        .order_by(User.created_at.asc())   # oldest first
    )
    return result.scalars().all()


@router.post("/{user_id}/approve", response_model=UserResponse)
async def approve_user(
    user_id: uuid.UUID,
    body: ApproveUserRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Admin: Approve a pending user.
    Sets account_status=active, assigns their role and optional department.
    Propagates org_name and org_logo_url from OrgSettings.
    """
    _assert_admin(current_user)
    user = await db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if user.account_status == AccountStatus.rejected:
        raise HTTPException(status_code=400, detail="User was already rejected. Activate them instead.")

    user.account_status = AccountStatus.active
    user.role = body.role
    if body.department is not None:
        user.department = body.department
    if body.job_title is not None:
        user.job_title = body.job_title
    if body.employee_id is not None:
        user.employee_id = body.employee_id

    # Propagate org branding
    org_result = await db.execute(select(OrgSettings))
    org_settings = org_result.scalars().first()
    if org_settings:
        user.org_name = org_settings.org_name
        user.org_logo_url = org_settings.org_logo_url

    await db.commit()
    await db.refresh(user)
    return user


@router.post("/{user_id}/reject", response_model=UserResponse)
async def reject_user(
    user_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Admin: Reject a pending sign-up request."""
    _assert_admin(current_user)
    user = await db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    user.account_status = AccountStatus.rejected
    await db.commit()
    await db.refresh(user)
    return user


@router.patch("/{user_id}/role", response_model=UserResponse)
async def update_user_role(
    user_id: uuid.UUID,
    new_role: UserRole,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Admin: Change an active user's role."""
    _assert_admin(current_user)
    if user_id == current_user.id and current_user.role == UserRole.super_admin:
        raise HTTPException(status_code=400, detail="Cannot change your own super_admin role")

    updated = await UserService.update_user_role(db, user_id, new_role)
    if not updated:
        raise HTTPException(status_code=404, detail="User not found")
    return updated


@router.patch("/{user_id}/activate", response_model=UserResponse)
async def toggle_active(
    user_id: uuid.UUID,
    is_active: bool,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Admin: Enable or disable a user account."""
    _assert_admin(current_user)
    user = await db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    user.is_active = is_active
    await db.commit()
    await db.refresh(user)
    return user


@router.patch("/{user_id}", response_model=UserResponse)
async def update_user(
    user_id: uuid.UUID,
    body: UserUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Admin: Update a user's profile fields (department, job_title, employee_id, etc)."""
    _assert_admin(current_user)
    user = await db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    for key, value in body.model_dump(exclude_unset=True).items():
        setattr(user, key, value)
    await db.commit()
    await db.refresh(user)
    return user


class ChangeRoleBody(BaseModel):
    new_role: UserRole


@router.patch("/{user_id}/change-role", response_model=UserResponse)
async def change_user_role(
    user_id: uuid.UUID,
    body: ChangeRoleBody,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Admin: Change a user's org role and send them a notification."""
    _assert_admin(current_user)
    user = await db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    old_role = user.role.value
    user.role = body.new_role

    from app.models.notification import Notification, NotificationType
    role_label = body.new_role.value.replace("_", " ").title()
    notif = Notification(
        recipient_id=user.id,
        sender_id=current_user.id,
        type=NotificationType.role_changed,
        title="Your Role Has Changed",
        body=f"Your account role has been updated from '{old_role.replace('_', ' ')}' to '{role_label}' by an administrator.",
        reference_type="user"
    )
    db.add(notif)

    await db.commit()
    await db.refresh(user)
    return user


class AssignManagerBody(BaseModel):
    manager_id: uuid.UUID | None


@router.patch("/{user_id}/assign-manager", response_model=UserResponse)
async def assign_manager(
    user_id: uuid.UUID,
    body: AssignManagerBody,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Admin: Assign (or remove) a direct manager for an employee and notify them."""
    _assert_admin(current_user)
    user = await db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if body.manager_id:
        manager = await db.get(User, body.manager_id)
        if not manager:
            raise HTTPException(status_code=404, detail="Manager user not found")
        user.manager_id = body.manager_id

        from app.models.notification import Notification, NotificationType
        notif = Notification(
            recipient_id=user.id,
            sender_id=current_user.id,
            type=NotificationType.manager_assigned,
            title="Manager Assigned",
            body=f"{manager.full_name} has been assigned as your direct manager by an administrator.",
            reference_type="user"
        )
        db.add(notif)
    else:
        user.manager_id = None

    await db.commit()
    await db.refresh(user)
    return user


# ─── Work Hours ───────────────────────────────────────────────────────────────

@router.get("/work-hours", response_model=List[dict])
async def get_all_work_hours(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
    week_start: Optional[date] = Query(None),
):
    """Admin: Aggregated work hours for every active user for the given week."""
    _assert_admin(current_user)

    if not week_start:
        today = date.today()
        week_start = today - timedelta(days=today.weekday())
    week_end = week_start + timedelta(days=7)

    stmt = (
        select(
            User.id,
            User.full_name,
            User.email,
            User.role,
            User.avatar_url,
            User.department,
            func.coalesce(func.sum(TimeEntry.duration_seconds) / 3600.0, 0.0).label("total_hours"),
        )
        .outerjoin(
            TimeEntry,
            and_(
                TimeEntry.user_id == User.id,
                TimeEntry.start_time >= week_start,
                TimeEntry.start_time < week_end,
            ),
        )
        .where(User.account_status == AccountStatus.active)
        .group_by(User.id, User.full_name, User.email, User.role, User.avatar_url, User.department)
        .order_by(func.coalesce(func.sum(TimeEntry.duration_seconds), 0).desc())
    )

    rows = (await db.execute(stmt)).all()
    return [
        {
            "user_id": str(r.id),
            "full_name": r.full_name,
            "email": r.email,
            "role": r.role,
            "avatar_url": r.avatar_url,
            "department": r.department,
            "total_hours": round(float(r.total_hours), 2),
            "week_start": week_start.isoformat(),
        }
        for r in rows
    ]


@router.get("/stats/overview", response_model=dict)
async def get_admin_stats(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Admin: Quick KPI cards for the admin dashboard."""
    _assert_admin(current_user)

    today = date.today()
    week_start = today - timedelta(days=today.weekday())

    total_active = await db.scalar(select(func.count(User.id)).where(User.account_status == AccountStatus.active)) or 0
    total_pending = await db.scalar(select(func.count(User.id)).where(User.account_status == AccountStatus.pending)) or 0
    managers = await db.scalar(
        select(func.count(User.id)).where(
            and_(User.role == UserRole.project_manager, User.account_status == AccountStatus.active)
        )
    ) or 0
    hours_week = await db.scalar(
        select(func.coalesce(func.sum(TimeEntry.duration_seconds) / 3600.0, 0))
        .where(TimeEntry.start_time >= week_start)
    ) or 0

    return {
        "total_users": total_active,
        "pending_approvals": total_pending,
        "managers": managers,
        "employees": max(0, total_active - managers),
        "org_hours_this_week": round(float(hours_week), 1),
    }


@router.get("/{user_id}/work-hours", response_model=List[dict])
async def get_user_work_hours(
    user_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
    days: int = Query(30, ge=1, le=365),
):
    """Admin/Manager/Self: last N days of time entries for a user."""
    is_privileged = current_user.role in [UserRole.org_admin, UserRole.super_admin, UserRole.project_manager]
    if not is_privileged and current_user.id != user_id:
        raise HTTPException(status_code=403, detail="Access denied")

    since = date.today() - timedelta(days=days)
    result = await db.execute(
        select(TimeEntry)
        .where(and_(TimeEntry.user_id == user_id, TimeEntry.start_time >= since))
        .order_by(TimeEntry.start_time.desc())
    )
    entries = result.scalars().all()
    return [
        {
            "id": str(e.id),
            "project_id": str(e.project_id) if e.project_id else None,
            "task_id": str(e.task_id) if e.task_id else None,
            "start_time": e.start_time.isoformat(),
            "end_time": e.end_time.isoformat() if e.end_time else None,
            "duration_hours": round(e.duration_seconds / 3600.0, 2) if e.duration_seconds else 0,
            "notes": e.notes,
            "week_status": e.week_status,
        }
        for e in entries
    ]
