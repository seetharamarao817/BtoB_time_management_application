from pydantic import BaseModel, Field
import uuid
from datetime import date as dt_date
from typing import Literal

class TimeEntryBase(BaseModel):
    task_id: uuid.UUID
    date: dt_date
    hours: float = Field(..., gt=0, le=24)
    description: str | None = None
    is_overtime: bool = False

class TimeEntryCreate(TimeEntryBase):
    pass

class TimeEntryUpdate(BaseModel):
    task_id: uuid.UUID | None = None
    date: dt_date | None = None
    hours: float | None = Field(None, gt=0, le=24)
    description: str | None = None
    is_overtime: bool | None = None

class TimeEntryResponse(TimeEntryBase):
    id: uuid.UUID
    user_id: uuid.UUID
    submission_id: uuid.UUID | None = None
    created_at: dt_date
    model_config = {"from_attributes": True}
