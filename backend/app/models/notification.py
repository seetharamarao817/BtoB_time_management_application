import uuid
import enum
from datetime import datetime, timezone
from sqlalchemy import String, Text, ForeignKey, DateTime, Boolean, Enum as PgEnum
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.dialects.postgresql import UUID
from app.database import Base


class NotificationType(str, enum.Enum):
    submission_received = "submission_received"
    submission_approved = "submission_approved"
    submission_rejected = "submission_rejected"
    entry_locked = "entry_locked"
    project_assigned = "project_assigned"
    project_role_changed = "project_role_changed"
    task_added = "task_added"
    deadline_approaching = "deadline_approaching"
    role_changed = "role_changed"
    manager_assigned = "manager_assigned"
    removed_from_project = "removed_from_project"
    system_info = "system_info"


class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    recipient_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    sender_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    type: Mapped[NotificationType] = mapped_column(
        PgEnum(NotificationType, name="notification_type", create_type=True), nullable=False
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    # Link to the relevant entity (e.g. submission ID)
    reference_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    reference_type: Mapped[str | None] = mapped_column(String(64), nullable=True)
    is_read: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc)
    )

    # Relationships
    recipient: Mapped["User"] = relationship(
        "User", foreign_keys=[recipient_id], back_populates="notifications"
    )
    sender: Mapped["User | None"] = relationship("User", foreign_keys=[sender_id])

    def __repr__(self) -> str:
        return f"<Notification id={self.id} type={self.type} to={self.recipient_id}>"
