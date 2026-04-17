import uuid
import enum
from datetime import datetime, timezone
from sqlalchemy import Text, ForeignKey, DateTime, Enum as PgEnum
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.dialects.postgresql import UUID
from app.database import Base


class ApprovalAction(str, enum.Enum):
    approved = "approved"
    rejected = "rejected"


class ManagerApproval(Base):
    __tablename__ = "manager_approvals"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    submission_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("weekly_submissions.id", ondelete="CASCADE"),
        nullable=False, index=True
    )
    manager_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False, index=True
    )
    action: Mapped[ApprovalAction] = mapped_column(
        PgEnum(ApprovalAction, name="approval_action", create_type=True), nullable=False
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Base64-encoded PNG from manager signature pad
    manager_signature: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Path to generated PDF artifact
    pdf_path: Mapped[str | None] = mapped_column(Text, nullable=True)
    acted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc)
    )

    # Relationships
    submission: Mapped["WeeklySubmission"] = relationship("WeeklySubmission", back_populates="approvals")
    manager: Mapped["User"] = relationship("User", foreign_keys=[manager_id])

    def __repr__(self) -> str:
        return f"<ManagerApproval id={self.id} action={self.action}>"
