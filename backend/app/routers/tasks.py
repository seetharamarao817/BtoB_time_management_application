from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from typing import List
import uuid

from app.schemas.task import TaskResponse, TaskCreate, TaskUpdate, TaskCommentCreate, TaskCommentResponse
from app.core.dependencies import get_db, get_current_user
from app.models.task import Task, TaskComment, TaskStatus
from app.models.project import Project
from app.models.user import User

router = APIRouter()

@router.get("/", response_model=List[TaskResponse])
async def get_tasks(
    project_id: uuid.UUID | None = None, 
    assigned_to_me: bool = False,
    created_by_me: bool = False,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    from sqlalchemy.orm import selectinload
    query = select(Task).options(
        selectinload(Task.project),
        selectinload(Task.creator),
        selectinload(Task.assignee),
        selectinload(Task.comments).joinedload(TaskComment.author)
    )
    if project_id:
        query = query.where(Task.project_id == project_id)
    if assigned_to_me:
        query = query.where(Task.assignee_id == current_user.id)
    if created_by_me:
        query = query.where(Task.creator_id == current_user.id)
        
    result = await db.execute(query.order_by(Task.deadline.asc().nulls_last()))
    tasks = result.scalars().all()
    
    # Map additional names for frontend
    for t in tasks:
        # Load project name
        if t.project:
            setattr(t, "project_name", t.project.name)
        if t.creator:
            setattr(t, "creator_name", t.creator.full_name)
        
        # Map author names in comments
        for c in t.comments:
            if c.author:
                setattr(c, "author_name", c.author.full_name)
                
    return tasks

@router.post("/", response_model=TaskResponse, status_code=status.HTTP_201_CREATED)
async def create_task(
    task_in: TaskCreate, 
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    project = await db.get(Project, task_in.project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
        
    new_task = Task(**task_in.model_dump(), creator_id=current_user.id)
    db.add(new_task)
    
    # Notify assignee if any
    if new_task.assignee_id:
        from app.models.notification import Notification, NotificationType
        notif = Notification(
            recipient_id=new_task.assignee_id,
            sender_id=current_user.id,
            type=NotificationType.task_added,
            title="New Task Assigned",
            body=f"You have been assigned to task '{new_task.name}' in project '{project.name}'.",
            reference_id=new_task.id,
            reference_type="task"
        )
        db.add(notif)
        
    await db.commit()
    
    # Reload with relationships
    from sqlalchemy.orm import selectinload
    from sqlalchemy import select
    result = await db.execute(
        select(Task).options(
            selectinload(Task.project),
            selectinload(Task.creator),
            selectinload(Task.assignee),
            selectinload(Task.comments).joinedload(TaskComment.author)
        ).where(Task.id == new_task.id)
    )
    loaded_task = result.scalars().first()
    
    if loaded_task.project:
        setattr(loaded_task, "project_name", loaded_task.project.name)
    if loaded_task.creator:
        setattr(loaded_task, "creator_name", loaded_task.creator.full_name)
    for c in loaded_task.comments:
        if c.author:
            setattr(c, "author_name", c.author.full_name)
            
    return loaded_task

@router.get("/{task_id}", response_model=TaskResponse)
async def get_task(task_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    from sqlalchemy.orm import selectinload
    from sqlalchemy import select
    result = await db.execute(
        select(Task).options(
            selectinload(Task.project),
            selectinload(Task.creator),
            selectinload(Task.assignee),
            selectinload(Task.comments).joinedload(TaskComment.author)
        ).where(Task.id == task_id)
    )
    task = result.scalars().first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
        
    if task.project:
        setattr(task, "project_name", task.project.name)
    if task.creator:
        setattr(task, "creator_name", task.creator.full_name)
    for c in task.comments:
        if c.author:
            setattr(c, "author_name", c.author.full_name)
            
    return task

@router.patch("/{task_id}", response_model=TaskResponse)
async def update_task(
    task_id: uuid.UUID, 
    task_in: TaskUpdate, 
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    task = await db.get(Task, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
        
    update_data = task_in.model_dump(exclude_unset=True)
    
    # If starting/finishing, maybe log audit or notify manager
    if "status" in update_data and update_data["status"] == "submitted":
        from app.models.notification import Notification, NotificationType
        # Notify task creator (manager)
        if task.creator_id:
            notif = Notification(
                recipient_id=task.creator_id,
                sender_id=current_user.id,
                type=NotificationType.system_info,
                title="Task Submitted",
                body=f"Employee {current_user.full_name} submitted task '{task.name}'.",
                reference_id=task.id,
                reference_type="task"
            )
            db.add(notif)

    for key, value in update_data.items():
        setattr(task, key, value)
        
    await db.commit()
    
    from sqlalchemy.orm import selectinload
    from sqlalchemy import select
    result = await db.execute(
        select(Task).options(
            selectinload(Task.project),
            selectinload(Task.creator),
            selectinload(Task.assignee),
            selectinload(Task.comments).joinedload(TaskComment.author)
        ).where(Task.id == task_id)
    )
    loaded_task = result.scalars().first()
    
    if loaded_task.project:
        setattr(loaded_task, "project_name", loaded_task.project.name)
    if loaded_task.creator:
        setattr(loaded_task, "creator_name", loaded_task.creator.full_name)
    for c in loaded_task.comments:
        if c.author:
            setattr(c, "author_name", c.author.full_name)
            
    return loaded_task

@router.post("/{task_id}/comments", response_model=TaskCommentResponse)
async def add_comment(
    task_id: uuid.UUID,
    comment_in: TaskCommentCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    task = await db.get(Task, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
        
    comment = TaskComment(
        task_id=task_id,
        user_id=current_user.id,
        content=comment_in.content
    )
    db.add(comment)
    await db.commit()
    await db.refresh(comment)
    
    # Notify participants
    from app.models.notification import Notification, NotificationType
    recipient_id = None
    if current_user.id == task.assignee_id:
        recipient_id = task.creator_id
    elif current_user.id == task.creator_id:
        recipient_id = task.assignee_id
        
    if recipient_id:
        notif = Notification(
            recipient_id=recipient_id,
            sender_id=current_user.id,
            type=NotificationType.system_info,
            title="New Update on Task",
            body=f"{current_user.full_name} posted a comment on '{task.name}'.",
            reference_id=task.id,
            reference_type="task"
        )
        db.add(notif)
        await db.commit()

    setattr(comment, "author_name", current_user.full_name)
    return comment

@router.delete("/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_task(task_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    task = await db.get(Task, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    await db.delete(task)
    await db.commit()
