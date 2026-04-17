from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_
from sqlalchemy.orm import selectinload
from typing import List
import uuid, os, json
from datetime import datetime, date, timezone, timedelta

from app.schemas.submission import SubmissionResponse, SubmissionCreate
from app.core.dependencies import get_db, get_current_user
from app.models.submission import WeeklySubmission, SubmissionStatus
from app.models.time_entry import TimeEntry, WeekStatus
from app.models.user import User

router = APIRouter()


# ─── PDF helpers ──────────────────────────────────────────────────────────────

async def _get_org_pdf_context(db: AsyncSession) -> dict:
    """Load org settings and timesheet template config for PDF generation."""
    from app.models.org_settings import OrgSettings
    org = (await db.execute(select(OrgSettings).limit(1))).scalars().first()
    if not org:
        return {}
    ctx: dict = {
        "org_name":     org.org_name or "Organisation",
        "org_logo_url": org.org_logo_url,
        "org_address":  org.org_address_line1 or "",
        "org_email":    org.org_email or "",
        "org_phone":    org.org_phone or "",
        "org_website":  org.org_website or "",
        "accent_hex":   "#4f46e5",
        "visible_columns": None,
        "header_note":  org.timesheet_header_note or "",
        "footer_note":  org.timesheet_footer_note or "",
        "signatory_label": "Employee Signature",
        "approver_label":  "Manager Approval",
    }
    if org.timesheet_columns_json:
        try:
            tpl = json.loads(org.timesheet_columns_json)
            if tpl.get("accentColor"):      ctx["accent_hex"]      = tpl["accentColor"]
            if tpl.get("signatoryLabel"):   ctx["signatory_label"] = tpl["signatoryLabel"]
            if tpl.get("approverLabel"):    ctx["approver_label"]  = tpl["approverLabel"]
            cols = tpl.get("columns", [])
            visible = [{"key": c["key"], "label": c["label"]} for c in cols if c.get("visible", True)]
            if visible:
                ctx["visible_columns"] = visible
        except Exception:
            pass
    return ctx


async def _build_entry_dicts(db: AsyncSession, user_id: uuid.UUID,
                             week_start_dt: datetime, week_end_dt: datetime) -> list:
    """Fetch time entries for a user/week and convert to PDF-ready dicts."""
    q = await db.execute(
        select(TimeEntry)
        .options(
            selectinload(TimeEntry.project),
            selectinload(TimeEntry.task),
        )
        .where(and_(
            TimeEntry.user_id == user_id,
            TimeEntry.start_time >= week_start_dt,
            TimeEntry.start_time <  week_end_dt,
        ))
        .order_by(TimeEntry.start_time)
    )
    rows = []
    for en in q.scalars().all():
        notes_raw = en.notes or ""
        description = ""
        notes_out   = ""
        billable    = True
        try:
            nd = json.loads(notes_raw)
            description = nd.get("description", "")
            notes_out   = nd.get("notes", "")
            billable    = nd.get("billable", True)
        except Exception:
            description = notes_raw
        rows.append({
            "date":        en.start_time.strftime("%a %d %b"),   # short: "Mon 14 Apr" (no year — shown in header)
            "project":     (en.project.name if en.project else None) or en.custom_project or "—",
            "task":        (en.task.name if en.task else None) or en.custom_task or "—",
            "hours":       round(float(en.duration_seconds or 0) / 3600, 2),
            "description": description,
            "notes":       notes_out,
            "billable":    "Yes" if billable else "No",
            "_date_key":   en.start_time.date(),   # internal — used for grouping
        })

    # ── Group by date and fill missing days so all 7 weekdays are present ──
    from datetime import timedelta as _td
    entries_by_date: dict = {}
    for r in rows:
        dk = r.pop("_date_key")
        entries_by_date.setdefault(dk, []).append(r)

    final_rows = []
    base_date = week_start_dt.date()
    for offset in range(7):
        day = base_date + _td(days=offset)
        day_entries = entries_by_date.get(day)
        if day_entries:
            final_rows.extend(day_entries)
        else:
            # Placeholder row — no activity logged for this day
            final_rows.append({
                "date":        day.strftime("%a %d %b"),
                "project":     "",
                "task":        "",
                "hours":       0,
                "description": "",
                "notes":       "",
                "billable":    "—",
            })

    return final_rows


@router.get("/me", response_model=List[SubmissionResponse])
async def get_my_submissions(db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Get the current user's own submissions, irrespective of their role."""
    from sqlalchemy.orm import selectinload
    result = await db.execute(
        select(WeeklySubmission)
        .options(selectinload(WeeklySubmission.approvals))
        .where(WeeklySubmission.user_id == current_user.id)
        .order_by(WeeklySubmission.submitted_at.desc())
    )
    subs = result.scalars().all()
    return [SubmissionResponse.from_orm_with_approval(s) for s in subs]

@router.get("/", response_model=List[SubmissionResponse])
async def get_submissions(db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Employees see their own (all statuses); managers/admins see ALL pending submissions."""
    from app.models.user import UserRole
    from sqlalchemy.orm import selectinload
    if current_user.role in [UserRole.org_admin, UserRole.super_admin]:
        result = await db.execute(
            select(WeeklySubmission)
            .options(selectinload(WeeklySubmission.approvals))
            .where(WeeklySubmission.status == SubmissionStatus.submitted)
            .order_by(WeeklySubmission.submitted_at.desc())
        )
    elif current_user.role == UserRole.project_manager:
        from app.models.user import User as UserModel
        result = await db.execute(
            select(WeeklySubmission)
            .join(UserModel, WeeklySubmission.user_id == UserModel.id)
            .options(selectinload(WeeklySubmission.approvals))
            .where(
                and_(
                    WeeklySubmission.status == SubmissionStatus.submitted,
                    UserModel.manager_id == current_user.id
                )
            )
            .order_by(WeeklySubmission.submitted_at.desc())
        )
    else:
        result = await db.execute(
            select(WeeklySubmission)
            .options(selectinload(WeeklySubmission.approvals))
            .where(WeeklySubmission.user_id == current_user.id)
            .order_by(WeeklySubmission.submitted_at.desc())
        )
    subs = result.scalars().all()
    return [SubmissionResponse.from_orm_with_approval(s) for s in subs]

@router.post("/", response_model=SubmissionResponse, status_code=status.HTTP_201_CREATED)
async def create_submission(
    submission_in: SubmissionCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # 1. Parse week start date
    try:
        week_start = datetime.strptime(submission_in.week_start_date, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format. Use YYYY-MM-DD")

    week_start_dt = datetime(week_start.year, week_start.month, week_start.day, 0, 0, 0, tzinfo=timezone.utc)
    week_end_dt   = week_start_dt + timedelta(days=7)

    # 2. Check for existing submission — allow resubmit if rejected
    existing_result = await db.execute(
        select(WeeklySubmission).where(
            and_(
                WeeklySubmission.user_id == current_user.id,
                WeeklySubmission.week_start_date == week_start
            )
        )
    )
    existing_sub = existing_result.scalars().first()
    if existing_sub:
        if existing_sub.status == SubmissionStatus.rejected:
            existing_sub.status       = SubmissionStatus.submitted
            existing_sub.submitted_at = datetime.now(timezone.utc)
            entries_q = await db.execute(
                select(TimeEntry).where(
                    and_(TimeEntry.user_id == current_user.id,
                         TimeEntry.start_time >= week_start_dt,
                         TimeEntry.start_time <  week_end_dt)
                )
            )
            for entry in entries_q.scalars().all():
                entry.week_status = WeekStatus.submitted

            # Regenerate submitted PDF
            try:
                from app.services.pdf_generator import PDFGenerator
                org_ctx       = await _get_org_pdf_context(db)
                entry_dicts   = await _build_entry_dicts(db, current_user.id, week_start_dt, week_end_dt)
                week_end_date = week_start + timedelta(days=4)
                pdf_path = PDFGenerator.generate_weekly_report(
                    user_name=current_user.full_name,
                    week_start=str(week_start),
                    week_end=str(week_end_date),
                    entries=entry_dicts,
                    employee_sig=submission_in.employee_signature or current_user.signature_text,
                    employee_name=current_user.full_name,
                    job_title=getattr(current_user, "job_title", None),
                    department=getattr(current_user, "department", None),
                    **org_ctx,
                )
                existing_sub.submitted_pdf_url = "/storage/pdfs/" + os.path.basename(pdf_path)
            except Exception as e:
                print(f"[PDF] Error generating submitted PDF on resubmit: {e}")

            if submission_in.employee_signature:
                existing_sub.employee_signature = submission_in.employee_signature

            await db.commit()
            await db.refresh(existing_sub)
            await db.execute(select(WeeklySubmission).options(selectinload(WeeklySubmission.approvals)).where(WeeklySubmission.id == existing_sub.id))
            return SubmissionResponse.from_orm_with_approval(existing_sub)
        else:
            raise HTTPException(status_code=400, detail="Week already submitted or approved. Cannot resubmit.")

    # 3. Verify there are time entries for this week
    entries_q = await db.execute(
        select(TimeEntry).where(
            and_(
                TimeEntry.user_id == current_user.id,
                TimeEntry.start_time >= week_start_dt,
                TimeEntry.start_time <  week_end_dt,
            )
        )
    )
    entries = entries_q.scalars().all()
    if not entries:
        raise HTTPException(status_code=400, detail="Cannot submit an empty week with no time entries")

    # 4. Create Submission record
    week_end_date = week_start + timedelta(days=6)
    new_submission = WeeklySubmission(
        user_id=current_user.id,
        week_start_date=week_start,
        week_end_date=week_end_date,
        status=SubmissionStatus.submitted,
        submitted_at=datetime.now(timezone.utc),
        employee_signature=submission_in.employee_signature,
    )
    db.add(new_submission)

    # 5. Update Entry Statuses
    for entry in entries:
        entry.week_status = WeekStatus.submitted

    # 6. Notify Managers/Admins
    from app.models.notification import Notification, NotificationType
    from app.models.user import UserRole
    admins_q = await db.execute(
        select(User).where(User.role.in_([UserRole.org_admin, UserRole.project_manager]))
    )
    for pm in admins_q.scalars().all():
        db.add(Notification(
            recipient_id=pm.id,
            sender_id=current_user.id,
            type=NotificationType.submission_received,
            title="Timesheet Submitted",
            body=f"{current_user.full_name} submitted their timesheet for week {week_start}.",
            reference_id=new_submission.id,
            reference_type="submission"
        ))

    # Flush so new_submission gets its UUID
    await db.flush()

    # 7. Generate branded submitted PDF (employee sig, no manager sig yet)
    try:
        from app.services.pdf_generator import PDFGenerator
        org_ctx     = await _get_org_pdf_context(db)
        entry_dicts = await _build_entry_dicts(db, current_user.id, week_start_dt, week_end_dt)
        week_end_fri = week_start + timedelta(days=4)
        pdf_path = PDFGenerator.generate_weekly_report(
            user_name=current_user.full_name,
            week_start=week_start.strftime("%d %b %Y"),
            week_end=week_end_fri.strftime("%d %b %Y"),
            entries=entry_dicts,
            employee_sig=submission_in.employee_signature or current_user.signature_text,
            employee_name=current_user.full_name,
            job_title=getattr(current_user, "job_title", None),
            department=getattr(current_user, "department", None),
            **org_ctx,
        )
        new_submission.submitted_pdf_url = "/storage/pdfs/" + os.path.basename(pdf_path)
    except Exception as e:
        print(f"[PDF] Error generating submitted PDF: {e}")

    await db.commit()
    await db.refresh(new_submission)
    return SubmissionResponse.from_orm_with_approval(new_submission)

@router.post("/{submission_id}/approve", response_model=SubmissionResponse)
async def approve_submission(
    submission_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    from app.models.user import UserRole
    if current_user.role not in [UserRole.project_manager, UserRole.org_admin, UserRole.super_admin]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only managers can approve submissions")

    result = await db.execute(
        select(WeeklySubmission).options(selectinload(WeeklySubmission.approvals)).where(WeeklySubmission.id == submission_id)
    )
    submission = result.scalars().first()
    if not submission:
        raise HTTPException(status_code=404, detail="Submission not found")

    if submission.status == SubmissionStatus.approved:
        return SubmissionResponse.from_orm_with_approval(submission)

    submission.status      = SubmissionStatus.approved
    submission.approved_at = datetime.now(timezone.utc)

    # Create ManagerApproval record
    from app.models.approval import ManagerApproval, ApprovalAction
    approval = ManagerApproval(
        submission_id=submission.id,
        manager_id=current_user.id,
        action=ApprovalAction.approved,
        notes=None,
    )
    db.add(approval)

    # Notify employee
    from app.models.notification import Notification, NotificationType
    db.add(Notification(
        recipient_id=submission.user_id,
        sender_id=current_user.id,
        type=NotificationType.submission_approved,
        title="Timesheet Approved",
        body=f"Your timesheet for week {submission.week_start_date} was approved.",
        reference_id=submission.id,
        reference_type="submission"
    ))

    # ── Generate Co-Signed PDF with full org branding ──────────────────────
    from app.services.pdf_generator import PDFGenerator
    employee = await db.get(User, submission.user_id)

    week_start_dt = datetime(
        submission.week_start_date.year, submission.week_start_date.month,
        submission.week_start_date.day, 0, 0, 0, tzinfo=timezone.utc
    )
    week_end_dt  = week_start_dt + timedelta(days=7)
    week_end_fri = submission.week_start_date + timedelta(days=4)

    try:
        org_ctx     = await _get_org_pdf_context(db)
        entry_dicts = await _build_entry_dicts(db, submission.user_id, week_start_dt, week_end_dt)
        pdf_path = PDFGenerator.generate_weekly_report(
            user_name=employee.full_name,
            week_start=submission.week_start_date.strftime("%d %b %Y"),
            week_end=week_end_fri.strftime("%d %b %Y"),
            entries=entry_dicts,
            employee_sig=submission.employee_signature or employee.signature_text,
            employee_name=employee.full_name,
            job_title=getattr(employee, "job_title", None),
            department=getattr(employee, "department", None),
            manager_name=current_user.full_name,
            manager_sig=current_user.signature_text,
            approved_date=datetime.now(timezone.utc).strftime("%d %b %Y"),
            **org_ctx,
        )
        submission.export_url = "/storage/pdfs/" + os.path.basename(pdf_path)
    except Exception as e:
        print(f"[PDF] Error generating co-signed PDF: {e}")

    await db.commit()
    await db.refresh(submission)
    result2 = await db.execute(
        select(WeeklySubmission).options(selectinload(WeeklySubmission.approvals)).where(WeeklySubmission.id == submission.id)
    )
    return SubmissionResponse.from_orm_with_approval(result2.scalars().first())

@router.post("/{submission_id}/reject", response_model=SubmissionResponse)
async def reject_submission(
    submission_id: uuid.UUID,
    rejection_reason: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    from app.models.user import UserRole
    from sqlalchemy.orm import selectinload
    if current_user.role not in [UserRole.project_manager, UserRole.org_admin, UserRole.super_admin]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only managers can reject submissions")

    result = await db.execute(
        select(WeeklySubmission).options(selectinload(WeeklySubmission.approvals)).where(WeeklySubmission.id == submission_id)
    )
    submission = result.scalars().first()
    if not submission:
        raise HTTPException(status_code=404, detail="Submission not found")

    if submission.status == SubmissionStatus.rejected:
        return SubmissionResponse.from_orm_with_approval(submission)

    submission.status = SubmissionStatus.rejected

    # Create ManagerApproval rejection record
    from app.models.approval import ManagerApproval, ApprovalAction
    approval = ManagerApproval(
        submission_id=submission.id,
        manager_id=current_user.id,
        action=ApprovalAction.rejected,
        notes=rejection_reason,
    )
    db.add(approval)

    # Reset TimeEntry status so employee can re-enter
    week_start_dt = datetime(
        submission.week_start_date.year, submission.week_start_date.month,
        submission.week_start_date.day, 0, 0, 0, tzinfo=timezone.utc
    )
    week_end_dt = week_start_dt + timedelta(days=7)
    entries_query = await db.execute(
        select(TimeEntry).where(
            and_(TimeEntry.user_id == submission.user_id, TimeEntry.start_time >= week_start_dt, TimeEntry.start_time < week_end_dt)
        )
    )
    for entry in entries_query.scalars().all():
        entry.week_status = WeekStatus.rejected

    # Notify employee
    from app.models.notification import Notification, NotificationType
    notif = Notification(
        recipient_id=submission.user_id,
        sender_id=current_user.id,
        type=NotificationType.submission_rejected,
        title="Timesheet Rejected",
        body=f"Your timesheet for week {submission.week_start_date} was rejected. Reason: {rejection_reason}",
        reference_id=submission.id,
        reference_type="submission"
    )
    db.add(notif)

    await db.commit()
    await db.refresh(submission)
    result2 = await db.execute(
        select(WeeklySubmission).options(selectinload(WeeklySubmission.approvals)).where(WeeklySubmission.id == submission.id)
    )
    submission = result2.scalars().first()
    return SubmissionResponse.from_orm_with_approval(submission)
