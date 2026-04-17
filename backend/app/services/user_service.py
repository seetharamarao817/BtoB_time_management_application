import uuid
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.models.user import User

class UserService:
    @staticmethod
    async def get_my_profile(db: AsyncSession, user_id: uuid.UUID) -> User:
        """Fetch the full user profile including role for identity sync."""
        user = await db.get(User, user_id)
        return user

    @staticmethod
    async def list_all_users(db: AsyncSession) -> list[User]:
        """Admin only: List all registered users."""
        result = await db.execute(select(User).order_by(User.created_at.desc()))
        return result.scalars().all()

    @staticmethod
    async def update_user_role(db: AsyncSession, user_id: uuid.UUID, new_role: str) -> User:
        """Admin only: Promote or demote a user."""
        from app.models.user import UserRole
        user = await db.get(User, user_id)
        if not user:
            return None
        
        user.role = UserRole(new_role)
        await db.commit()
        await db.refresh(user)
        return user
