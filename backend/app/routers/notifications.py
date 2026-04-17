from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_, update
from app.core.dependencies import get_db, get_current_user
from app.models.notification import Notification, NotificationType
from app.models.task import Task
from app.models.user import User
import uuid
from datetime import datetime, timezone, timedelta

router = APIRouter()


def _serialize(n: Notification) -> dict:
    """Serialize a Notification model to a safe dict."""
    return {
        "id": str(n.id),
        "title": n.title or "",
        "body": n.body or "",
        "type": n.type.value if hasattr(n.type, "value") else str(n.type),
        "is_read": n.is_read,
        "reference_id": str(n.reference_id) if n.reference_id else None,
        "reference_type": n.reference_type or None,
        "created_at": n.created_at.isoformat() if n.created_at else datetime.now(timezone.utc).isoformat(),
    }


@router.get("")  # no trailing slash — matches "/notifications"
@router.get("/")  # also match with trailing slash
async def get_notifications(
    unread_only: bool = Query(False),
    limit: int = Query(50, le=200),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Fetch notifications for the current user, newest first."""
    stmt = (
        select(Notification)
        .where(Notification.recipient_id == current_user.id)
        .order_by(Notification.created_at.desc())
        .limit(limit)
    )
    if unread_only:
        stmt = stmt.where(Notification.is_read == False)

    result = await db.execute(stmt)
    notifications = result.scalars().all()

    # Return real notifications — empty list is fine, no fake data
    return [_serialize(n) for n in notifications]


@router.post("/mark-all-read")
async def mark_all_read(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Mark all of the current user's notifications as read."""
    await db.execute(
        update(Notification)
        .where(
            and_(
                Notification.recipient_id == current_user.id,
                Notification.is_read == False,
            )
        )
        .values(is_read=True)
    )
    await db.commit()
    return {"status": "ok"}


@router.post("/{notification_id}/read")
async def mark_one_read(
    notification_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Mark a single notification as read."""
    notif = await db.get(Notification, notification_id)
    if notif and notif.recipient_id == current_user.id:
        notif.is_read = True
        await db.commit()
    return {"status": "ok"}


@router.post("/check-deadlines")
async def check_deadlines(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Check for tasks approaching deadline and create notifications if not already notified.
    Designed to run via cron or on demand.
    """
    now = datetime.now(timezone.utc)
    target = now + timedelta(days=2)

    result = await db.execute(
        select(Task).where(
            and_(
                Task.assignee_id == current_user.id,
                Task.deadline != None,
                Task.deadline <= target.date(),
            )
        )
    )
    tasks = result.scalars().all()

    created = 0
    for t in tasks:
        existing = await db.execute(
            select(Notification).where(
                and_(
                    Notification.reference_id == t.id,
                    Notification.type == NotificationType.deadline_approaching,
                )
            )
        )
        if not existing.scalars().first():
            db.add(Notification(
                recipient_id=current_user.id,
                type=NotificationType.deadline_approaching,
                title="Deadline Approaching",
                body=f"Task '{t.name}' is due by {t.deadline}.",
                reference_id=t.id,
                reference_type="task",
            ))
            created += 1

    if created:
        await db.commit()
    return {"created": created}
