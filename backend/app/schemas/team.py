from pydantic import BaseModel
import uuid
from datetime import datetime
from typing import List, Optional, Any


class TeamBase(BaseModel):
    name: str
    description: Optional[str] = None
    manager_id: Optional[uuid.UUID] = None


class TeamCreate(TeamBase):
    pass


class TeamUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    manager_id: Optional[uuid.UUID] = None


class TeamResponse(TeamBase):
    id: uuid.UUID
    created_at: datetime
    updated_at: datetime
    model_config = {"from_attributes": True}


class TeamDetailResponse(BaseModel):
    """Rich response with denormalized members, manager, projects."""
    id: str
    name: str
    description: Optional[str]
    manager_id: Optional[str]
    manager: Optional[dict]
    members: List[dict]
    project_ids: List[str]
    member_count: int
    project_count: int
    created_at: str
    updated_at: str


class TeamMemberAdd(BaseModel):
    user_id: uuid.UUID


class TeamProjectAssign(BaseModel):
    project_id: uuid.UUID
