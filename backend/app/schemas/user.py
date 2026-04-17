import uuid
from datetime import datetime
from typing import Optional
from pydantic import BaseModel, EmailStr
from app.models.user import UserRole, AccountStatus


class UserBase(BaseModel):
    email: EmailStr
    full_name: str
    timezone: str = "UTC"
    role: UserRole = UserRole.employee


class UserCreate(UserBase):
    password: str  # used only for dev seed


class UserUpdate(BaseModel):
    full_name: Optional[str] = None
    timezone: Optional[str] = None
    avatar_url: Optional[str] = None
    role: Optional[UserRole] = None
    department: Optional[str] = None
    phone: Optional[str] = None
    job_title: Optional[str] = None
    employee_id: Optional[str] = None
    manager_id: Optional[uuid.UUID] = None


class ApproveUserRequest(BaseModel):
    role: UserRole
    department: Optional[str] = None
    job_title: Optional[str] = None
    employee_id: Optional[str] = None


class UserResponse(UserBase):
    id: uuid.UUID
    avatar_url: Optional[str] = None
    department: Optional[str] = None
    phone: Optional[str] = None
    job_title: Optional[str] = None
    employee_id: Optional[str] = None
    org_name: Optional[str] = None
    org_logo_url: Optional[str] = None
    signature_text: Optional[str] = None
    manager_id: Optional[uuid.UUID] = None
    is_active: bool
    account_status: AccountStatus
    created_at: datetime

    model_config = {"from_attributes": True}


class UserPublic(BaseModel):
    """Minimal public user info — safe to embed in other responses."""
    id: uuid.UUID
    full_name: str
    email: str
    avatar_url: Optional[str] = None
    role: UserRole
    department: Optional[str] = None
    job_title: Optional[str] = None

    model_config = {"from_attributes": True}
