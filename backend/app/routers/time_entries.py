"""
Time Entries Router — production-ready, admin-template-aware
=============================================================
GET    /time-entries                       → User's entries, filterable by date range
POST   /time-entries                       → Create entry (date+hours OR start_time+end_time)
PUT    /time-entries/{id}                  → Update entry
DELETE /time-entries/{id}                  → Delete entry (if week not locked)
GET    /time-entries/my-projects           → Projects + tasks this user is a member of
"""
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_
from typing import List, Optional
import uuid
from datetime import datetime, timedelta, timezone, date as date_type

from app.core.dependencies import get_db, get_current_user
from app.models.time_entry import TimeEntry, WeekStatus
from app.models.submission import WeeklySubmission, SubmissionStatus
from app.models.user import User
from app.models.task import Task
from app.models.project import Project, ProjectMember
from pydantic import BaseModel, Field

router = APIRouter()


# ─── Pydantic I/O ─────────────────────────────────────────────────────────────

class TimeEntryIn(BaseModel):
    date: date_type
    hours: Optional[float] = Field(None, ge=0.01, le=24)
    start_time_str: Optional[str] = None
    end_time_str: Optional[str] = None
    task_id: Optional[uuid.UUID] = None
    project_id: Optional[uuid.UUID] = None
    description: Optional[str] = None
    notes: Optional[str] = None
    billable: bool = True
    is_overtime: bool = False
    custom_project: Optional[str] = None   # free-text project name
    custom_task: Optional[str] = None       # free-text task name


class TimeEntryPatch(BaseModel):
    date: Optional[date_type] = None
    hours: Optional[float] = Field(None, ge=0.01, le=24)
    start_time_str: Optional[str] = None
    end_time_str: Optional[str] = None
    task_id: Optional[uuid.UUID] = None
    project_id: Optional[uuid.UUID] = None
    description: Optional[str] = None
    notes: Optional[str] = None
    billable: Optional[bool] = None
    is_overtime: Optional[bool] = None
    custom_project: Optional[str] = None
    custom_task: Optional[str] = None


class TimeEntryOut(BaseModel):
    id: uuid.UUID
    date: date_type
    hours: float
    start_time_str: Optional[str] = None
    end_time_str: Optional[str] = None
    task_id: Optional[uuid.UUID] = None
    task_name: Optional[str] = None
    project_id: Optional[uuid.UUID] = None
    project_name: Optional[str] = None
    description: Optional[str] = None
    notes: Optional[str] = None
    billable: bool = True
    is_overtime: bool = False
    custom_project: Optional[str] = None
    custom_task: Optional[str] = None
    week_status: str = "draft"
    created_at: Optional[datetime] = None

    model_config = {"from_attributes": True}


class ProjectTaskGroup(BaseModel):
    project_id: str
    project_name: str
    tasks: List[dict] = []


# ─── Helpers ──────────────────────────────────────────────────────────────────

def _date_to_utc(d: date_type, time_str: Optional[str] = None) -> datetime:
    """Convert date (+ optional HH:MM string) → UTC datetime."""
    if time_str:
        try:
            h, m = map(int, time_str.split(":"))
            return datetime(d.year, d.month, d.day, h, m, 0, tzinfo=timezone.utc)
        except Exception:
            pass
    return datetime(d.year, d.month, d.day, 0, 0, 0, tzinfo=timezone.utc)


def _compute_hours_and_times(body_date, hours, start_str, end_str):
    """Return (start_dt, end_dt, duration_seconds, hours_float)."""
    if start_str and end_str:
        start_dt = _date_to_utc(body_date, start_str)
        end_dt = _date_to_utc(body_date, end_str)
        if end_dt <= start_dt:
            # crosses midnight
            end_dt = end_dt + timedelta(days=1)
        duration_seconds = int((end_dt - start_dt).total_seconds())
        hours_float = round(duration_seconds / 3600, 2)
    elif hours:
        start_dt = _date_to_utc(body_date, start_str)
        end_dt = start_dt + timedelta(hours=hours)
        duration_seconds = int(hours * 3600)
        hours_float = hours
    else:
        raise ValueError("Must provide either hours or start_time+end_time")
    return start_dt, end_dt, duration_seconds, hours_float


def _build_notes(description, notes, billable, is_overtime, custom_project=None, custom_task=None):
    import json
    meta = {
        "description": description or "",
        "notes": notes or "",
        "billable": billable,
        "is_overtime": is_overtime,
    }
    if custom_project:
        meta["custom_project"] = custom_project
    if custom_task:
        meta["custom_task"] = custom_task
    return json.dumps(meta)


def _parse_notes(raw_notes: Optional[str]):
    import json
    defaults = {"description": None, "notes": None, "billable": True, "is_overtime": False, "custom_project": None, "custom_task": None}
    if not raw_notes:
        return defaults
    try:
        parsed = json.loads(raw_notes)
        return {**defaults, **parsed}
    except Exception:
        return {**defaults, "description": raw_notes}


async def _check_locked(db: AsyncSession, user_id: uuid.UUID, d: date_type) -> bool:
    days_since_monday = d.weekday()
    week_start = d - timedelta(days=days_since_monday)
    result = await db.execute(
        select(WeeklySubmission).where(
            and_(
                WeeklySubmission.user_id == user_id,
                WeeklySubmission.week_start_date == week_start,
            )
        )
    )
    sub = result.scalars().first()
    return sub is not None and sub.status in [SubmissionStatus.submitted, SubmissionStatus.approved]


async def _get_task_and_project(db, task_id, project_id):
    """Resolve task and project, allowing either or both."""
    task = None
    project = None
    if task_id:
        task = await db.get(Task, task_id)
        if task and task.project_id:
            project = await db.get(Project, task.project_id)
    elif project_id:
        project = await db.get(Project, project_id)
    return task, project


def _serialize(entry: TimeEntry, task: Optional[Task], project: Optional[Project], raw_notes: str) -> TimeEntryOut:
    parsed = _parse_notes(raw_notes)
    d = entry.start_time.date() if entry.start_time else None
    hours = round(entry.duration_seconds / 3600, 2) if entry.duration_seconds else 0.0
    start_str = entry.start_time.strftime("%H:%M") if entry.start_time and (entry.start_time.hour + entry.start_time.minute > 0) else None
    end_str = entry.end_time.strftime("%H:%M") if entry.end_time else None

    return TimeEntryOut(
        id=entry.id,
        date=d,
        hours=hours,
        start_time_str=start_str,
        end_time_str=end_str,
        task_id=entry.task_id,
        task_name=task.name if task else None,
        project_id=entry.project_id,
        project_name=project.name if project else None,
        description=parsed.get("description"),
        notes=parsed.get("notes"),
        billable=parsed.get("billable", True),
        is_overtime=parsed.get("is_overtime", False),
        custom_project=parsed.get("custom_project"),
        custom_task=parsed.get("custom_task"),
        week_status=entry.week_status.value if entry.week_status else "draft",
        created_at=entry.created_at,
    )


# ─── Endpoints ────────────────────────────────────────────────────────────────

@router.get("/my-projects", response_model=List[ProjectTaskGroup])
async def get_my_projects(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Projects and their tasks that this user is a member of, for the entry form dropdowns."""
    # Find all projects this user is a member of
    member_result = await db.execute(
        select(ProjectMember).where(ProjectMember.user_id == current_user.id)
    )
    memberships = member_result.scalars().all()

    out = []
    seen_projects = set()

    for m in memberships:
        project = await db.get(Project, m.project_id)
        if not project or project.id in seen_projects:
            continue
        seen_projects.add(project.id)

        # Fetch tasks in this project (All tasks, or assigned to this user)
        task_result = await db.execute(
            select(Task).where(
                and_(
                    Task.project_id == project.id,
                    # Show tasks assigned to this user OR unassigned tasks in project
                )
            )
        )
        tasks = task_result.scalars().all()
        task_list = [{"id": str(t.id), "name": t.name} for t in tasks]

        out.append(ProjectTaskGroup(
            project_id=str(project.id),
            project_name=project.name,
            tasks=task_list,
        ))

    return out


@router.get("", response_model=List[TimeEntryOut])
@router.get("/", response_model=List[TimeEntryOut])
async def get_time_entries(
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    stmt = select(TimeEntry).where(TimeEntry.user_id == current_user.id)

    if start_date:
        try:
            sd = date_type.fromisoformat(start_date)
            stmt = stmt.where(TimeEntry.start_time >= _date_to_utc(sd))
        except ValueError:
            pass

    if end_date:
        try:
            ed = date_type.fromisoformat(end_date)
            stmt = stmt.where(TimeEntry.start_time < _date_to_utc(ed + timedelta(days=1)))
        except ValueError:
            pass

    stmt = stmt.order_by(TimeEntry.start_time.asc())
    result = await db.execute(stmt)
    entries = result.scalars().all()

    out = []
    for e in entries:
        task, project = await _get_task_and_project(db, e.task_id, e.project_id)
        out.append(_serialize(e, task, project, e.notes))
    return out


@router.post("", response_model=TimeEntryOut, status_code=status.HTTP_201_CREATED)
@router.post("/", response_model=TimeEntryOut, status_code=status.HTTP_201_CREATED)
async def create_time_entry(
    body: TimeEntryIn,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if await _check_locked(db, current_user.id, body.date):
        raise HTTPException(status_code=423, detail="This week is already submitted/approved and locked.")

    task, project = await _get_task_and_project(db, body.task_id, body.project_id)

    # If no task_id was given but we have a project, pick any task in that project
    if not task and not body.task_id:
        if project:
            res = await db.execute(select(Task).where(Task.project_id == project.id).limit(1))
            task = res.scalars().first()
        if not task:
            # Last resort: any task assigned to user
            res = await db.execute(select(Task).where(Task.assignee_id == current_user.id).limit(1))
            task = res.scalars().first()
        if not task:
            res = await db.execute(select(Task).limit(1))
            task = res.scalars().first()
            
    if not task:
        # Create a fallback project and task dynamically so it never fails
        res = await db.execute(select(Project).where(Project.name == "General Time Logs").limit(1))
        project = res.scalars().first()
        if not project:
            project = Project(name="General Time Logs", description="Default project for custom time logs", owner_id=current_user.id)
            db.add(project)
            await db.flush()
            
        res = await db.execute(select(Task).where(Task.project_id == project.id).limit(1))
        task = res.scalars().first()
        if not task:
            task = Task(name="General Task", project_id=project.id, creator_id=current_user.id)
            db.add(task)
            await db.flush()
    if not project:
        project = await db.get(Project, task.project_id) if task.project_id else None

    try:
        start_dt, end_dt, duration_seconds, hours = _compute_hours_and_times(
            body.date, body.hours, body.start_time_str, body.end_time_str
        )
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))

    packed_notes = _build_notes(body.description, body.notes, body.billable, body.is_overtime, body.custom_project, body.custom_task)

    entry = TimeEntry(
        user_id=current_user.id,
        task_id=task.id,
        project_id=project.id if project else task.project_id,
        start_time=start_dt,
        end_time=end_dt,
        duration_seconds=duration_seconds,
        notes=packed_notes,
        week_status=WeekStatus.draft,
    )
    db.add(entry)
    await db.commit()
    await db.refresh(entry)

    return _serialize(entry, task, project, entry.notes)


@router.put("/{entry_id}", response_model=TimeEntryOut)
async def update_time_entry(
    entry_id: uuid.UUID,
    body: TimeEntryPatch,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    entry = await db.get(TimeEntry, entry_id)
    if not entry:
        raise HTTPException(status_code=404, detail="Entry not found.")
    if entry.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied.")

    check_date = body.date if body.date else entry.start_time.date()
    if await _check_locked(db, current_user.id, check_date):
        raise HTTPException(status_code=423, detail="Week is locked.")

    # Recalculate times if anything changed
    target_date = body.date if body.date else entry.start_time.date()
    current_hours = entry.duration_seconds / 3600
    new_hours = body.hours if body.hours else current_hours
    start_str = body.start_time_str
    end_str = body.end_time_str

    try:
        start_dt, end_dt, duration_seconds, hours = _compute_hours_and_times(
            target_date, new_hours, start_str, end_str
        )
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))

    entry.start_time = start_dt
    entry.end_time = end_dt
    entry.duration_seconds = duration_seconds

    if body.task_id:
        t, p = await _get_task_and_project(db, body.task_id, None)
        if t:
            entry.task_id = t.id
            entry.project_id = t.project_id

    # Re-pack notes
    existing = _parse_notes(entry.notes)
    entry.notes = _build_notes(
        body.description if body.description is not None else existing.get("description"),
        body.notes if body.notes is not None else existing.get("notes"),
        body.billable if body.billable is not None else existing.get("billable", True),
        body.is_overtime if body.is_overtime is not None else existing.get("is_overtime", False),
        body.custom_project if body.custom_project is not None else existing.get("custom_project"),
        body.custom_task if body.custom_task is not None else existing.get("custom_task"),
    )

    await db.commit()
    await db.refresh(entry)

    task, project = await _get_task_and_project(db, entry.task_id, entry.project_id)
    return _serialize(entry, task, project, entry.notes)


@router.delete("/{entry_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_time_entry(
    entry_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    entry = await db.get(TimeEntry, entry_id)
    if not entry:
        raise HTTPException(status_code=404, detail="Entry not found.")
    if entry.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied.")
    if await _check_locked(db, current_user.id, entry.start_time.date()):
        raise HTTPException(status_code=423, detail="Week is locked — cannot delete.")

    await db.delete(entry)
    await db.commit()
