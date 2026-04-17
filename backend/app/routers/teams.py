"""
Teams Router — full management: create, list, update, delete teams,
add/remove members, assign/remove projects.
"""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from typing import List
import uuid

from app.schemas.team import TeamResponse, TeamCreate, TeamUpdate, TeamMemberAdd, TeamProjectAssign, TeamDetailResponse
from app.core.dependencies import get_db, get_current_user
from app.services.team_service import TeamService
from app.models.user import User, UserRole
from app.models.team import Team, TeamMember, ProjectTeam

router = APIRouter()


def _require_admin(user: User):
    if user.role not in [UserRole.org_admin, UserRole.super_admin]:
        raise HTTPException(status_code=403, detail="Admin access required")


def _require_manager_or_admin(user: User):
    if user.role not in [UserRole.org_admin, UserRole.super_admin, UserRole.project_manager]:
        raise HTTPException(status_code=403, detail="Manager or Admin access required")


# ─── CRUD ─────────────────────────────────────────────────────────────────────

@router.get("/", response_model=List[TeamDetailResponse])
async def list_teams(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Admin/Manager: List all teams with member count and project count."""
    _require_manager_or_admin(current_user)

    result = await db.execute(select(Team))
    teams = result.scalars().all()

    response = []
    for team in teams:
        # Load members
        mem_result = await db.execute(
            select(TeamMember, User)
            .join(User, User.id == TeamMember.user_id)
            .where(TeamMember.team_id == team.id)
        )
        members = [
            {
                "user_id": str(u.id),
                "full_name": u.full_name,
                "email": u.email,
                "role": u.role,
                "avatar_url": u.avatar_url,
                "joined_at": tm.joined_at.isoformat(),
            }
            for tm, u in mem_result.all()
        ]

        # Load project assignments
        proj_result = await db.execute(
            select(ProjectTeam).where(ProjectTeam.team_id == team.id)
        )
        project_ids = [str(pt.project_id) for pt in proj_result.scalars().all()]

        # Manager info
        manager = None
        if team.manager_id:
            mgr = await db.get(User, team.manager_id)
            if mgr:
                manager = {"user_id": str(mgr.id), "full_name": mgr.full_name, "email": mgr.email}

        response.append({
            "id": str(team.id),
            "name": team.name,
            "description": team.description,
            "manager_id": str(team.manager_id) if team.manager_id else None,
            "manager": manager,
            "members": members,
            "project_ids": project_ids,
            "member_count": len(members),
            "project_count": len(project_ids),
            "created_at": team.created_at.isoformat(),
            "updated_at": team.updated_at.isoformat(),
        })

    return response


@router.post("/", response_model=TeamResponse, status_code=status.HTTP_201_CREATED)
async def create_team(
    team_in: TeamCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Admin Only: Create a new team."""
    _require_admin(current_user)
    return await TeamService.create_team(db, **team_in.model_dump())


@router.patch("/{team_id}", response_model=TeamResponse)
async def update_team(
    team_id: uuid.UUID,
    team_in: TeamUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Admin Only: Update team name, description, or assign a manager."""
    _require_admin(current_user)

    team = await db.get(Team, team_id)
    if not team:
        raise HTTPException(status_code=404, detail="Team not found")

    data = team_in.model_dump(exclude_unset=True)

    # Validate manager exists and has proper role if being set
    if "manager_id" in data and data["manager_id"]:
        manager = await db.get(User, data["manager_id"])
        if not manager:
            raise HTTPException(status_code=404, detail="Manager user not found")
        # Auto-upgrade to project_manager if they are still an employee
        if manager.role == UserRole.employee:
            manager.role = UserRole.project_manager

    for key, value in data.items():
        setattr(team, key, value)

    await db.commit()
    await db.refresh(team)
    return team


@router.delete("/{team_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_team(
    team_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Admin Only: Delete a team (removes members and project assignments via cascade)."""
    _require_admin(current_user)
    team = await db.get(Team, team_id)
    if not team:
        raise HTTPException(status_code=404, detail="Team not found")
    await db.delete(team)
    await db.commit()


# ─── Members ──────────────────────────────────────────────────────────────────

@router.post("/{team_id}/members", status_code=status.HTTP_204_NO_CONTENT)
async def add_team_member(
    team_id: uuid.UUID,
    member_in: TeamMemberAdd,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Admin/PM: Add an employee to a team."""
    _require_manager_or_admin(current_user)

    success = await TeamService.add_member(db, team_id, member_in.user_id)
    if not success:
        raise HTTPException(status_code=400, detail="Failed to add member (may already be in team or user not found)")


@router.delete("/{team_id}/members/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_team_member(
    team_id: uuid.UUID,
    user_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Admin/PM: Remove an employee from a team."""
    _require_manager_or_admin(current_user)

    result = await db.execute(
        select(TeamMember).where(
            TeamMember.team_id == team_id,
            TeamMember.user_id == user_id,
        )
    )
    member = result.scalars().first()
    if not member:
        raise HTTPException(status_code=404, detail="Member not in this team")

    await db.delete(member)
    await db.commit()


# ─── Project Assignments ──────────────────────────────────────────────────────

@router.post("/{team_id}/projects", status_code=status.HTTP_204_NO_CONTENT)
async def assign_team_to_project(
    team_id: uuid.UUID,
    assignment: TeamProjectAssign,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Admin Only: Assign a team to a project."""
    _require_admin(current_user)

    success = await TeamService.assign_to_project(db, team_id, assignment.project_id)
    if not success:
        raise HTTPException(status_code=400, detail="Failed to assign (may already be assigned or entities not found)")


@router.delete("/{team_id}/projects/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_team_from_project(
    team_id: uuid.UUID,
    project_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Admin Only: Remove a team from a project."""
    _require_admin(current_user)

    result = await db.execute(
        select(ProjectTeam).where(
            ProjectTeam.team_id == team_id,
            ProjectTeam.project_id == project_id,
        )
    )
    pt = result.scalars().first()
    if not pt:
        raise HTTPException(status_code=404, detail="Team is not assigned to this project")

    await db.delete(pt)
    await db.commit()
