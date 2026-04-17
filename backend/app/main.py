"""
Advanced Weekly Time Tracking System — FastAPI Entry Point
"""
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
import logging
import os

from app.config import get_settings
from app.database import engine, Base

settings = get_settings()
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info(f"Starting {settings.APP_NAME} v{settings.APP_VERSION} [{settings.APP_ENV}]")
    os.makedirs(settings.STORAGE_BASE_PATH, exist_ok=True)
    os.makedirs(os.path.join(settings.STORAGE_BASE_PATH, "pdfs"), exist_ok=True)
    os.makedirs(os.path.join(settings.STORAGE_BASE_PATH, "templates"), exist_ok=True)
    yield
    logger.info("Shutting down...")
    await engine.dispose()


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description="Enterprise-grade weekly time tracking with RBAC and approval workflows.",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

# ─── CORS ─────────────────────────────────────────────────────────────────────
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ─── Routers ──────────────────────────────────────────────────────────────────
from app.routers import (  # noqa: E402
    auth, users, projects, tasks,
    time_entries, submissions, analytics,
    reports, templates,
    settings as settings_router,
    notifications,
    admin as admin_router,
    chat,
)

API_PREFIX = "/api/v1"

app.include_router(auth.router,             prefix="/auth",                      tags=["Authentication"])
app.include_router(users.router,            prefix=f"{API_PREFIX}/users",        tags=["Users"])
app.include_router(projects.router,         prefix=f"{API_PREFIX}/projects",     tags=["Projects"])
app.include_router(tasks.router,            prefix=f"{API_PREFIX}/tasks",        tags=["Tasks"])
app.include_router(time_entries.router,     prefix=f"{API_PREFIX}/time-entries", tags=["Time Entries"])
app.include_router(submissions.router,      prefix=f"{API_PREFIX}/submissions",  tags=["Submissions"])
app.include_router(analytics.router,        prefix=f"{API_PREFIX}/analytics",    tags=["Analytics"])
app.include_router(reports.router,          prefix=f"{API_PREFIX}/reports",      tags=["Reports"])
app.include_router(templates.router,        prefix=f"{API_PREFIX}/templates",    tags=["Templates"])
app.include_router(settings_router.router,  prefix=f"{API_PREFIX}/settings",     tags=["Settings"])
app.include_router(notifications.router,    prefix=f"{API_PREFIX}/notifications", tags=["Notifications"])
app.include_router(admin_router.router,     prefix=f"{API_PREFIX}/admin",        tags=["Admin"])
app.include_router(chat.router,             prefix=f"{API_PREFIX}/chat",         tags=["Chat", "RAG"])

# Static files — serve uploaded logos etc.
app.mount("/storage", StaticFiles(directory=settings.STORAGE_BASE_PATH, check_dir=False), name="storage")


@app.get("/health", tags=["Health"])
async def health_check():
    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "env": settings.APP_ENV,
    }
