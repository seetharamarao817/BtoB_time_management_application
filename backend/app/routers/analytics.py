"""
Analytics Router — role-specific dashboard metrics.
"""
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, and_
from datetime import date, timedelta

from app.core.dependencies import get_db, get_current_user
from app.models.user import User, UserRole, AccountStatus
from app.models.time_entry import TimeEntry
from app.models.submission import WeeklySubmission, SubmissionStatus
from app.models.project import Project, ProjectMember, MemberRole

router = APIRouter()


@router.get("/dashboard")
async def get_dashboard_stats(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Returns role-specific dashboard KPIs.
    """
    today = date.today()
    week_start = today - timedelta(days=today.weekday())  # Monday
    week_end = week_start + timedelta(days=7)

    # ── Personal hours this week ──────────────────────────────────────────
    personal_hours = await db.scalar(
        select(func.coalesce(func.sum(TimeEntry.duration_seconds) / 3600.0, 0.0))
        .where(
            and_(
                TimeEntry.user_id == current_user.id,
                TimeEntry.start_time >= week_start,
                TimeEntry.start_time < week_end,
            )
        )
    ) or 0.0

    # ── Pending submissions by this user ──────────────────────────────────
    my_pending = await db.scalar(
        select(func.count(WeeklySubmission.id)).where(
            and_(
                WeeklySubmission.user_id == current_user.id,
                WeeklySubmission.status == SubmissionStatus.submitted,
            )
        )
    ) or 0

    # ── Projects for Employee ──────────────────────────────────────────────
    my_active_projects = await db.scalar(
        select(func.count(Project.id))
        .join(ProjectMember, ProjectMember.project_id == Project.id)
        .where(and_(ProjectMember.user_id == current_user.id, Project.status == "active"))
    ) or 0

    # ── Pending Assigned Tasks ────────────────────────────────────────────
    from app.models.task import Task
    my_pending_tasks = await db.scalar(
        select(func.count(Task.id))
        .where(and_(Task.assignee_id == current_user.id, Task.is_active == True))
    ) or 0

    base = {
        "role": current_user.role,
        "hours_this_week": round(float(personal_hours), 1),
        "my_pending_submissions": my_pending,
        "my_active_projects": my_active_projects,
        "my_pending_tasks": my_pending_tasks,
    }

    # ── Manager-specific ──────────────────────────────────────────────────
    if current_user.role in [UserRole.project_manager, UserRole.org_admin, UserRole.super_admin]:
        # Users in projects managed by this manager
        team_member_rows = await db.execute(
            select(ProjectMember.user_id).distinct()
            .where(ProjectMember.project_id.in_(
                select(ProjectMember.project_id)
                .where(and_(
                    ProjectMember.user_id == current_user.id,
                    ProjectMember.role == MemberRole.manager
                ))
            ))
        )
        managed_user_ids = [row[0] for row in team_member_rows.all()]

        pending_approvals = 0
        if managed_user_ids:
            pending_approvals = await db.scalar(
                select(func.count(WeeklySubmission.id)).where(
                    and_(
                        WeeklySubmission.user_id.in_(managed_user_ids),
                        WeeklySubmission.status == SubmissionStatus.submitted,
                    )
                )
            ) or 0

        base["team_member_count"] = len(managed_user_ids)
        base["pending_approvals"] = pending_approvals

    # ── Admin-specific ────────────────────────────────────────────────────
    if current_user.role in [UserRole.org_admin, UserRole.super_admin]:
        total_users = await db.scalar(
            select(func.count(User.id)).where(User.account_status == AccountStatus.active)
        ) or 0

        active_projects = await db.scalar(
            select(func.count(Project.id))
        ) or 0

        total_hours_week = await db.scalar(
            select(func.coalesce(func.sum(TimeEntry.duration_seconds) / 3600.0, 0.0))
            .where(
                and_(
                    TimeEntry.start_time >= week_start,
                    TimeEntry.start_time < week_end,
                )
            )
        ) or 0.0

        all_pending = await db.scalar(
            select(func.count(WeeklySubmission.id)).where(
                WeeklySubmission.status == SubmissionStatus.submitted
            )
        ) or 0

        base["total_users"] = total_users
        base["active_projects"] = active_projects
        base["org_hours_this_week"] = round(float(total_hours_week), 1)
        base["all_pending_approvals"] = all_pending

    return base

@router.get("/charts")
async def get_charts_data(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Returns chart data for the current user.
    """
    today = date.today()
    week_start = today - timedelta(days=today.weekday())
    
    # 1. Weekly breakdown (last 7 days grouped by day)
    from collections import defaultdict
    
    stmt = (
        select(
            func.date(TimeEntry.start_time).label("entry_date"),
            func.coalesce(func.sum(TimeEntry.duration_seconds) / 3600.0, 0.0).label("hours")
        )
        .where(
            and_(
                TimeEntry.user_id == current_user.id,
                TimeEntry.start_time >= week_start
            )
        )
        .group_by(func.date(TimeEntry.start_time))
    )
    result = await db.execute(stmt)
    weekly_hours_dict = {str(row.entry_date): round(float(row.hours), 1) for row in result.all()}
    
    weekly_data = []
    for i in range(7):
        d = week_start + timedelta(days=i)
        d_str = str(d)
        weekly_data.append({
            "name": d.strftime("%a"),
            "hours": weekly_hours_dict.get(d_str, 0)
        })
        
    # 2. Project breakdown (this month)
    month_start = today.replace(day=1)
    stmt_proj = (
        select(
            Project.name,
            func.coalesce(func.sum(TimeEntry.duration_seconds) / 3600.0, 0.0).label("hours")
        )
        .join(Project, Project.id == TimeEntry.project_id)
        .where(
            and_(
                TimeEntry.user_id == current_user.id,
                TimeEntry.start_time >= month_start
            )
        )
        .group_by(Project.name)
    )
    result_proj = await db.execute(stmt_proj)
    project_data = [{"name": row.name, "value": round(float(row.hours), 1)} for row in result_proj.all()]
    
    return {
        "weekly": weekly_data,
        "projects": project_data
    }
