from pydantic import BaseModel
from typing import Optional, List
import uuid
from datetime import datetime

class TaskCommentBase(BaseModel):
    content: str

class TaskCommentCreate(TaskCommentBase):
    pass

class TaskCommentResponse(TaskCommentBase):
    id: uuid.UUID
    user_id: uuid.UUID
    created_at: datetime
    author_name: Optional[str] = None
    
    model_config = {"from_attributes": True}

class TaskBase(BaseModel):
    name: str
    description: Optional[str] = None
    priority: str = "medium"
    status: str = "todo"
    assignee_id: Optional[uuid.UUID] = None
    deadline: Optional[datetime] = None

class TaskCreate(TaskBase):
    project_id: uuid.UUID

class TaskUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    priority: Optional[str] = None
    status: Optional[str] = None
    assignee_id: Optional[uuid.UUID] = None
    deadline: Optional[datetime] = None
    is_active: Optional[bool] = None

class TaskResponse(TaskBase):
    id: uuid.UUID
    project_id: uuid.UUID
    project_name: Optional[str] = None
    creator_id: Optional[uuid.UUID] = None
    creator_name: Optional[str] = None
    is_active: bool
    created_at: datetime
    updated_at: datetime
    comments: list[TaskCommentResponse] = []

    model_config = {"from_attributes": True}
