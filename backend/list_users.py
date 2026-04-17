import asyncio
from sqlalchemy import select
from app.database import async_session
from app.models.user import User

async def main():
    async with async_session() as db:
        users = await db.execute(select(User))
        for u in users.scalars().all():
            print(f"[{u.id}] Email: {u.email} | Role: {u.role} | Status: {u.account_status}")

asyncio.run(main())
