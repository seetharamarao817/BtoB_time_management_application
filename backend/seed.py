"""
Database seed script — creates 4 test users (one per role) and initial org settings.
Run: python seed.py
"""
import asyncio
import sys
import os

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from passlib.context import CryptContext
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy import select

from app.config import get_settings
from app.database import Base
from app.models.user import User, UserRole
from app.models.org_settings import OrgSettings
from app.models.project import Project, ProjectMember, MemberRole

settings = get_settings()
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

SEED_USERS = [
    {
        "email": "employee@timetrack.dev",
        "full_name": "Alice Employee",
        "role": UserRole.employee,
        "password": "Password123!",
        "timezone": "Asia/Kolkata",
    },
    {
        "email": "manager@timetrack.dev",
        "full_name": "Bob Manager",
        "role": UserRole.project_manager,
        "password": "Password123!",
        "timezone": "America/New_York",
    },
    {
        "email": "admin@timetrack.dev",
        "full_name": "Carol Admin",
        "role": UserRole.org_admin,
        "password": "Password123!",
        "timezone": "UTC",
    },
    {
        "email": "superadmin@timetrack.dev",
        "full_name": "Dave SuperAdmin",
        "role": UserRole.super_admin,
        "password": "Password123!",
        "timezone": "UTC",
    },
]


async def seed():
    engine = create_async_engine(settings.DATABASE_URL, echo=False)
    SessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

    async with SessionLocal() as db:
        print("🌱 Seeding database...")

        # Org Settings
        existing_settings = await db.execute(select(OrgSettings))
        if not existing_settings.scalar_one_or_none():
            org = OrgSettings(
                grace_period_days=5,
                target_hours_per_day=8,
                default_week_start="monday",
                lock_enabled=True,
                auto_lock=True,
            )
            db.add(org)
            print("  ✅ Created org settings")

        # Users
        created_users = {}
        for u_data in SEED_USERS:
            existing = await db.execute(select(User).where(User.email == u_data["email"]))
            if existing.scalar_one_or_none():
                print(f"  ⏭  User {u_data['email']} already exists")
                continue
            user = User(
                email=u_data["email"],
                full_name=u_data["full_name"],
                role=u_data["role"],
                timezone=u_data["timezone"],
                hashed_password=pwd_context.hash(u_data["password"]),
                is_active=True,
            )
            db.add(user)
            await db.flush()
            created_users[u_data["role"]] = user
            print(f"  ✅ Created user: {u_data['email']} [{u_data['role'].value}]")

        # Demo Project
        existing_project = await db.execute(select(Project).where(Project.name == "Demo Project"))
        if not existing_project.scalar_one_or_none():
            admin_user = created_users.get(UserRole.org_admin)
            if not admin_user:
                admin_result = await db.execute(select(User).where(User.email == "admin@timetrack.dev"))
                admin_user = admin_result.scalar_one_or_none()

            if admin_user:
                project = Project(
                    name="Demo Project",
                    description="A demo project for testing the time tracking system.",
                    color="#6366f1",
                    owner_id=admin_user.id,
                )
                db.add(project)
                await db.flush()

                # Add all seeded users as members
                for role, user in created_users.items():
                    member_role = MemberRole.manager if role in (UserRole.org_admin, UserRole.project_manager) else MemberRole.member
                    db.add(ProjectMember(project_id=project.id, user_id=user.id, role=member_role))
                print("  ✅ Created Demo Project with all seeded users as members")

        await db.commit()
        print("\n🎉 Seed complete!")
        print("\n📋 Login credentials:")
        for u in SEED_USERS:
            print(f"   {u['role'].value:20s}  {u['email']:35s}  pw: {u['password']}")

    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(seed())
