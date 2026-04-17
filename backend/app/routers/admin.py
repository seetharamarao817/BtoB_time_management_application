"""
Admin Router — organisation-level overview and management endpoints.
  GET  /admin/dashboard          → KPI cards: employees, projects, clients, hours, etc.
  GET  /admin/employees          → Full employee list with project counts
  GET  /admin/employees/{id}     → Single employee detail view
  GET  /admin/projects/overview  → Project list with member counts, budgets, deadlines
  GET  /admin/submissions        → All pending submissions across org
  POST /admin/submissions/{id}/approve  → Admin approve
  POST /admin/submissions/{id}/reject   → Admin reject
"""
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, and_, distinct
from typing import List, Optional
import uuid
from datetime import date, timedelta, datetime

from app.core.dependencies import get_db, get_current_user
from app.models.user import User, UserRole, AccountStatus
from app.models.project import Project, ProjectMember, ProjectStatus
from app.models.time_entry import TimeEntry
from app.models.submission import WeeklySubmission, SubmissionStatus
from app.models.org_settings import OrgSettings

router = APIRouter()


def _assert_admin(user: User):
    if user.role not in [UserRole.org_admin, UserRole.super_admin]:
        raise HTTPException(status_code=403, detail="Admin access required")


# ─── Dashboard KPIs ───────────────────────────────────────────────────────────

@router.get("/dashboard")
async def get_dashboard_kpis(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Admin: Rich KPI data for org overview dashboard."""
    _assert_admin(current_user)

    today = date.today()
    week_start = today - timedelta(days=today.weekday())
    month_start = today.replace(day=1)

    # Employee counts
    total_employees = await db.scalar(
        select(func.count(User.id))
        .where(and_(User.account_status == AccountStatus.active, User.role == UserRole.employee))
    ) or 0
    total_managers = await db.scalar(
        select(func.count(User.id))
        .where(and_(User.account_status == AccountStatus.active, User.role == UserRole.project_manager))
    ) or 0
    pending_approvals = await db.scalar(
        select(func.count(User.id)).where(User.account_status == AccountStatus.pending)
    ) or 0

    # Project counts
    active_projects = await db.scalar(
        select(func.count(Project.id)).where(Project.status == ProjectStatus.active)
    ) or 0
    total_projects = await db.scalar(select(func.count(Project.id))) or 0
    
    # Client stats
    total_clients = await db.scalar(
        select(func.count(distinct(Project.client_name)))
        .where(Project.client_name.isnot(None))
    ) or 0
    intl_clients = await db.scalar(
        select(func.count(distinct(Project.client_name)))
        .where(and_(Project.client_name.isnot(None), Project.is_international_client == True))
    ) or 0

    # Hours this week
    hours_this_week = await db.scalar(
        select(func.coalesce(func.sum(TimeEntry.duration_seconds) / 3600.0, 0))
        .where(TimeEntry.start_time >= datetime.combine(week_start, datetime.min.time()))
    ) or 0.0

    # Hours this month
    hours_this_month = await db.scalar(
        select(func.coalesce(func.sum(TimeEntry.duration_seconds) / 3600.0, 0))
        .where(TimeEntry.start_time >= datetime.combine(month_start, datetime.min.time()))
    ) or 0.0

    # Pending submissions
    pending_submissions = await db.scalar(
        select(func.count(WeeklySubmission.id))
        .where(WeeklySubmission.status == SubmissionStatus.submitted)
    ) or 0

    # Overdue projects (deadline < today and still active)
    overdue_projects = await db.scalar(
        select(func.count(Project.id))
        .where(and_(Project.deadline < today, Project.status == ProjectStatus.active))
    ) or 0

    return {
        "employees": total_employees,
        "managers": total_managers,
        "pending_approvals": pending_approvals,
        "total_staff": total_employees + total_managers,
        "active_projects": active_projects,
        "total_projects": total_projects,
        "clients": total_clients,
        "international_clients": intl_clients,
        "hours_this_week": round(float(hours_this_week), 1),
        "hours_this_month": round(float(hours_this_month), 1),
        "pending_submissions": pending_submissions,
        "overdue_projects": overdue_projects,
    }


# ─── Employee Directory ────────────────────────────────────────────────────────

@router.get("/employees")
async def list_employees(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
    role: Optional[str] = Query(None),
    department: Optional[str] = Query(None),
):
    """Admin: All active employees/managers with project memberships."""
    _assert_admin(current_user)

    stmt = (
        select(User)
        .where(User.account_status == AccountStatus.active)
        .order_by(User.full_name)
    )
    if role:
        try:
            stmt = stmt.where(User.role == UserRole(role))
        except ValueError:
            pass
    if department:
        stmt = stmt.where(User.department == department)

    result = await db.execute(stmt)
    users = result.scalars().all()

    output = []
    for u in users:
        project_count = await db.scalar(
            select(func.count(ProjectMember.project_id))
            .where(ProjectMember.user_id == u.id)
        ) or 0

        today = date.today()
        week_start = today - timedelta(days=today.weekday())
        hours_this_week = await db.scalar(
            select(func.coalesce(func.sum(TimeEntry.duration_seconds) / 3600.0, 0))
            .where(and_(
                TimeEntry.user_id == u.id,
                TimeEntry.start_time >= datetime.combine(week_start, datetime.min.time()),
            ))
        ) or 0.0

        output.append({
            "id": str(u.id),
            "full_name": u.full_name,
            "email": u.email,
            "role": u.role,
            "department": u.department,
            "job_title": u.job_title,
            "employee_id": u.employee_id,
            "phone": u.phone,
            "avatar_url": u.avatar_url,
            "org_name": u.org_name,
            "org_logo_url": u.org_logo_url,
            "is_active": u.is_active,
            "created_at": u.created_at.isoformat(),
            "project_count": project_count,
            "hours_this_week": round(float(hours_this_week), 1),
            "manager_id": str(u.manager_id) if u.manager_id else None,
        })

    return output


@router.get("/employees/{user_id}")
async def get_employee_detail(
    user_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Admin: Detailed view of a single employee — projects, recent time entries."""
    _assert_admin(current_user)

    user = await db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    # Get project memberships
    proj_result = await db.execute(
        select(Project, ProjectMember)
        .join(ProjectMember, ProjectMember.project_id == Project.id)
        .where(ProjectMember.user_id == user_id)
    )
    projects = [
        {
            "id": str(p.id),
            "name": p.name,
            "status": p.status,
            "color": p.color,
            "member_role": pm.role,
            "client_name": p.client_name,
            "deadline": p.deadline.isoformat() if p.deadline else None,
        }
        for p, pm in proj_result.all()
    ]

    # Last 30 days hours by week
    since = datetime.combine(date.today() - timedelta(days=30), datetime.min.time())
    entries_result = await db.execute(
        select(TimeEntry)
        .where(and_(TimeEntry.user_id == user_id, TimeEntry.start_time >= since))
        .order_by(TimeEntry.start_time.desc())
        .limit(50)
    )
    entries = [
        {
            "id": str(e.id),
            "start_time": e.start_time.isoformat(),
            "duration_hours": round(e.duration_seconds / 3600.0, 2) if e.duration_seconds else 0,
            "notes": e.notes,
            "week_status": e.week_status,
        }
        for e in entries_result.scalars().all()
    ]

    return {
        "id": str(user.id),
        "full_name": user.full_name,
        "email": user.email,
        "role": user.role,
        "department": user.department,
        "job_title": user.job_title,
        "employee_id": user.employee_id,
        "phone": user.phone,
        "avatar_url": user.avatar_url,
        "org_name": user.org_name,
        "is_active": user.is_active,
        "account_status": user.account_status,
        "created_at": user.created_at.isoformat(),
        "projects": projects,
        "recent_entries": entries,
    }


# ─── Submissions (admin approval) ────────────────────────────────────────────

@router.get("/submissions")
async def list_all_submissions(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
    status_filter: Optional[str] = Query(None, alias="status"),
):
    """Admin: All submissions across the org."""
    _assert_admin(current_user)

    stmt = select(WeeklySubmission, User).join(User, User.id == WeeklySubmission.user_id)
    if status_filter:
        try:
            stmt = stmt.where(WeeklySubmission.status == SubmissionStatus(status_filter))
        except ValueError:
            pass
    stmt = stmt.order_by(WeeklySubmission.submitted_at.desc())
    result = await db.execute(stmt)

    return [
        {
            "id": str(s.id),
            "user_id": str(s.user_id),
            "user_name": u.full_name,
            "user_email": u.email,
            "week_start_date": s.week_start_date.isoformat(),
            "week_end_date": s.week_end_date.isoformat() if s.week_end_date else None,
            "status": s.status,
            "submitted_at": s.submitted_at.isoformat() if s.submitted_at else None,
            "approved_at": s.approved_at.isoformat() if hasattr(s, "approved_at") and s.approved_at else None,
            "export_url": s.export_url,
            "submitted_pdf_url": s.submitted_pdf_url,
        }
        for s, u in result.all()
    ]


@router.get("/submissions/{submission_id}/preview")
async def preview_submission(
    submission_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Admin/Manager: Preview timesheet entries for a particular submission."""
    from app.models.user import UserRole
    if current_user.role not in [UserRole.org_admin, UserRole.super_admin, UserRole.project_manager]:
        raise HTTPException(status_code=403, detail="Admin or manager access required")

    sub = await db.get(WeeklySubmission, submission_id)
    if not sub:
        raise HTTPException(status_code=404, detail="Submission not found")

    user = await db.get(User, sub.user_id)
    
    # Calculate week limits
    from datetime import timezone, datetime, timedelta
    week_start_dt = datetime.combine(sub.week_start_date, datetime.min.time()).replace(tzinfo=timezone.utc)
    week_end_dt = week_start_dt + timedelta(days=7)

    # Fetch time entries
    entries_result = await db.execute(
        select(TimeEntry).where(
            and_(
                TimeEntry.user_id == sub.user_id,
                TimeEntry.start_time >= week_start_dt,
                TimeEntry.start_time < week_end_dt
            )
        ).order_by(TimeEntry.start_time.asc())
    )
    entries = entries_result.scalars().all()

    out = []
    from app.routers.time_entries import _get_task_and_project, _serialize
    for e in entries:
        task, project = await _get_task_and_project(db, e.task_id, e.project_id)
        out.append(_serialize(e, task, project, e.notes).dict())

    return {
        "user_name": user.full_name,
        "week_start": sub.week_start_date.isoformat(),
        "entries": out
    }
