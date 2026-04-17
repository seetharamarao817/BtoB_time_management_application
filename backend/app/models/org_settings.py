import uuid
import enum
from datetime import datetime, timezone
from sqlalchemy import Integer, Boolean, String, Text, Enum as PgEnum, DateTime
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.dialects.postgresql import UUID
from app.database import Base


class OrgSettings(Base):
    """
    Singleton-style table (one row per org).
    All global configuration and branding lives here.
    """
    __tablename__ = "org_settings"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    # ── Compliance & Locking ──────────────────────────────────────────────────
    # Payroll compliance: how many days after week end before entries are hard-locked
    grace_period_days: Mapped[int] = mapped_column(Integer, nullable=False, default=5)
    # Target working hours per day for productivity score denominator
    target_hours_per_day: Mapped[int] = mapped_column(Integer, nullable=False, default=8)
    # Default week start for the whole org (can be overridden per project)
    default_week_start: Mapped[str] = mapped_column(String(10), nullable=False, default="monday")
    # Whether the lock mechanism is enforced
    lock_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    # Auto-lock after grace period (no manual action required)
    auto_lock: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    # ── Organisation Branding & Identity ─────────────────────────────────────
    org_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    org_logo_url: Mapped[str | None] = mapped_column(Text, nullable=True)   # relative path under storage/
    org_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    org_phone: Mapped[str | None] = mapped_column(String(64), nullable=True)
    org_website: Mapped[str | None] = mapped_column(String(255), nullable=True)
    org_address_line1: Mapped[str | None] = mapped_column(String(255), nullable=True)
    org_address_line2: Mapped[str | None] = mapped_column(String(255), nullable=True)
    org_city: Mapped[str | None] = mapped_column(String(128), nullable=True)
    org_state: Mapped[str | None] = mapped_column(String(128), nullable=True)
    org_country: Mapped[str | None] = mapped_column(String(128), nullable=True)
    org_postal_code: Mapped[str | None] = mapped_column(String(32), nullable=True)
    org_tax_id: Mapped[str | None] = mapped_column(String(64), nullable=True)  # GST/VAT/EIN

    # ── Timesheet Template Fields (shown as header on exports) ────────────────
    timesheet_header_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    timesheet_footer_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    # JSON blob storing custom column config for the excel-like template editor
    timesheet_columns_json: Mapped[str | None] = mapped_column(Text, nullable=True)

    # ── Timestamps ────────────────────────────────────────────────────────────
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=lambda: datetime.now(timezone.utc)
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    def __repr__(self) -> str:
        return f"<OrgSettings org={self.org_name} grace={self.grace_period_days}d>"
