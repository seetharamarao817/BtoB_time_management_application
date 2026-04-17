"""
Enterprise PDF Timesheet Generator
====================================
Produces a fully-branded, landscape A4 PDF that mirrors the admin live-preview template.
Supports:
  • Org logo (loaded from disk)
  • Accent colour (admin-configured)
  • Visible columns (admin-configured)
  • Employee signature (base64 PNG or text)
  • Manager signature (base64 PNG or text) — omitted on pre-approval drafts
  • Header / footer notes
"""

from __future__ import annotations

import base64
import io
import json
import os
from datetime import datetime

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas as rl_canvas
from reportlab.platypus import Table, TableStyle

from app.config import get_settings

cfg = get_settings()

# ── Page geometry (landscape A4) ─────────────────────────────────────────────
PW, PH = landscape(A4)   # 841.89 × 595.28 pt
M = 18                   # side margin, pt
HEADER_H  = 72           # accent header band
INFO_H    = 42           # employee info bar
FOOTER_H  = 24           # branded footer bar
SIG_H     = 58           # signature block height
SIG_BOTTOM = FOOTER_H + 6   # bottom y of signature boxes


# ── Colour helpers ────────────────────────────────────────────────────────────

def _h2f(hex_color: str) -> tuple[float, float, float]:
    """Hex string → (r, g, b) floats 0-1."""
    h = hex_color.lstrip("#")
    if len(h) == 3:
        h = h[0]*2 + h[1]*2 + h[2]*2
    return (int(h[0:2], 16)/255, int(h[2:4], 16)/255, int(h[4:6], 16)/255)


def _blend(c: tuple, white_pct: float) -> tuple:
    """Blend colour toward white.  white_pct=0.9 → 90 % white."""
    return tuple(x * (1 - white_pct) + white_pct for x in c)


def _rl_color(c: tuple) -> colors.Color:
    return colors.Color(*c)


# ── Signature loader ──────────────────────────────────────────────────────────

def _sig_reader(sig: str | None) -> ImageReader | None:
    """Return ImageReader for a base64 data-URL signature, or None."""
    if sig and sig.startswith("data:image"):
        try:
            _, data = sig.split(",", 1)
            return ImageReader(io.BytesIO(base64.b64decode(data)))
        except Exception:
            pass
    return None


# ── Logo loader ───────────────────────────────────────────────────────────────

def _logo_reader(logo_url: str | None) -> ImageReader | None:
    """
    logo_url is the value stored in org_settings.org_logo_url, e.g.
    '/storage/logos/org_logo_xyz.jpeg'
    We strip the leading '/storage' and join with cfg.STORAGE_BASE_PATH.
    """
    if not logo_url:
        return None
    # '/storage/logos/file.jpg' → 'logos/file.jpg'
    rel = logo_url
    for prefix in ("/storage/", "/storage"):
        if rel.startswith(prefix):
            rel = rel[len(prefix):]
            break
    rel = rel.lstrip("/")
    path = os.path.join(cfg.STORAGE_BASE_PATH, rel)
    if os.path.exists(path):
        try:
            return ImageReader(path)
        except Exception:
            pass
    return None


# ── Main generator ────────────────────────────────────────────────────────────

class PDFGenerator:

    @staticmethod
    def generate_weekly_report(
        # Employee
        user_name: str,
        week_start: str,
        week_end: str | None = None,
        entries: list | None = None,
        employee_sig: str | None = None,
        employee_name: str | None = None,
        job_title: str | None = None,
        department: str | None = None,
        # Manager (omit on pre-approval)
        manager_name: str | None = None,
        manager_sig: str | None = None,
        approved_date: str | None = None,
        # Org branding
        org_name: str = "Organisation",
        org_logo_url: str | None = None,   # stored in org_settings
        org_address: str | None = None,
        org_email: str | None = None,
        org_phone: str | None = None,
        org_website: str | None = None,
        accent_hex: str = "#4f46e5",
        # Template config (from timesheet_columns_json)
        visible_columns: list | None = None,  # [{key, label}]
        header_note: str | None = None,
        footer_note: str | None = None,
        signatory_label: str = "Employee Signature",
        approver_label: str = "Manager Approval",
    ) -> str:
        entries = entries or []
        visible_columns = visible_columns or [
            {"key": "date",    "label": "Date"},
            {"key": "project", "label": "Project"},
            {"key": "task",    "label": "Task"},
            {"key": "hours",   "label": "Hours"},
            {"key": "description", "label": "Description"},
        ]

        # Output path
        safe_name = user_name.replace(" ", "_")
        file_name  = f"timesheet_{safe_name}_{week_start}.pdf"
        out_dir    = os.path.join(cfg.STORAGE_BASE_PATH, "pdfs")
        os.makedirs(out_dir, exist_ok=True)
        file_path  = os.path.join(out_dir, file_name)

        # Colours
        ac   = _h2f(accent_hex)              # accent (0-1 rgb)
        ac_l = _blend(ac, 0.90)              # 10 % accent + 90 % white
        ac_m = _blend(ac, 0.94)              # very light accent

        # Pre-load images
        logo_img  = _logo_reader(org_logo_url)
        emp_sig_img = _sig_reader(employee_sig)
        mgr_sig_img = _sig_reader(manager_sig)

        # Stats
        total_h    = sum(float(e.get("hours", 0)) for e in entries)
        billable_h = sum(
            float(e.get("hours", 0))
            for e in entries
            if str(e.get("billable", "Yes")).lower() not in ("no", "false", "0")
        )
        util_pct = round((total_h / 40) * 100) if total_h else 0

        c = rl_canvas.Canvas(file_path, pagesize=landscape(A4))

        # ── ① HEADER BAND ────────────────────────────────────────────────────
        c.setFillColorRGB(*ac)
        c.rect(0, PH - HEADER_H, PW, HEADER_H, fill=1, stroke=0)

        # Logo
        LOGO_SZ = 56
        LOGO_X  = M
        LOGO_Y  = PH - HEADER_H + (HEADER_H - LOGO_SZ) / 2
        if logo_img:
            # Frosted backing
            c.setFillColorRGB(*_blend(ac, 0.82))
            c.roundRect(LOGO_X - 2, LOGO_Y - 2, LOGO_SZ + 4, LOGO_SZ + 4, 6, fill=1, stroke=0)
            c.drawImage(logo_img, LOGO_X, LOGO_Y, LOGO_SZ, LOGO_SZ,
                        preserveAspectRatio=True, mask="auto")
        text_x = M + (LOGO_SZ + 10 if logo_img else 0)

        # Org name + contact
        c.setFillColorRGB(1, 1, 1)
        c.setFont("Helvetica-Bold", 17)
        c.drawString(text_x, PH - 22, org_name)

        c.setFont("Helvetica", 8)
        c.setFillColorRGB(1, 1, 1)
        line_y = PH - 34
        infos = [x for x in [org_address, org_email, org_phone] if x]
        for info in infos[:3]:
            c.drawString(text_x, line_y, info[:70])
            line_y -= 11
        if org_website:
            c.setFont("Helvetica", 7)
            c.drawString(text_x, line_y, org_website[:60])

        # Title block (right side)
        TITLE_W = 190
        TITLE_X = PW - M - TITLE_W
        TITLE_Y = PH - HEADER_H + 6
        TITLE_H = HEADER_H - 12
        c.setFillColorRGB(*_blend(ac, 0.86))
        c.roundRect(TITLE_X, TITLE_Y, TITLE_W, TITLE_H, 6, fill=1, stroke=0)

        c.setFillColorRGB(1, 1, 1)
        c.setFont("Helvetica-Bold", 23)
        c.drawCentredString(TITLE_X + TITLE_W / 2, PH - 30, "TIMESHEET")

        c.setFont("Helvetica", 7)
        c.setFillColorRGB(1, 1, 1)
        c.drawCentredString(TITLE_X + TITLE_W / 2, PH - 42, "OFFICIAL WEEKLY REPORT")

        c.setFont("Helvetica-Bold", 9)
        period = f"{week_start}  –  {week_end}" if week_end else week_start
        c.drawCentredString(TITLE_X + TITLE_W / 2, PH - 56, period)

        cy = PH - HEADER_H   # current y (canvas) after header

        # ── ② EMPLOYEE INFO + STATS BAR ──────────────────────────────────────
        c.setFillColorRGB(*ac_m)
        c.rect(0, cy - INFO_H, PW, INFO_H, fill=1, stroke=0)

        # Left accent stripe
        c.setStrokeColorRGB(*ac)
        c.setLineWidth(2.5)
        c.line(M, cy - INFO_H + 5, M, cy - 5)

        c.setFillColorRGB(*ac)
        c.setFont("Helvetica-Bold", 6)
        c.drawString(M + 6, cy - 12, "EMPLOYEE")

        c.setFillColorRGB(0.05, 0.05, 0.1)
        c.setFont("Helvetica-Bold", 13)
        c.drawString(M + 6, cy - 25, employee_name or user_name)

        c.setFillColorRGB(0.35, 0.35, 0.50)
        c.setFont("Helvetica", 8)
        parts = [p for p in [job_title, department] if p]
        c.drawString(M + 6, cy - 36, "  ·  ".join(parts) if parts else "")

        # Stats chips
        STAT_W = 62
        stats = [
            ("TOTAL HOURS", f"{total_h:.1f}h"),
            ("BILLABLE",    f"{billable_h:.1f}h"),
            ("UTILISATION", f"{util_pct}%"),
        ]
        sx = PW - M - len(stats) * (STAT_W + 5)
        for lbl, val in stats:
            c.setFillColorRGB(*ac_l)
            c.roundRect(sx, cy - INFO_H + 4, STAT_W, INFO_H - 8, 4, fill=1, stroke=0)
            c.setFillColorRGB(*ac)
            c.setFont("Helvetica-Bold", 14)
            c.drawCentredString(sx + STAT_W / 2, cy - 24, val)
            c.setFillColorRGB(0.40, 0.40, 0.55)
            c.setFont("Helvetica", 6)
            c.drawCentredString(sx + STAT_W / 2, cy - 34, lbl)
            sx += STAT_W + 5

        cy -= INFO_H

        # ── ③ OPTIONAL HEADER NOTE ───────────────────────────────────────────
        if header_note:
            NOTE_H = 16
            c.setFillColorRGB(1, 0.97, 0.82)
            c.roundRect(M, cy - NOTE_H - 3, PW - 2*M, NOTE_H, 3, fill=1, stroke=0)
            c.setFillColorRGB(0.55, 0.35, 0.0)
            c.setFont("Helvetica-Oblique", 8)
            c.drawString(M + 6, cy - 13, f"⚠  {header_note[:130]}")
            cy -= NOTE_H + 8

        cy -= 5  # padding

        # ── ④ TIME ENTRIES TABLE ─────────────────────────────────────────────
        def entry_val(e: dict, key: str) -> str:
            if key == "date":
                return str(e.get("date", ""))
            if key == "project":
                return str(e.get("project") or e.get("project_name") or e.get("custom_project") or "—")
            if key == "task":
                return str(e.get("task") or e.get("task_name") or e.get("custom_task") or "—")
            if key == "hours":
                h = float(e.get("hours", 0))
                return "—" if h == 0 else f"{h:.1f}h"
            if key == "description":
                return str(e.get("description") or e.get("notes") or "")[:50]
            if key == "notes":
                return str(e.get("notes") or "")[:50]
            if key == "billable":
                h = float(e.get("hours", 0))
                if h == 0:
                    return "—"
                return "Yes" if str(e.get("billable", "Yes")).lower() not in ("no", "false", "0") else "No"
            return str(e.get(key) or "")

        header_row = [col["label"] for col in visible_columns]

        # Track which data rows are empty days (hours == 0 and no project) for grey styling
        empty_row_indices = []
        data_rows = []
        for i, e in enumerate(entries):
            data_rows.append([entry_val(e, col["key"]) for col in visible_columns])
            if float(e.get("hours", 0)) == 0 and not e.get("project", "").strip():
                empty_row_indices.append(i + 1)   # +1 because row 0 is the header

        total_row  = [
            f"{total_h:.1f}h" if col["key"] == "hours"
            else "WEEKLY TOTAL" if col["key"] == "date"
            else ""
            for col in visible_columns
        ]
        table_data = [header_row] + data_rows + [total_row]

        # ── Column widths — fixed for key cols, flex for remainder
        FIXED_W = {"date": 80, "hours": 44, "billable": 40}   # increased date width
        avail_w = PW - 2*M
        fixed_total = sum(FIXED_W.get(c_["key"], 0) for c_ in visible_columns)
        flex_cols   = [c_ for c_ in visible_columns if c_["key"] not in FIXED_W]
        flex_w = (avail_w - fixed_total) / max(len(flex_cols), 1)
        col_widths  = [FIXED_W.get(c_["key"], flex_w) for c_ in visible_columns]

        hours_idx = next((i for i, c_ in enumerate(visible_columns) if c_["key"] == "hours"), -1)

        tbl_style_cmds = [
            # Header row
            ("BACKGROUND",    (0,  0), (-1, 0),  _rl_color(ac)),
            ("TEXTCOLOR",     (0,  0), (-1, 0),  colors.white),
            ("FONTNAME",      (0,  0), (-1, 0),  "Helvetica-Bold"),
            ("FONTSIZE",      (0,  0), (-1, 0),  8),
            ("TOPPADDING",    (0,  0), (-1, 0),  7),
            ("BOTTOMPADDING", (0,  0), (-1, 0),  7),
            # Data rows
            ("FONTNAME",      (0,  1), (-1, -2), "Helvetica"),
            ("FONTSIZE",      (0,  1), (-1, -2), 8),
            ("TOPPADDING",    (0,  1), (-1, -1), 5),
            ("BOTTOMPADDING", (0,  1), (-1, -1), 5),
            ("TEXTCOLOR",     (0,  1), (-1, -2), colors.Color(0.12, 0.12, 0.18)),
            ("ROWBACKGROUNDS",(0,  1), (-1, -2), [colors.white, _rl_color(_blend(ac, 0.97))]),
            # Total row
            ("BACKGROUND",    (0, -1), (-1, -1), _rl_color(ac_l)),
            ("FONTNAME",      (0, -1), (-1, -1), "Helvetica-Bold"),
            ("TEXTCOLOR",     (0, -1), (-1, -1), _rl_color(ac)),
            ("LINEABOVE",     (0, -1), (-1, -1), 1.2, _rl_color(_blend(ac, 0.65))),
            # Grid
            ("LINEBELOW",     (0,  0), (-1,  0), 0,   colors.white),
            ("LINEBELOW",     (0,  1), (-1, -2), 0.3, colors.Color(0.88, 0.88, 0.92)),
            ("LEFTPADDING",   (0,  0), (-1, -1), 8),
            ("RIGHTPADDING",  (0,  0), (-1, -1), 8),
            ("VALIGN",        (0,  0), (-1, -1), "MIDDLE"),
        ]
        if hours_idx >= 0:
            tbl_style_cmds += [
                ("TEXTCOLOR",  (hours_idx, 1), (hours_idx, -2), _rl_color(ac)),
                ("FONTNAME",   (hours_idx, 1), (hours_idx, -2), "Helvetica-Bold"),
                ("ALIGN",      (hours_idx, 0), (hours_idx, -1), "CENTER"),
            ]

        # Grey-italic for empty (no-activity) day rows
        for ri in empty_row_indices:
            tbl_style_cmds += [
                ("TEXTCOLOR", (0, ri), (-1, ri), colors.Color(0.65, 0.65, 0.70)),
                ("FONTNAME",  (0, ri), (-1, ri), "Helvetica-Oblique"),
                ("BACKGROUND",(0, ri), (-1, ri), colors.Color(0.97, 0.97, 0.98)),
            ]

        t = Table(table_data, colWidths=col_widths, repeatRows=1)
        t.setStyle(TableStyle(tbl_style_cmds))

        reserved = SIG_BOTTOM + SIG_H + 8 + (18 if footer_note else 0)
        t_w, t_h = t.wrapOn(c, avail_w, cy - reserved)
        t.drawOn(c, M, cy - t_h)
        cy -= t_h + 6

        # ── ⑤ OPTIONAL FOOTER NOTE ───────────────────────────────────────────
        if footer_note:
            c.setFillColorRGB(0.94, 0.94, 0.96)
            c.roundRect(M, cy - 16, PW - 2*M, 14, 3, fill=1, stroke=0)
            c.setFillColorRGB(0.40, 0.40, 0.50)
            c.setFont("Helvetica-Oblique", 7)
            c.drawString(M + 5, cy - 10, footer_note[:160])
            cy -= 22

        # ── ⑥ SIGNATURE BLOCKS ───────────────────────────────────────────────
        SIG_W = (PW - 2*M - 14) / 2
        # Employee
        ex = M
        ey = SIG_BOTTOM
        c.setFillColorRGB(*ac_m)
        c.roundRect(ex, ey, SIG_W, SIG_H, 5, fill=1, stroke=0)
        c.setStrokeColorRGB(*ac)
        c.setLineWidth(2.5)
        c.line(ex, ey + 5, ex, ey + SIG_H - 5)

        c.setFillColorRGB(*ac)
        c.setFont("Helvetica-Bold", 7)
        c.drawString(ex + 8, ey + SIG_H - 11, signatory_label.upper())

        if emp_sig_img:
            c.drawImage(emp_sig_img, ex + 8, ey + 18, width=130, height=28,
                        preserveAspectRatio=True, mask="auto")
        elif employee_sig and not employee_sig.startswith("data:"):
            c.setFont("Courier-BoldOblique", 13)
            c.setFillColorRGB(*_blend(ac, 0.35))
            c.drawString(ex + 8, ey + 28, employee_sig[:35])

        c.setStrokeColorRGB(*_blend(ac, 0.5))
        c.setLineWidth(0.5)
        c.line(ex + 8, ey + 14, ex + SIG_W - 8, ey + 14)

        c.setFont("Helvetica", 7)
        c.setFillColorRGB(0.40, 0.40, 0.55)
        c.drawString(ex + 8, ey + 7, employee_name or user_name)
        c.drawRightString(ex + SIG_W - 8, ey + 7, datetime.now().strftime("%d %b %Y"))

        # Manager
        mx = M + SIG_W + 14
        my = SIG_BOTTOM
        is_approved = bool(manager_name)
        if is_approved:
            c.setFillColorRGB(*ac_m)
            c.roundRect(mx, my, SIG_W, SIG_H, 5, fill=1, stroke=0)
            c.setStrokeColorRGB(*ac)
            c.setLineWidth(2.5)
            c.line(mx, my + 5, mx, my + SIG_H - 5)
            c.setFillColorRGB(*ac)
        else:
            c.setFillColorRGB(0.96, 0.96, 0.97)
            c.roundRect(mx, my, SIG_W, SIG_H, 5, fill=1, stroke=0)
            c.setStrokeColorRGB(0.75, 0.75, 0.82)
            c.setLineWidth(0.8)
            c.setDash(4, 3)
            c.roundRect(mx, my, SIG_W, SIG_H, 5, fill=0, stroke=1)
            c.setDash()
            c.setFillColorRGB(0.55, 0.55, 0.65)

        c.setFont("Helvetica-Bold", 7)
        c.drawString(mx + 8, my + SIG_H - 11, approver_label.upper())

        if mgr_sig_img:
            c.drawImage(mgr_sig_img, mx + 8, my + 18, width=130, height=28,
                        preserveAspectRatio=True, mask="auto")
        elif manager_name and manager_sig and not manager_sig.startswith("data:"):
            c.setFont("Courier-BoldOblique", 13)
            c.setFillColorRGB(*_blend(ac, 0.35))
            c.drawString(mx + 8, my + 28, manager_sig[:35])
        elif not manager_name:
            c.setFont("Helvetica-Oblique", 9)
            c.setFillColorRGB(0.65, 0.65, 0.75)
            c.drawCentredString(mx + SIG_W / 2, my + 33, "Awaiting Manager Approval")

        c.setStrokeColorRGB(*(ac if is_approved else (0.72, 0.72, 0.80)))
        c.setLineWidth(0.5)
        c.setDash()
        c.line(mx + 8, my + 14, mx + SIG_W - 8, my + 14)

        c.setFont("Helvetica", 7)
        if is_approved:
            c.setFillColorRGB(0.15, 0.15, 0.25)
            c.drawString(mx + 8, my + 7, manager_name)
            c.setFillColorRGB(0.35, 0.35, 0.50)
            c.drawRightString(mx + SIG_W - 8, my + 7, approved_date or datetime.now().strftime("%d %b %Y"))
        else:
            c.setFillColorRGB(0.55, 0.55, 0.65)
            c.drawString(mx + 8, my + 7, "Authorised Signatory")
            c.drawRightString(mx + SIG_W - 8, my + 7, "Date")

        # ── ⑦ FOOTER BAR ─────────────────────────────────────────────────────
        c.setFillColorRGB(*ac)
        c.rect(0, 0, PW, FOOTER_H, fill=1, stroke=0)
        c.setFillColorRGB(1, 1, 1)
        c.setFont("Helvetica-Bold", 8)
        c.drawString(M, 8, f"{org_name}  —  Confidential")
        c.setFont("Helvetica", 7)
        c.setFillColorRGB(1, 1, 1)
        c.drawRightString(PW - M, 8, f"Generated {datetime.now().strftime('%d %b %Y %H:%M')}  ·  Page 1 of 1")

        c.save()
        return file_path
