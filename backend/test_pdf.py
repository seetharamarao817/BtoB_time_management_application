import asyncio
from app.database import async_session_maker
from app.models.submission import WeeklySubmission
from sqlalchemy import select
from app.routers.submissions import approve_submission
import uuid

async def test_approve():
    async with async_session_maker() as db:
        result = await db.execute(select(WeeklySubmission).limit(1))
        sub = result.scalars().first()
        if sub:
            print("Found sub:", sub.id)
            # Try getting it
        else:
            print("No subs")
        
asyncio.run(test_approve())
