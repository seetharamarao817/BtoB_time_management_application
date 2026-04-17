from pydantic import BaseModel
import uuid
from datetime import datetime, date
from typing import Optional, List
from app.models.project import ProjectStatus, ProjectPriority, WeekStart, MemberRole


class ProjectMemberResponse(BaseModel):
    user_id: uuid.UUID
    full_name: str
    email: str
    role: MemberRole
    avatar_url: Optional[str] = None
    department: Optional[str] = None
    joined_at: datetime

    model_config = {"from_attributes": True}


class ProjectBase(BaseModel):
    name: str
    description: Optional[str] = None
    color: str = "#6366f1"
    status: ProjectStatus = ProjectStatus.active
    priority: ProjectPriority = ProjectPriority.medium

    # Client info
    client_name: Optional[str] = None
    client_email: Optional[str] = None
    client_phone: Optional[str] = None
    client_company: Optional[str] = None
    client_country: Optional[str] = None
    is_international_client: bool = False

    # Timeline & Budget
    start_date: Optional[date] = None
    deadline: Optional[date] = None
    estimated_hours: Optional[int] = None
    budget: Optional[float] = None
    budget_currency: str = "USD"

    # Tags
    tags: Optional[str] = None


class ProjectCreate(ProjectBase):
    week_start: WeekStart = WeekStart.monday


class ProjectUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    color: Optional[str] = None
    status: Optional[ProjectStatus] = None
    priority: Optional[ProjectPriority] = None
    client_name: Optional[str] = None
    client_email: Optional[str] = None
    client_phone: Optional[str] = None
    client_company: Optional[str] = None
    client_country: Optional[str] = None
    is_international_client: Optional[bool] = None
    start_date: Optional[date] = None
    deadline: Optional[date] = None
    estimated_hours: Optional[int] = None
    budget: Optional[float] = None
    budget_currency: Optional[str] = None
    tags: Optional[str] = None
    week_start: Optional[WeekStart] = None


class ProjectDocumentResponse(BaseModel):
    id: uuid.UUID
    file_name: str
    file_path: str
    content_type: str
    file_size_bytes: int
    uploaded_by_id: Optional[uuid.UUID] = None
    uploaded_at: datetime

    model_config = {"from_attributes": True}


class ProjectResponse(ProjectBase):
    id: uuid.UUID
    week_start: WeekStart
    owner_id: uuid.UUID
    created_at: datetime
    updated_at: datetime
    documents: List[ProjectDocumentResponse] = []

    model_config = {"from_attributes": True}

