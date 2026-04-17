from pydantic import BaseModel, Field
from uuid import UUID
from typing import Optional


class OrgSettingsBase(BaseModel):
    # Compliance
    grace_period_days: int = Field(default=5)
    target_hours_per_day: int = Field(default=8)
    default_week_start: str = Field(default="monday")
    lock_enabled: bool = Field(default=True)
    auto_lock: bool = Field(default=True)

    # Branding
    org_name: Optional[str] = None
    org_logo_url: Optional[str] = None
    org_email: Optional[str] = None
    org_phone: Optional[str] = None
    org_website: Optional[str] = None
    org_address_line1: Optional[str] = None
    org_address_line2: Optional[str] = None
    org_city: Optional[str] = None
    org_state: Optional[str] = None
    org_country: Optional[str] = None
    org_postal_code: Optional[str] = None
    org_tax_id: Optional[str] = None

    # Timesheet template
    timesheet_header_note: Optional[str] = None
    timesheet_footer_note: Optional[str] = None
    timesheet_columns_json: Optional[str] = None


class OrgSettingsCreate(OrgSettingsBase):
    pass


class OrgSettingsUpdate(BaseModel):
    grace_period_days: Optional[int] = None
    target_hours_per_day: Optional[int] = None
    default_week_start: Optional[str] = None
    lock_enabled: Optional[bool] = None
    auto_lock: Optional[bool] = None
    org_name: Optional[str] = None
    org_logo_url: Optional[str] = None
    org_email: Optional[str] = None
    org_phone: Optional[str] = None
    org_website: Optional[str] = None
    org_address_line1: Optional[str] = None
    org_address_line2: Optional[str] = None
    org_city: Optional[str] = None
    org_state: Optional[str] = None
    org_country: Optional[str] = None
    org_postal_code: Optional[str] = None
    org_tax_id: Optional[str] = None
    timesheet_header_note: Optional[str] = None
    timesheet_footer_note: Optional[str] = None
    timesheet_columns_json: Optional[str] = None


class OrgSettingsResponse(OrgSettingsBase):
    id: UUID

    class Config:
        from_attributes = True
