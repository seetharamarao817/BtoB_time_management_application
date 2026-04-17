import os
from pathlib import Path

BASE_DIR = Path("/home/akshay/time_management/BtoB_time_management_application/backend/app")

files = {}

# routers/auth.py
files["routers/auth.py"] = """from fastapi import APIRouter
router = APIRouter()
@router.post("/dev-login")
async def dev_login():
    return {"token": "dev-token"}
"""

# routers/users.py
files["routers/users.py"] = """from fastapi import APIRouter
router = APIRouter()
@router.get("/")
async def get_users():
    return []
"""

# routers/projects.py
files["routers/projects.py"] = """from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from typing import List
from app.schemas.project import ProjectResponse, ProjectCreate
from app.core.dependencies import get_db

router = APIRouter()
@router.get("/", response_model=List[ProjectResponse])
async def get_projects(db: AsyncSession = Depends(get_db)):
    return []
"""

# routers/tasks.py
files["routers/tasks.py"] = """from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from typing import List
from app.schemas.task import TaskResponse, TaskCreate
from app.core.dependencies import get_db

router = APIRouter()
@router.get("/", response_model=List[TaskResponse])
async def get_tasks(db: AsyncSession = Depends(get_db)):
    return []
"""

# routers/time_entries.py
files["routers/time_entries.py"] = """from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from typing import List
from app.schemas.time_entry import TimeEntryResponse, TimeEntryCreate
from app.core.dependencies import get_db

router = APIRouter()
@router.get("/", response_model=List[TimeEntryResponse])
async def get_time_entries(db: AsyncSession = Depends(get_db)):
    return []
"""

# routers/submissions.py
files["routers/submissions.py"] = """from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from typing import List
from app.schemas.submission import SubmissionResponse, SubmissionCreate
from app.core.dependencies import get_db

router = APIRouter()
@router.get("/", response_model=List[SubmissionResponse])
async def get_submissions(db: AsyncSession = Depends(get_db)):
    return []
"""

# routers/analytics.py
files["routers/analytics.py"] = """from fastapi import APIRouter
router = APIRouter()
@router.get("/")
async def get_analytics():
    return {}
"""

# routers/reports.py
files["routers/reports.py"] = """from fastapi import APIRouter
router = APIRouter()
@router.get("/")
async def get_reports():
    return {}
"""

# routers/templates.py
files["routers/templates.py"] = """from fastapi import APIRouter
router = APIRouter()
@router.get("/")
async def get_templates():
    return []
"""

# routers/settings.py
files["routers/settings.py"] = """from fastapi import APIRouter
router = APIRouter()
@router.get("/")
async def get_settings():
    return {}
"""

# routers/notifications.py
files["routers/notifications.py"] = """from fastapi import APIRouter
router = APIRouter()
@router.get("/")
async def get_notifications():
    return []
"""

for filepath, content in files.items():
    p = BASE_DIR / filepath
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(content)

print("Routers scaffold complete.")
