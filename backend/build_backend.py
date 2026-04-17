import os
from pathlib import Path

BASE_DIR = Path("/home/akshay/time_management/BtoB_time_management_application/backend/app")

files = {}

# schemas/project.py
files["schemas/project.py"] = """from pydantic import BaseModel
import uuid
from datetime import datetime

class ProjectBase(BaseModel):
    name: str
    description: str | None = None
    client_name: str | None = None
    is_active: bool = True

class ProjectCreate(ProjectBase):
    pass

class ProjectUpdate(BaseModel):
    name: str | None = None
    description: str | None = None
    client_name: str | None = None
    is_active: bool | None = None

class ProjectResponse(ProjectBase):
    id: uuid.UUID
    created_at: datetime
    updated_at: datetime
    model_config = {"from_attributes": True}
"""

# schemas/task.py
files["schemas/task.py"] = """from pydantic import BaseModel
import uuid
from datetime import datetime

class TaskBase(BaseModel):
    name: str
    description: str | None = None
    is_billable: bool = True
    project_id: uuid.UUID

class TaskCreate(TaskBase):
    pass

class TaskUpdate(BaseModel):
    name: str | None = None
    description: str | None = None
    is_billable: bool | None = None
    project_id: uuid.UUID | None = None

class TaskResponse(TaskBase):
    id: uuid.UUID
    created_at: datetime
    model_config = {"from_attributes": True}
"""

# schemas/time_entry.py
files["schemas/time_entry.py"] = """from pydantic import BaseModel, Field
import uuid
from datetime import date
from typing import Literal

class TimeEntryBase(BaseModel):
    task_id: uuid.UUID
    date: date
    hours: float = Field(..., gt=0, le=24)
    description: str | None = None
    is_overtime: bool = False

class TimeEntryCreate(TimeEntryBase):
    pass

class TimeEntryUpdate(BaseModel):
    task_id: uuid.UUID | None = None
    date: date | None = None
    hours: float | None = Field(None, gt=0, le=24)
    description: str | None = None
    is_overtime: bool | None = None

class TimeEntryResponse(TimeEntryBase):
    id: uuid.UUID
    user_id: uuid.UUID
    submission_id: uuid.UUID | None = None
    created_at: date
    model_config = {"from_attributes": True}
"""

# schemas/submission.py
files["schemas/submission.py"] = """from pydantic import BaseModel
import uuid
from datetime import datetime
from app.models.submission import SubmissionStatus

class SubmissionBase(BaseModel):
    week_start_date: str

class SubmissionCreate(SubmissionBase):
    pass

class SubmissionResponse(SubmissionBase):
    id: uuid.UUID
    user_id: uuid.UUID
    status: SubmissionStatus
    submitted_at: datetime | None
    approved_at: datetime | None
    approved_by_id: uuid.UUID | None
    rejection_reason: str | None
    model_config = {"from_attributes": True}
"""

# core/dependencies.py
files["core/dependencies.py"] = """from fastapi import Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from typing import AsyncGenerator
from app.database import async_session_maker
from app.models.user import User

async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with async_session_maker() as session:
        yield session

async def get_current_user(db: AsyncSession = Depends(get_db)) -> User:
    # Dummy implementation for dev
    from sqlalchemy import select
    result = await db.execute(select(User).limit(1))
    user = result.scalars().first()
    if not user:
        raise HTTPException(status_code=401, detail="No user found")
    return user
"""

# middleware/auth.py
files["middleware/auth.py"] = """# Simple dev auth middleware bypass
pass
"""

# middleware/rbac.py
files["middleware/rbac.py"] = """from fastapi import Depends, HTTPException
from app.models.user import UserRole, User
from app.core.dependencies import get_current_user

class RoleChecker:
    def __init__(self, allowed_roles: list[UserRole]):
        self.allowed_roles = allowed_roles

    def __call__(self, user: User = Depends(get_current_user)):
        if user.role not in self.allowed_roles:
            raise HTTPException(status_code=403, detail="Operation not permitted")
        return user
"""

for filepath, content in files.items():
    p = BASE_DIR / filepath
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(content)

print("Schemas and core complete.")
