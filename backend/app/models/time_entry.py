import uuid
import enum
from datetime import datetime, timezone
from sqlalchemy import (
    String, Text, ForeignKey, DateTime, Enum as PgEnum,
    Integer, Index, CheckConstraint, literal_column, column
)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.dialects.postgresql import UUID, ExcludeConstraint
from app.database import Base


class WeekStatus(str, enum.Enum):
    draft = "draft"
    submitted = "submitted"
    approved = "approved"
    rejected = "rejected"


class TimeEntry(Base):
    __tablename__ = "time_entries"
    __table_args__ = (
        # Prevent overlapping time entries for the same user at the DB level.
        # Requires btree_gist PostgreSQL extension.
        # NOTE: The EXCLUDE constraint is defined in the Alembic migration using raw DDL,
        # not at the ORM level, since SQLAlchemy's ExcludeConstraint has limitations with
        # computed column expressions. The app-level check_overlap() function handles this
        # at the service level, and the DB constraint is the hard safety net.
        CheckConstraint("end_time > start_time", name="check_end_after_start"),
        # Composite index for fast weekly grid queries
        Index("ix_time_entries_user_start", "user_id", "start_time"),
        Index("ix_time_entries_project_start", "project_id", "start_time"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    task_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("tasks.id", ondelete="RESTRICT"), nullable=False
    )
    # Denormalized for performance — avoids join on every weekly grid render
    project_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projects.id", ondelete="RESTRICT"), nullable=False
    )
    # Always stored in UTC
    start_time: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    end_time: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    # Computed and stored for fast aggregation
    duration_seconds: Mapped[int] = mapped_column(Integer, nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    week_status: Mapped[WeekStatus] = mapped_column(
        PgEnum(WeekStatus, name="week_status", create_type=True),
        nullable=False,
        default=WeekStatus.draft,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc)
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="time_entries")
    task: Mapped["Task"] = relationship("Task", back_populates="time_entries")
    project: Mapped["Project"] = relationship("Project", back_populates="time_entries")

    def __repr__(self) -> str:
        return f"<TimeEntry id={self.id} user={self.user_id} {self.start_time}–{self.end_time}>"
