from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.models.time_entry import TimeEntry
import uuid

class AnalyticsEngine:
    @staticmethod
    async def get_user_productivity_score(db: AsyncSession, user_id: uuid.UUID):
        result = await db.execute(select(TimeEntry).where(TimeEntry.user_id == user_id))
        entries = result.scalars().all()
        total_hours = sum(entry.hours for entry in entries)
        return {"total_hours": total_hours, "score": min(100, (total_hours / 40.0) * 100)}
