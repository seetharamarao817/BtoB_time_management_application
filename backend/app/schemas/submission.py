from pydantic import BaseModel, computed_field
import uuid
from datetime import datetime, date
from typing import Optional, List
from app.models.submission import SubmissionStatus


class SubmissionBase(BaseModel):
    week_start_date: str


class SubmissionCreate(SubmissionBase):
    employee_signature: Optional[str] = None  # base64 PNG from signature pad


class SubmissionResponse(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    week_start_date: date
    week_end_date: date
    status: SubmissionStatus
    submitted_at: Optional[datetime] = None

    # Derived from related approvals (computed below)
    approved_at: Optional[datetime] = None
    approved_by_id: Optional[uuid.UUID] = None
    rejection_reason: Optional[str] = None
    
    export_url: Optional[str] = None
    submitted_pdf_url: Optional[str] = None

    model_config = {"from_attributes": True}

    @classmethod
    def from_orm_with_approval(cls, sub: any) -> "SubmissionResponse":
        """Build response, extracting approval details from the sub.approvals list."""
        approved_at = None
        approved_by_id = None
        rejection_reason = None

        if sub.approvals:
            # Sort by acted_at desc — use the latest action
            latest = sorted(sub.approvals, key=lambda a: a.acted_at, reverse=True)[0]
            if latest.action.value == 'approved':
                approved_at = latest.acted_at
                approved_by_id = latest.manager_id
            elif latest.action.value == 'rejected':
                rejection_reason = latest.notes

        return cls(
            id=sub.id,
            user_id=sub.user_id,
            week_start_date=sub.week_start_date,
            week_end_date=sub.week_end_date,
            status=sub.status,
            submitted_at=sub.submitted_at,
            export_url=sub.export_url,
            submitted_pdf_url=sub.submitted_pdf_url,
            approved_at=approved_at,
            approved_by_id=approved_by_id,
            rejection_reason=rejection_reason,
        )
