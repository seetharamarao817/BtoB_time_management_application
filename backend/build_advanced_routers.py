import os
from pathlib import Path

BASE_DIR = Path("/home/akshay/time_management/BtoB_time_management_application/backend/app")

files = {}

# routers/projects.py
files["routers/projects.py"] = """from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from typing import List
import uuid

from app.schemas.project import ProjectResponse, ProjectCreate, ProjectUpdate
from app.core.dependencies import get_db, get_current_user
from app.models.project import Project
from app.models.user import User

router = APIRouter()

@router.get("/", response_model=List[ProjectResponse])
async def get_projects(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Project))
    return result.scalars().all()

@router.post("/", response_model=ProjectResponse, status_code=status.HTTP_201_CREATED)
async def create_project(
    project_in: ProjectCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    new_proj = Project(**project_in.model_dump(), owner_id=current_user.id)
    db.add(new_proj)
    await db.commit()
    await db.refresh(new_proj)
    return new_proj

@router.get("/{project_id}", response_model=ProjectResponse)
async def get_project(project_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    project = await db.get(Project, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    return project

@router.put("/{project_id}", response_model=ProjectResponse)
async def update_project(
    project_id: uuid.UUID,
    project_in: ProjectUpdate,
    db: AsyncSession = Depends(get_db)
):
    project = await db.get(Project, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    update_data = project_in.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(project, key, value)
        
    await db.commit()
    await db.refresh(project)
    return project

@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_project(project_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    project = await db.get(Project, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    await db.delete(project)
    await db.commit()
"""

# routers/tasks.py
files["routers/tasks.py"] = """from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from typing import List
import uuid

from app.schemas.task import TaskResponse, TaskCreate, TaskUpdate
from app.core.dependencies import get_db, get_current_user
from app.models.task import Task
from app.models.project import Project

router = APIRouter()

@router.get("/", response_model=List[TaskResponse])
async def get_tasks(project_id: uuid.UUID | None = None, db: AsyncSession = Depends(get_db)):
    query = select(Task)
    if project_id:
        query = query.where(Task.project_id == project_id)
    result = await db.execute(query)
    return result.scalars().all()

@router.post("/", response_model=TaskResponse, status_code=status.HTTP_201_CREATED)
async def create_task(task_in: TaskCreate, db: AsyncSession = Depends(get_db)):
    project = await db.get(Project, task_in.project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
        
    new_task = Task(**task_in.model_dump())
    db.add(new_task)
    await db.commit()
    await db.refresh(new_task)
    return new_task

@router.get("/{task_id}", response_model=TaskResponse)
async def get_task(task_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    task = await db.get(Task, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    return task

@router.put("/{task_id}", response_model=TaskResponse)
async def update_task(task_id: uuid.UUID, task_in: TaskUpdate, db: AsyncSession = Depends(get_db)):
    task = await db.get(Task, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
        
    update_data = task_in.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(task, key, value)
        
    await db.commit()
    await db.refresh(task)
    return task

@router.delete("/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_task(task_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    task = await db.get(Task, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    await db.delete(task)
    await db.commit()
"""

# routers/time_entries.py
files["routers/time_entries.py"] = """from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from typing import List
import uuid

from app.schemas.time_entry import TimeEntryResponse, TimeEntryCreate, TimeEntryUpdate
from app.core.dependencies import get_db, get_current_user
from app.models.time_entry import TimeEntry
from app.models.user import User

router = APIRouter()

@router.get("/", response_model=List[TimeEntryResponse])
async def get_time_entries(db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    result = await db.execute(select(TimeEntry).where(TimeEntry.user_id == current_user.id))
    return result.scalars().all()

@router.post("/", response_model=TimeEntryResponse, status_code=status.HTTP_201_CREATED)
async def create_time_entry(
    entry_in: TimeEntryCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    new_entry = TimeEntry(**entry_in.model_dump(), user_id=current_user.id)
    db.add(new_entry)
    await db.commit()
    await db.refresh(new_entry)
    return new_entry

@router.get("/{entry_id}", response_model=TimeEntryResponse)
async def get_time_entry(entry_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    entry = await db.get(TimeEntry, entry_id)
    if not entry:
        raise HTTPException(status_code=404, detail="Time Entry not found")
    return entry

@router.put("/{entry_id}", response_model=TimeEntryResponse)
async def update_time_entry(
    entry_id: uuid.UUID,
    entry_in: TimeEntryUpdate,
    db: AsyncSession = Depends(get_db)
):
    entry = await db.get(TimeEntry, entry_id)
    if not entry:
        raise HTTPException(status_code=404, detail="Time Entry not found")
        
    # Check lock status (mock logic)
    if entry.is_locked:
        raise HTTPException(status_code=423, detail="Time Entry is locked")
        
    update_data = entry_in.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(entry, key, value)
        
    await db.commit()
    await db.refresh(entry)
    return entry

@router.delete("/{entry_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_time_entry(entry_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    entry = await db.get(TimeEntry, entry_id)
    if not entry:
        raise HTTPException(status_code=404, detail="Time Entry not found")
    if entry.is_locked:
        raise HTTPException(status_code=423, detail="Time Entry is locked")
    await db.delete(entry)
    await db.commit()
"""

for filepath, content in files.items():
    p = BASE_DIR / filepath
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(content)

print("Advanced routers scaffold complete.")
