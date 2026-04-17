import asyncio
from app.database import async_sessionmaker, engine
from app.models.submission import WeeklySubmission, SubmissionStatus
from app.routers.submissions import approve_submission
from app.models.user import User
from sqlalchemy import select
from fastapi.exceptions import HTTPException

async def test():
    async with async_sessionmaker(engine)() as db:
        result = await db.execute(select(WeeklySubmission).where(WeeklySubmission.status == SubmissionStatus.submitted))
        sub = result.scalars().first()
        if not sub:
            print("No submitted timesheets.")
            return

        print("Testing with submission_id:", sub.id)
        # Find project manager or admin
        result_user = await db.execute(select(User).limit(1))
        current_user = result_user.scalars().first()
        try:
            res = await approve_submission(sub.id, db, current_user)
            print("Success!", getattr(res, "export_url", "No export_url"))
        except HTTPException as he:
            print("HTTP Exception:", he.detail)
        except Exception as e:
            print("Other Exception:", str(e))

asyncio.run(test())
