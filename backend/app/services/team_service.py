import uuid
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete
from app.models.team import Team, TeamMember, ProjectTeam

class TeamService:
    @staticmethod
    async def create_team(db: AsyncSession, name: str, description: str = None, manager_id: uuid.UUID = None) -> Team:
        new_team = Team(name=name, description=description, manager_id=manager_id)
        db.add(new_team)
        await db.commit()
        await db.refresh(new_team)
        return new_team

    @staticmethod
    async def add_member(db: AsyncSession, team_id: uuid.UUID, user_id: uuid.UUID) -> bool:
        membership = TeamMember(team_id=team_id, user_id=user_id)
        db.add(membership)
        try:
            await db.commit()
            return True
        except Exception:
            await db.rollback()
            return False

    @staticmethod
    async def assign_to_project(db: AsyncSession, team_id: uuid.UUID, project_id: uuid.UUID) -> bool:
        project_team = ProjectTeam(team_id=team_id, project_id=project_id)
        db.add(project_team)
        try:
            await db.commit()
            return True
        except Exception:
            await db.rollback()
            return False

    @staticmethod
    async def get_team_details(db: AsyncSession, team_id: uuid.UUID) -> Team:
        result = await db.execute(
            select(Team).where(Team.id == team_id)
        )
        return result.scalars().first()
