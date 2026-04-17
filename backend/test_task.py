import asyncio
from app.database import async_sessionmaker, engine
from app.models.task import Task
from sqlalchemy import select

async def test_tasks():
    async with async_sessionmaker(engine)() as db:
        result = await db.execute(select(Task).limit(1))
        task = result.scalars().first()
        if task:
            print("Found Task:", task.id, "Status:", task.status)
        else:
            print("No tasks found.")

asyncio.run(test_tasks())
