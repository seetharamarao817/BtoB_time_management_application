import uuid
import enum
from datetime import datetime, date, timezone
from sqlalchemy import String, Text, ForeignKey, DateTime, Date, Enum as PgEnum, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.dialects.postgresql import UUID
from app.database import Base


class SubmissionStatus(str, enum.Enum):
    draft = "draft"
    submitted = "submitted"
    approved = "approved"
    rejected = "rejected"


class WeeklySubmission(Base):
    __tablename__ = "weekly_submissions"
    __table_args__ = (
        # One submission per user per week
        UniqueConstraint("user_id", "week_start_date", name="uq_user_week_submission"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    week_start_date: Mapped[date] = mapped_column(Date, nullable=False)
    week_end_date: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[SubmissionStatus] = mapped_column(
        PgEnum(SubmissionStatus, name="submission_status", create_type=True),
        nullable=False,
        default=SubmissionStatus.draft,
    )
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Calculated as week_end_date + org_settings.grace_period_days
    lock_date: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Base64-encoded PNG from signature pad
    employee_signature: Mapped[str | None] = mapped_column(Text, nullable=True)
    # URL for the branded PDF generated when the submission is created (employee sig only)
    submitted_pdf_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    # URL for the co-signed PDF generated on approval (employee + manager sig)
    export_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Timestamp when the submission was approved
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc)
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="submissions")
    approvals: Mapped[list["ManagerApproval"]] = relationship(
        "ManagerApproval", back_populates="submission", cascade="all, delete-orphan", lazy="selectin"
    )

    def __repr__(self) -> str:
        return f"<WeeklySubmission id={self.id} user={self.user_id} week={self.week_start_date}>"
