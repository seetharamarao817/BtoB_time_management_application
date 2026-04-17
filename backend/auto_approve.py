import asyncio
from sqlalchemy import select, update
from app.database import AsyncSessionLocal
from app.models.user import User, AccountStatus, UserRole

async def main():
    async with AsyncSessionLocal() as db:
        users = await db.execute(select(User))
        all_users = users.scalars().all()
        for u in all_users:
            u.account_status = AccountStatus.active
            u.role = UserRole.org_admin
            print(f"Set {u.email} to active org_admin!")
        await db.commit()

        # Let's verify
        users = await db.execute(select(User))
        for u in users.scalars().all():
            print(f"[{u.id}] Email: {u.email} | Role: {u.role} | Status: {u.account_status}")

asyncio.run(main())
