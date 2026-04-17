from sqlalchemy.ext.asyncio import AsyncSession
from app.models.audit_log import AuditLog, ActionTarget
from app.models.user import User
import uuid

class AuditService:
    @staticmethod
    async def log_action(
        db: AsyncSession,
        user: User,
        action: str,
        target_type: ActionTarget,
        target_id: uuid.UUID,
        details: dict | None = None,
        ip_address: str | None = None
    ):
        log_entry = AuditLog(
            user_id=user.id,
            action=action,
            target_type=target_type,
            target_id=target_id,
            details=details,
            ip_address=ip_address
        )
        db.add(log_entry)
        await db.commit()
