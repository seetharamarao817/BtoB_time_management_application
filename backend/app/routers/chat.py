import uuid
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from pydantic import BaseModel

from app.core.dependencies import get_db, get_current_user
from app.models.user import User
from app.models.chat import ChatSession, ChatMessage
from app.services.chat_pipeline import ChatPipeline

router = APIRouter()
chat_pipeline = ChatPipeline()

class SessionCreateRequest(BaseModel):
    title: str = "New Chat"

class SessionResponse(BaseModel):
    id: uuid.UUID
    title: str
    created_at: str

class MessageSendRequest(BaseModel):
    content: str
    project_id: Optional[str] = None
    model: Optional[str] = None

class MessageResponse(BaseModel):
    id: uuid.UUID
    role: str
    content: str
    provider: str
    created_at: str
    tokens_used: int
    time_taken: float

@router.get("/sessions", response_model=List[SessionResponse])
async def get_sessions(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    result = await db.execute(
        select(ChatSession)
        .where(ChatSession.user_id == current_user.id)
        .order_by(ChatSession.created_at.desc())
    )
    sessions = result.scalars().all()
    return [{"id": s.id, "title": s.title, "created_at": s.created_at.isoformat()} for s in sessions]

@router.post("/sessions", response_model=SessionResponse, status_code=status.HTTP_201_CREATED)
async def create_session(
    body: SessionCreateRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    session = ChatSession(user_id=current_user.id, title=body.title)
    db.add(session)
    await db.commit()
    await db.refresh(session)
    return {"id": session.id, "title": session.title, "created_at": session.created_at.isoformat()}

@router.get("/sessions/{session_id}/messages", response_model=List[MessageResponse])
async def get_messages(
    session_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # Verify ownership
    result = await db.execute(select(ChatSession).where(ChatSession.id == session_id, ChatSession.user_id == current_user.id))
    session = result.scalars().first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    msgs_result = await db.execute(
        select(ChatMessage)
        .where(ChatMessage.session_id == session_id)
        .order_by(ChatMessage.created_at.asc())
    )
    messages = msgs_result.scalars().all()
    return [
        {
            "id": m.id,
            "role": m.role,
            "content": m.content,
            "provider": m.provider,
            "created_at": m.created_at.isoformat(),
            "tokens_used": m.tokens_used,
            "time_taken": m.time_taken
        }
        for m in messages
    ]

@router.post("/sessions/{session_id}/message")
async def send_message(
    session_id: uuid.UUID,
    body: MessageSendRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # Verify ownership
    result = await db.execute(select(ChatSession).where(ChatSession.id == session_id, ChatSession.user_id == current_user.id))
    session = result.scalars().first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    # Save User Message
    user_msg = ChatMessage(
        session_id=session.id,
        role="user",
        content=body.content,
        provider="user"
    )
    db.add(user_msg)
    await db.commit()

    # Get recent history
    msgs_result = await db.execute(
        select(ChatMessage)
        .where(ChatMessage.session_id == session_id)
        .order_by(ChatMessage.created_at.asc())
    )
    db_history = msgs_result.scalars().all()
    history = [{"role": msg.role, "content": msg.content} for msg in db_history[:-1]] # exclude latest

    # Generate response
    response_data = await chat_pipeline.chat(
        user_query=body.content,
        history=history,
        context_session_id=body.project_id if body.project_id else None,
        selected_model=body.model
    )

    # Save Assistant Message
    assistant_msg = ChatMessage(
        session_id=session.id,
        role="assistant",
        content=response_data["response"],
        provider=response_data["provider"],
        tokens_used=response_data["tokens"],
        time_taken=response_data["time"]
    )
    db.add(assistant_msg)
    
    # Auto-update title if it's the first message
    if session.title == "New Chat":
        session.title = body.content[:30] + "..."
    
    await db.commit()
    await db.refresh(assistant_msg)

    return {
        "message": {
            "id": assistant_msg.id,
            "role": assistant_msg.role,
            "content": assistant_msg.content,
            "provider": assistant_msg.provider,
            "created_at": assistant_msg.created_at.isoformat(),
            "tokens_used": assistant_msg.tokens_used,
            "time_taken": assistant_msg.time_taken
        },
        "context_chunks": response_data.get("context_chunks", [])
    }
