"""
Projects Router
  GET  /projects/                       → Role-gated list
  POST /projects/                       → Admin: create project
  GET  /projects/{id}                   → Role-filtered detail view
  PUT  /projects/{id}                   → Admin: update project
  DELETE /projects/{id}                 → Admin: delete project
  POST /projects/{id}/members           → Admin: add member
  DELETE /projects/{id}/members/{uid}   → Admin: remove member
  GET  /projects/{id}/members           → List project members
  PATCH /projects/{id}/members/{uid}/role → Admin: change member role (to manager)
"""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from pydantic import BaseModel
from typing import List, Optional
import uuid

from app.schemas.project import ProjectResponse, ProjectCreate, ProjectUpdate
from app.core.dependencies import get_db, get_current_user
from app.models.project import Project, ProjectMember, MemberRole
from app.models.user import User, UserRole, AccountStatus

router = APIRouter()


def _assert_admin(user: User):
    if user.role not in [UserRole.org_admin, UserRole.super_admin]:
        raise HTTPException(status_code=403, detail="Admin access required")


def _project_to_dict(project: Project, role: UserRole) -> dict:
    """
    Serialize a project, hiding budget/client_email/client_phone for non-admin/non-manager.
    Employees see: name, description, color, status, priority, client_name, client_company,
                   client_country, is_international_client, start_date, deadline,
                   estimated_hours, tags, members
    Managers see:  all of the above + full client contact details
    Admins see:    everything including budget
    """
    is_admin = role in [UserRole.org_admin, UserRole.super_admin]
    is_manager = is_admin or role == UserRole.project_manager

    base = {
        "id": str(project.id),
        "name": project.name,
        "description": project.description,
        "color": project.color,
        "status": project.status,
        "priority": project.priority,
        "client_name": project.client_name,
        "client_company": project.client_company,
        "client_country": project.client_country,
        "is_international_client": project.is_international_client,
        "start_date": project.start_date.isoformat() if project.start_date else None,
        "deadline": project.deadline.isoformat() if project.deadline else None,
        "estimated_hours": project.estimated_hours,
        "tags": project.tags,
        "week_start": project.week_start,
        "owner_id": str(project.owner_id),
        "created_at": project.created_at.isoformat(),
        "updated_at": project.updated_at.isoformat(),
        "documents": [
            {
                "id": str(d.id),
                "file_name": d.file_name,
                "file_path": d.file_path,
                "content_type": d.content_type,
                "file_size_bytes": d.file_size_bytes,
                "uploaded_by_id": str(d.uploaded_by_id) if d.uploaded_by_id else None,
                "uploaded_at": d.uploaded_at.isoformat(),
            }
            for d in getattr(project, "documents", [])
        ],
        # Members list placeholder (populated separately if needed)
        "budget_currency": project.budget_currency,
    }

    # Manager+ sees client contact info
    if is_manager:
        base["client_email"] = project.client_email
        base["client_phone"] = project.client_phone
    else:
        base["client_email"] = None
        base["client_phone"] = None

    # Admin only sees budget
    if is_admin:
        base["budget"] = float(project.budget) if project.budget else None
    else:
        base["budget"] = None

    return base


# ─── List ─────────────────────────────────────────────────────────────────────

@router.get("/")
async def get_projects(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Admin/Manager → all projects.
    Employee → only projects they are a member of.
    """
    from sqlalchemy.orm import selectinload
    
    if current_user.role in [UserRole.org_admin, UserRole.super_admin, UserRole.project_manager]:
        result = await db.execute(select(Project).options(selectinload(Project.members).joinedload(ProjectMember.user), selectinload(Project.documents)))
    else:
        result = await db.execute(
            select(Project)
            .join(ProjectMember, ProjectMember.project_id == Project.id)
            .where(ProjectMember.user_id == current_user.id)
            .options(selectinload(Project.members).joinedload(ProjectMember.user), selectinload(Project.documents))
        )
    projects = result.scalars().all()
    
    # We serialize using _project_to_dict to enforce RBAC
    output = []
    for p in projects:
        data = _project_to_dict(p, current_user.role)
        # also include manager info
        managers = []
        for pm in p.members:
            if pm.role == MemberRole.manager:
                managers.append({"id": str(pm.user.id), "name": pm.user.full_name})
        data["managers"] = managers
        # also pass general members count
        data["members_count"] = len(p.members)
        output.append(data)
        
    return output


# ─── CRUD ─────────────────────────────────────────────────────────────────────

@router.post("/", response_model=ProjectResponse, status_code=status.HTTP_201_CREATED)
async def create_project(
    project_in: ProjectCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _assert_admin(current_user)
    new_proj = Project(**project_in.model_dump(), owner_id=current_user.id)
    db.add(new_proj)
    await db.commit()
    await db.refresh(new_proj)
    return new_proj


@router.get("/{project_id}", response_model=ProjectResponse)
async def get_project(
    project_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from sqlalchemy.orm import selectinload
    project = await db.execute(select(Project).options(selectinload(Project.documents)).where(Project.id == project_id))
    project = project.scalars().first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    # Employee access check
    if current_user.role == UserRole.employee:
        result = await db.execute(
            select(ProjectMember).where(
                ProjectMember.project_id == project_id,
                ProjectMember.user_id == current_user.id,
            )
        )
        if not result.scalars().first():
            raise HTTPException(status_code=403, detail="Not a member of this project")

    return project


@router.put("/{project_id}", response_model=ProjectResponse)
async def update_project(
    project_id: uuid.UUID,
    project_in: ProjectUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _assert_admin(current_user)
    project = await db.get(Project, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    for key, value in project_in.model_dump(exclude_unset=True).items():
        setattr(project, key, value)

    await db.commit()
    await db.refresh(project)
    return project


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_project(
    project_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _assert_admin(current_user)
    project = await db.get(Project, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    await db.delete(project)
    await db.commit()


# ─── Member Management ────────────────────────────────────────────────────────

class AddMemberRequest(BaseModel):
    user_id: uuid.UUID
    role: MemberRole = MemberRole.member


class UpdateMemberRoleRequest(BaseModel):
    role: MemberRole


@router.post("/{project_id}/members", status_code=status.HTTP_204_NO_CONTENT)
async def add_project_member(
    project_id: uuid.UUID,
    body: AddMemberRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Admin: Add a user to a project as member or manager."""
    _assert_admin(current_user)

    project = await db.get(Project, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    user = await db.get(User, body.user_id)
    if not user or user.account_status != AccountStatus.active:
        raise HTTPException(status_code=404, detail="User not found or not active")

    # Check if already a member
    existing = await db.execute(
        select(ProjectMember).where(
            ProjectMember.project_id == project_id,
            ProjectMember.user_id == body.user_id,
        )
    )
    if existing.scalars().first():
        raise HTTPException(status_code=400, detail="User is already a member of this project")

    # If assigned as manager on this project and user is employee → upgrade system role
    if body.role == MemberRole.manager and user.role == UserRole.employee:
        user.role = UserRole.project_manager

    member = ProjectMember(project_id=project_id, user_id=body.user_id, role=body.role)
    db.add(member)
    
    # Notify User
    from app.models.notification import Notification, NotificationType
    notif = Notification(
        recipient_id=user.id,
        sender_id=current_user.id,
        type=NotificationType.project_assigned,
        title="Project Assigned",
        body=f"You have been assigned to the project '{project.name}' as a {body.role.value}.",
        reference_id=project.id,
        reference_type="project"
    )
    db.add(notif)
    
    await db.commit()


@router.patch("/{project_id}/members/{user_id}/role", status_code=status.HTTP_204_NO_CONTENT)
async def update_member_role(
    project_id: uuid.UUID,
    user_id: uuid.UUID,
    body: UpdateMemberRoleRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Admin: Change a project member's role (member ↔ manager)."""
    _assert_admin(current_user)

    result = await db.execute(
        select(ProjectMember).where(
            ProjectMember.project_id == project_id,
            ProjectMember.user_id == user_id,
        )
    )
    member = result.scalars().first()
    if not member:
        raise HTTPException(status_code=404, detail="Member not found in this project")

    member.role = body.role

    # Sync system-level role if promoted to manager
    user = await db.get(User, user_id)
    project = await db.get(Project, project_id)
    if user and body.role == MemberRole.manager and user.role == UserRole.employee:
        user.role = UserRole.project_manager

    # Notify the member of their new role in the project
    if user and project:
        from app.models.notification import Notification, NotificationType
        role_label = "Project Manager" if body.role == MemberRole.manager else "Team Member"
        notif = Notification(
            recipient_id=user.id,
            sender_id=current_user.id,
            type=NotificationType.project_role_changed,
            title=f"Project Role Updated — {project.name}",
            body=f"Your role in project '{project.name}' has been changed to {role_label} by an administrator.",
            reference_id=project.id,
            reference_type="project"
        )
        db.add(notif)

    await db.commit()


@router.delete("/{project_id}/members/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_project_member(
    project_id: uuid.UUID,
    user_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Admin: Remove a user from a project."""
    _assert_admin(current_user)

    result = await db.execute(
        select(ProjectMember).where(
            ProjectMember.project_id == project_id,
            ProjectMember.user_id == user_id,
        )
    )
    member = result.scalars().first()
    if not member:
        raise HTTPException(status_code=404, detail="Member not found in this project")

    user = await db.get(User, user_id)
    project = await db.get(Project, project_id)

    await db.delete(member)

    # Notify the removed user
    if user and project:
        from app.models.notification import Notification, NotificationType
        notif = Notification(
            recipient_id=user.id,
            sender_id=current_user.id,
            type=NotificationType.removed_from_project,
            title=f"Removed from Project — {project.name}",
            body=f"You have been removed from the project '{project.name}' by an administrator.",
            reference_id=project.id,
            reference_type="project"
        )
        db.add(notif)

    await db.commit()


@router.get("/{project_id}/members", response_model=List[dict])
async def list_project_members(
    project_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List all members of a project."""
    result = await db.execute(
        select(ProjectMember, User)
        .join(User, User.id == ProjectMember.user_id)
        .where(ProjectMember.project_id == project_id)
    )
    return [
        {
            "user_id": str(u.id),
            "full_name": u.full_name,
            "email": u.email,
            "role": pm.role,
            "avatar_url": u.avatar_url,
            "department": u.department,
            "job_title": u.job_title,
            "joined_at": pm.joined_at.isoformat(),
        }
        for pm, u in result.all()
    ]


# ─── Document Management ──────────────────────────────────────────────────────

from fastapi import UploadFile, File
import os
import aiofiles
from app.config import get_settings
from app.models.project import ProjectDocument

@router.post("/{project_id}/documents", response_model=ProjectResponse)
async def upload_project_document(
    project_id: uuid.UUID,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Upload a document to the project (Admin or Manager)."""
    # 1. RBAC: Only PM or Admin
    if current_user.role not in [UserRole.org_admin, UserRole.super_admin, UserRole.project_manager]:
        raise HTTPException(status_code=403, detail="Only managers or admins can upload documents.")

    from sqlalchemy.orm import selectinload
    project_result = await db.execute(select(Project).options(selectinload(Project.documents)).where(Project.id == project_id))
    project = project_result.scalars().first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    # Validate file type
    allowed_types = ["application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/msword"]
    if file.content_type not in allowed_types:
        raise HTTPException(status_code=400, detail="Only PDF and DOCX files are allowed.")

    settings = get_settings()
    projects_storage_dir = os.path.join(settings.STORAGE_BASE_PATH, "projects", str(project_id))
    os.makedirs(projects_storage_dir, exist_ok=True)

    # Save file securely
    import secrets
    safe_filename = f"{secrets.token_hex(4)}_{file.filename}"
    file_location = os.path.join(projects_storage_dir, safe_filename)
    
    file_size_bytes = 0
    async with aiofiles.open(file_location, 'wb') as out_file:
        while content := await file.read(1024 * 1024):  # read in 1MB chunks
            await out_file.write(content)
            file_size_bytes += len(content)

    public_path = f"/storage/projects/{project_id}/{safe_filename}"

    # Add to DB
    new_doc = ProjectDocument(
        project_id=project_id,
        file_name=file.filename,
        file_path=public_path,
        content_type=file.content_type,
        file_size_bytes=file_size_bytes,
        uploaded_by_id=current_user.id
    )
    db.add(new_doc)
    await db.commit()
    await db.refresh(project)
    
    # Process file into Vector DB
    if file_location.lower().endswith(('.pdf', '.txt')):
        from app.services.document_pipeline import DocumentPipeline
        from starlette.concurrency import run_in_threadpool
        pipeline = DocumentPipeline()
        await run_in_threadpool(pipeline.process_file, file_location, "project", str(project_id))
    
    # Return updated project
    return project

@router.delete("/{project_id}/documents/{doc_id}", response_model=ProjectResponse)
async def delete_project_document(
    project_id: uuid.UUID,
    doc_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Delete a project document (Admin or Manager)."""
    if current_user.role not in [UserRole.org_admin, UserRole.super_admin, UserRole.project_manager]:
        raise HTTPException(status_code=403, detail="Only managers or admins can delete documents.")

    doc = await db.get(ProjectDocument, doc_id)
    if not doc or doc.project_id != project_id:
        raise HTTPException(status_code=404, detail="Document not found.")

    # Remove from filesystem
    settings = get_settings()
    # The file path is e.g. /storage/projects/uuid/filename.pdf
    # The true file path might differ if STORAGE_BASE_PATH is absolute, but here it's './storage'.
    # Because public_path starts with `/storage/`, we can strip prefix:
    if doc.file_path.startswith("/storage/"):
        relative_path = doc.file_path[len("/storage/"):]
        real_file_path = os.path.join(settings.STORAGE_BASE_PATH, relative_path)
        if os.path.exists(real_file_path):
            os.remove(real_file_path)

    await db.delete(doc)
    await db.commit()

    from sqlalchemy.orm import selectinload
    project_result = await db.execute(select(Project).options(selectinload(Project.documents)).where(Project.id == project_id))
    project = project_result.scalars().first()
    return project
