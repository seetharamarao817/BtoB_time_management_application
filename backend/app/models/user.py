import uuid
import enum
from datetime import datetime, timezone
from sqlalchemy import String, Boolean, DateTime, Enum as PgEnum, Text, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.dialects.postgresql import UUID
from app.database import Base
from typing import Optional


class UserRole(str, enum.Enum):
    employee = "employee"
    project_manager = "project_manager"
    org_admin = "org_admin"
    super_admin = "super_admin"


class AccountStatus(str, enum.Enum):
    pending = "pending"       # Just signed up, waiting for admin approval
    active = "active"         # Approved, can log in
    rejected = "rejected"     # Admin rejected — cannot log in


class User(Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    # Auth0 subject claim
    auth0_id: Mapped[str | None] = mapped_column(String(255), unique=True, nullable=True, index=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    full_name: Mapped[str] = mapped_column(String(255), nullable=False)
    avatar_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    department: Mapped[str | None] = mapped_column(String(255), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(64), nullable=True)
    job_title: Mapped[str | None] = mapped_column(String(255), nullable=True)
    employee_id: Mapped[str | None] = mapped_column(String(64), nullable=True)

    # ── Manager (direct line manager) ─────────────────────────────────────
    manager_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

    # ── Organisation Link (set when admin approves) ────────────────────────
    org_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    org_logo_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    signature_text: Mapped[str | None] = mapped_column(Text, nullable=True)

    role: Mapped[UserRole] = mapped_column(
        PgEnum(UserRole, name="user_role", create_type=True),
        nullable=False,
        default=UserRole.employee,
    )
    account_status: Mapped[AccountStatus] = mapped_column(
        PgEnum(AccountStatus, name="account_status", create_type=True),
        nullable=False,
        default=AccountStatus.pending,
    )
    timezone: Mapped[str] = mapped_column(String(64), nullable=False, default="UTC")
    hashed_password: Mapped[str | None] = mapped_column(String(255), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc)
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    # Relationships
    project_memberships: Mapped[list["ProjectMember"]] = relationship(
        "ProjectMember", back_populates="user", lazy="selectin"
    )
    time_entries: Mapped[list["TimeEntry"]] = relationship(
        "TimeEntry", back_populates="user", lazy="select"
    )
    submissions: Mapped[list["WeeklySubmission"]] = relationship(
        "WeeklySubmission", back_populates="user", lazy="select"
    )
    notifications: Mapped[list["Notification"]] = relationship(
        "Notification", foreign_keys="Notification.recipient_id", back_populates="recipient", lazy="select"
    )
    manager: Mapped[Optional["User"]] = relationship(
        "User", foreign_keys=[manager_id], remote_side="User.id", lazy="select"
    )
    chat_sessions: Mapped[list["ChatSession"]] = relationship(
        "ChatSession", back_populates="user", lazy="select"
    )

    def __repr__(self) -> str:
        return f"<User id={self.id} email={self.email} role={self.role} status={self.account_status}>"
