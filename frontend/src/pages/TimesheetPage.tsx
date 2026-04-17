/**
 * TimesheetPage — Enterprise Weekly Timesheet (Production-Ready)
 * ==============================================================
 * Features:
 *   ✅ Admin-template-driven column visibility & labels
 *   ✅ 5-day working week target (Mon–Fri)
 *   ✅ Timer integration — stops timer → accumulates hours for that day
 *   ✅ Excel-style inline editing for all visible columns
 *   ✅ Weekends: allow entries (default 0h), shown in PDF too
 *   ✅ Submitted weeks are fully read-only (cannot edit/re-submit)
 *   ✅ My Submissions tab: history with status, rejection reason
 *   ✅ PDF: today's date OR submitted_at date, employee signature in text
 *   ✅ Signature text properly saved via PATCH /users/me
 */

import { useState, useMemo, useCallback, useEffect } from 'react';
import { format, startOfWeek, addDays, isToday, isWeekend, parseISO } from 'date-fns';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ChevronLeft, ChevronRight, Send, FileSpreadsheet,
  Plus, Trash2, Loader2, CheckCircle2, AlertCircle,
  X, FileText, DollarSign, Timer, Pencil, Clock, Save,
  Lock, History, ChevronDown, ChevronUp,
  ThumbsUp, ThumbsDown, RotateCcw, Download,
} from 'lucide-react';
import { useApi } from '@/lib/api';
import { useSettings } from '@/contexts/SettingsContext';
import { useUser } from '@/contexts/UserContext';
import { useTimer } from '@/contexts/TimerContext';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

// ─── Types ────────────────────────────────────────────────────────────────────

interface ColConfig { key: string; label: string; visible: boolean; }
interface AdminTemplate {
  cols: ColConfig[];
  signatoryLabel: string;
  approverLabel: string;
  headerNote: string;
  footerNote: string;
}
interface TimeEntry {
  id: string;
  date: string;
  hours: number;
  task_id?: string;
  task_name?: string;
  project_id?: string;
  project_name?: string;
  description?: string;
  notes?: string;
  billable?: boolean;
  is_overtime?: boolean;
  week_status?: string;
  custom_project?: string;
  custom_task?: string;
}
interface Submission {
  id: string;
  week_start_date: string;
  week_end_date: string;
  status: 'submitted' | 'approved' | 'rejected';
  submitted_at: string;
  approved_at?: string;
  rejection_reason?: string;
  export_url?: string;
  submitted_pdf_url?: string;
}
interface ProjectTaskGroup {
  project_id: string;
  project_name: string;
  tasks: { id: string; name: string }[];
}
interface CellEdit { entryId: string; field: string; value: string; }
interface NewRowForm {
  projectInput: string; taskInput: string; project_id: string; task_id: string;
  billable: boolean; description: string; notes: string;
}

// ─── Template parser ──────────────────────────────────────────────────────────

const DEFAULT_COLS: ColConfig[] = [
  { key: 'project', label: 'Project', visible: true },
  { key: 'task', label: 'Task', visible: true },
  { key: 'hours', label: 'Hours', visible: true },
  { key: 'description', label: 'Description', visible: true },
  { key: 'billable', label: 'Billable', visible: false },
  { key: 'notes', label: 'Notes', visible: false },
];

function parseTemplate(settings: any): AdminTemplate {
  const d: AdminTemplate = {
    cols: DEFAULT_COLS, signatoryLabel: 'Employee Signature',
    approverLabel: 'Manager Approval', headerNote: '', footerNote: '',
  };
  if (settings?.timesheet_columns_json) {
    try {
      const p = JSON.parse(settings.timesheet_columns_json);
      const src = p.columns ?? (Array.isArray(p) ? p : null);
      if (src?.length) {
        d.cols = src.filter((c: ColConfig) => c.key !== 'date');
        if (p.signatoryLabel) d.signatoryLabel = p.signatoryLabel;
        if (p.approverLabel) d.approverLabel = p.approverLabel;
      }
    } catch { /* ignore */ }
  }
  if (settings?.timesheet_header_note) d.headerNote = settings.timesheet_header_note;
  if (settings?.timesheet_footer_note) d.footerNote = settings.timesheet_footer_note;
  return d;
}

const EMPTY_ROW: NewRowForm = {
  projectInput: '', taskInput: '', project_id: '', task_id: '',
  billable: true, description: '', notes: '',
};
const QUICK_HOURS = [0.5, 1, 1.5, 2, 3, 4, 6, 8];
const fieldCls = 'w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:text-white placeholder:text-slate-400';

// Status helpers
const STATUS_LABELS: Record<string, string> = { submitted: 'Pending Review', approved: 'Approved', rejected: 'Rejected' };
const STATUS_COLORS: Record<string, string> = {
  submitted: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300',
  approved: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300',
  rejected: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300',
};

// ─── Main Component ───────────────────────────────────────────────────────────

type PageTab = 'timesheet' | 'submissions';

export function TimesheetPage() {
  const [pageTab, setPageTab] = useState<PageTab>('timesheet');
  const [currentDate, setCurrentDate] = useState(new Date());
  const [showAddRow, setShowAddRow] = useState(false);
  const [newRow, setNewRow] = useState<NewRowForm>(EMPTY_ROW);
  const [addRowDate, setAddRowDate] = useState('');
  const [addRowHours, setAddRowHours] = useState('');
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [submitTargetWeek, setSubmitTargetWeek] = useState<string | null>(null);
  const [deleteEntryId, setDeleteEntryId] = useState<string | null>(null);
  const [cellEdit, setCellEdit] = useState<CellEdit | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [timerBanner, setTimerBanner] = useState<string | null>(null);

  const api = useApi();
  const queryClient = useQueryClient();
  const { settings } = useSettings();
  const { profile } = useUser();
  const { lastEntry, clearLastEntry } = useTimer();

  const tpl = useMemo(() => parseTemplate(settings), [settings]);
  const weekStartsOn = settings?.default_week_start === 'sunday' ? 0 : 1;
  const weekStart = startOfWeek(currentDate, { weekStartsOn });
  const weekDays = useMemo(() => Array.from({ length: 7 }).map((_, i) => addDays(weekStart, i)), [weekStart]);
  const workingDays = weekDays.filter(d => !isWeekend(d));

  const showToast = useCallback((type: 'success' | 'error', msg: string) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 3500);
  }, []);

  // ── Queries ──────────────────────────────────────────────────────────────

  const { data: entries = [], isLoading } = useQuery<TimeEntry[]>({
    queryKey: ['time_entries', format(weekStart, 'yyyy-MM-dd')],
    queryFn: async () => {
      const res = await api.get('/time-entries', {
        params: { start_date: format(weekStart, 'yyyy-MM-dd'), end_date: format(addDays(weekStart, 6), 'yyyy-MM-dd') }
      });
      return res.data.map((e: any) => {
        try {
          const n = JSON.parse(e.notes || '{}');
          return { ...e, description: n.description || e.description || '', notes: n.notes || '', billable: n.billable !== false, custom_project: n.custom_project || e.custom_project || null, custom_task: n.custom_task || e.custom_task || null, is_overtime: n.is_overtime || false };
        } catch { return e; }
      });
    },
  });

  const { data: projectGroups = [] } = useQuery<ProjectTaskGroup[]>({
    queryKey: ['my_projects'],
    queryFn: async () => { try { return (await api.get('/time-entries/my-projects')).data; } catch { return []; } },
  });

  // All submissions for current user
  const { data: allSubmissions = [] } = useQuery<Submission[]>({
    queryKey: ['my_submissions'],
    queryFn: async () => {
      try { return (await api.get('/submissions/me')).data; } catch { return []; }
    },
  });

  // Find submission for current week
  const currentWeekSub = allSubmissions.find(s => s.week_start_date === format(weekStart, 'yyyy-MM-dd'));
  const isLocked = currentWeekSub && (currentWeekSub.status === 'submitted' || currentWeekSub.status === 'approved');
  const isRejected = currentWeekSub?.status === 'rejected';

  // ── Mutations ─────────────────────────────────────────────────────────────

  const createMutation = useMutation({
    mutationFn: async (body: any) => api.post('/time-entries', body),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['time_entries'] }); showToast('success', '✅ Entry saved!'); },
    onError: (e: any) => showToast('error', e?.response?.data?.detail || 'Failed to save entry'),
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, body }: { id: string; body: any }) => api.put(`/time-entries/${id}`, body),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['time_entries'] }); showToast('success', '✅ Updated!'); },
    onError: (e: any) => showToast('error', e?.response?.data?.detail || 'Failed to update'),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => api.delete(`/time-entries/${id}`),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['time_entries'] }); showToast('success', 'Row deleted.'); },
    onError: (e: any) => showToast('error', e?.response?.data?.detail || 'Cannot delete'),
  });

  const submitMutation = useMutation({
    mutationFn: async () => api.post('/submissions/', {
      week_start_date: submitTargetWeek || format(weekStart, 'yyyy-MM-dd'),
      // Pass the saved employee signature so the backend can embed it in the generated PDF
      employee_signature: profile?.signature_text || null,
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['my_submissions'] });
      queryClient.invalidateQueries({ queryKey: ['time_entries'] });
      showToast('success', '✅ Submitted for manager approval!');
    },
    onError: (e: any) => showToast('error', e?.response?.data?.detail || 'Submit error'),
  });

  // ── Timer stop → accumulate hours ─────────────────────────────────────────

  useEffect(() => {
    if (!lastEntry) return;
    const { date, hours } = lastEntry;
    const trackedHours = Math.max(0.01, Math.round(hours * 100) / 100);
    const existing = entries.find(e => e.date === date);
    if (existing && !isLocked) {
      const newHours = Math.round((existing.hours + trackedHours) * 100) / 100;
      updateMutation.mutate({ id: existing.id, body: { hours: newHours, date, description: existing.description || undefined } });
      setTimerBanner(`⏱ Timer added ${trackedHours}h → ${format(new Date(date + 'T00:00:00'), 'EEE dd MMM')} (total: ${newHours}h)`);
    } else if (!isLocked) {
      createMutation.mutate({ date, hours: trackedHours, description: 'Timer entry — add project details', billable: true, is_overtime: false, custom_project: 'Untracked', custom_task: 'Timer' });
      setTimerBanner(`⏱ Timer logged ${trackedHours}h for ${format(new Date(date + 'T00:00:00'), 'EEE dd MMM')}`);
    }
    clearLastEntry();
    setTimeout(() => setTimerBanner(null), 7000);
  }, [lastEntry]);

  // ── Computed totals ───────────────────────────────────────────────────────

  const dailyTotals = weekDays.map(d => {
    const ds = format(d, 'yyyy-MM-dd');
    return entries.filter(e => e.date === ds).reduce((s, e) => s + e.hours, 0);
  });
  const weekTotal = dailyTotals.reduce((a, b) => a + b, 0);
  const tpd = settings?.target_hours_per_day || 8;
  const targetHours = tpd * workingDays.length;
  const pct = Math.min(100, (weekTotal / targetHours) * 100);

  // ── Cell commit ───────────────────────────────────────────────────────────

  const commitCellEdit = useCallback((entry: TimeEntry) => {
    if (!cellEdit || isLocked) return;
    const { field, value } = cellEdit;
    setCellEdit(null);

    if (field === 'hours') {
      const hrs = parseFloat(value);
      if (isNaN(hrs) || hrs < 0) return;
      if (hrs === 0) {
        setDeleteEntryId(entry.id);
        return;
      }
      if (hrs > 0) updateMutation.mutate({ id: entry.id, body: { hours: hrs, date: entry.date } });
    } else if (field === 'project') {
      const sp = projectGroups.find((p: ProjectTaskGroup) => p.project_name === value);
      updateMutation.mutate({ id: entry.id, body: { project_id: sp ? sp.project_id : null, custom_project: sp ? null : value } });
    } else if (field === 'task') {
      const allTasks = projectGroups.flatMap((p: ProjectTaskGroup) => p.tasks);
      const mt = allTasks.find((t: any) => t.name === value);
      updateMutation.mutate({ id: entry.id, body: { task_id: mt ? mt.id : null, custom_task: mt ? null : value } });
    } else if (field === 'description') {
      updateMutation.mutate({ id: entry.id, body: { description: value, date: entry.date } });
    } else if (field === 'notes') {
      updateMutation.mutate({ id: entry.id, body: { notes: value, date: entry.date } });
    } else if (field === 'billable') {
      updateMutation.mutate({ id: entry.id, body: { billable: value === 'Yes', date: entry.date } });
    }
  }, [cellEdit, projectGroups, isLocked]);

  // ── Add new row ───────────────────────────────────────────────────────────

  const handleAddRow = () => {
    if (!newRow.projectInput) return showToast('error', 'Enter a project name.');
    if (!addRowDate) return showToast('error', 'Pick a date.');
    const hrs = parseFloat(addRowHours);
    if (isNaN(hrs) || hrs < 0) return showToast('error', 'Enter valid hours (0 or more).');

    const sp = projectGroups.find((p: ProjectTaskGroup) => p.project_name === newRow.projectInput);
    let matchedTaskId: string | null = null;
    if (sp && newRow.taskInput) {
      const et = sp.tasks.find((t: any) => t.name === newRow.taskInput);
      if (et) matchedTaskId = et.id;
    }
    createMutation.mutate({
      date: addRowDate, hours: hrs || 0,
      project_id: sp ? sp.project_id : null,
      task_id: matchedTaskId,
      description: newRow.description || null,
      notes: newRow.notes || null,
      billable: newRow.billable,
      is_overtime: false,
      custom_project: sp ? null : newRow.projectInput,
      custom_task: matchedTaskId ? null : (newRow.taskInput || null),
    });
    setShowAddRow(false);
    setNewRow(EMPTY_ROW); setAddRowDate(''); setAddRowHours('');
  };

  const availableTasks = useMemo(() => {
    if (!newRow.projectInput) return [];
    const proj = projectGroups.find((p: ProjectTaskGroup) => p.project_name === newRow.projectInput);
    return proj ? proj.tasks : [];
  }, [newRow.projectInput, projectGroups]);

  // ── Export CSV ────────────────────────────────────────────────────────────

  const handleExportCSV = () => {
    const visibleCols = tpl.cols.filter(c => c.visible);
    const header = ['Date', ...visibleCols.map(c => c.label)];
    const rows = weekDays.map(d => {
      const ds = format(d, 'yyyy-MM-dd');
      const dayEntries = entries.filter(e => e.date === ds);
      if (dayEntries.length === 0) {
        return [[format(d, 'EEE dd MMM yyyy'), ...visibleCols.map(c => c.key === 'hours' ? 0 : '')]];
      }
      return dayEntries.map(e => {
        const row: any[] = [format(d, 'EEE dd MMM yyyy')];
        visibleCols.forEach(c => {
          if (c.key === 'project') row.push(e.custom_project || e.project_name || '');
          else if (c.key === 'task') row.push(e.custom_task || e.task_name || '');
          else if (c.key === 'hours') row.push(e.hours);
          else if (c.key === 'description') row.push(e.description || '');
          else if (c.key === 'notes') row.push(e.notes || '');
          else if (c.key === 'billable') row.push(e.billable ? 'Yes' : 'No');
          else row.push('');
        });
        return row;
      });
    }).flat();
    const totalRow = ['TOTAL', ...visibleCols.map(c => c.key === 'hours' ? weekTotal : '')];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([header, ...rows, totalRow]), 'Timesheet');
    XLSX.writeFile(wb, `Timesheet_${profile?.full_name?.replace(/\s+/g, '_')}_${format(weekStart, 'yyyy-MM-dd')}.csv`, { bookType: 'csv' });
  };

  // ── Export PDF ────────────────────────────────────────────────────────────

  const handleExportPDF = () => {
    const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000';

    // ── 1: Approved → download co-signed PDF (both signatures) ──
    if (currentWeekSub?.status === 'approved' && currentWeekSub.export_url) {
      const a = document.createElement('a');
      a.href = `${API_BASE}${currentWeekSub.export_url}`;
      a.download = `Timesheet_${profile?.full_name?.replace(/\s+/g, '_')}_${format(weekStart, 'yyyy-MM-dd')}_Approved.pdf`;
      a.target = '_blank';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return;
    }

    // ── 2: Submitted → download the branded PDF generated at submission time ──
    if (currentWeekSub?.status === 'submitted' && currentWeekSub.submitted_pdf_url) {
      const a = document.createElement('a');
      a.href = `${API_BASE}${currentWeekSub.submitted_pdf_url}`;
      a.download = `Timesheet_${profile?.full_name?.replace(/\s+/g, '_')}_${format(weekStart, 'yyyy-MM-dd')}_Submitted.pdf`;
      a.target = '_blank';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return;
    }

    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const W = doc.internal.pageSize.getWidth();
    const m = 14;
    const visibleCols = tpl.cols.filter(c => c.visible);

    // Parse accent color from saved template settings
    let accentHex = '#4f46e5';
    if (settings?.timesheet_columns_json) {
      try { const p = JSON.parse(settings.timesheet_columns_json); if (p.accentColor) accentHex = p.accentColor; } catch { /* */ }
    }
    const hexRgb = (h: string) => [parseInt(h.slice(1,3),16), parseInt(h.slice(3,5),16), parseInt(h.slice(5,7),16)] as [number,number,number];
    const [ar, ag, ab] = hexRgb(accentHex);

    // Determine date to show
    let docDate = format(new Date(), 'dd MMM yyyy');
    if (currentWeekSub?.submitted_at) {
      docDate = format(parseISO(currentWeekSub.submitted_at), 'dd MMM yyyy');
    }

    // ── HEADER BAND ──
    doc.setFillColor(ar, ag, ab); doc.rect(0, 0, W, 26, 'F');
    doc.setTextColor(255, 255, 255); doc.setFontSize(15); doc.setFont('helvetica', 'bold');
    doc.text(settings?.org_name || 'Organisation', m, 12);
    doc.setFontSize(9); doc.setFont('helvetica', 'normal');
    if (settings?.org_email) doc.text(settings.org_email, m, 18);
    if (settings?.org_address_line1) doc.text(settings.org_address_line1.substring(0, 50), m, 23);
    doc.setFontSize(20); doc.setFont('helvetica', 'bold');
    doc.text('WEEKLY TIMESHEET', W - m, 16, { align: 'right' });
    doc.setFontSize(8); doc.setFont('helvetica', 'normal');
    doc.text(`${format(weekStart, 'dd MMM')} – ${format(weekDays[6], 'dd MMM yyyy')}`, W - m, 22, { align: 'right' });

    // ── EMPLOYEE INFO + STATS ROW ──
    let y = 34;
    const infoH = 20;
    // Employee block
    doc.setFillColor(248, 249, 255); doc.roundedRect(m, y, 120, infoH, 2, 2, 'F');
    doc.setDrawColor(ar, ag, ab); doc.setLineWidth(0.5); doc.line(m, y, m, y + infoH);
    doc.setFontSize(6); doc.setFont('helvetica', 'bold'); doc.setTextColor(ar, ag, ab);
    doc.text('EMPLOYEE', m + 3, y + 5);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(20, 20, 20);
    doc.text(profile?.full_name || '', m + 3, y + 12);
    doc.setFontSize(7.5); doc.setFont('helvetica', 'normal'); doc.setTextColor(90, 90, 120);
    doc.text(`${(profile as any)?.job_title || '—'}  ·  ${(profile as any)?.department || 'N/A'}`, m + 3, y + 18);
    // Status block
    const statusLabel = currentWeekSub ? STATUS_LABELS[currentWeekSub.status] || currentWeekSub.status : 'Draft';
    doc.setFillColor(248, 249, 255); doc.roundedRect(m + 126, y, 60, infoH, 2, 2, 'F');
    doc.setFontSize(6); doc.setFont('helvetica', 'bold'); doc.setTextColor(ar, ag, ab);
    doc.text('STATUS', m + 129, y + 5);
    doc.setFontSize(10); doc.setFont('helvetica', 'bold'); doc.setTextColor(20, 20, 20);
    doc.text(statusLabel, m + 129, y + 13);
    doc.setFontSize(7); doc.setFont('helvetica', 'normal'); doc.setTextColor(100, 100, 120);
    doc.text(docDate, m + 129, y + 19);
    // Total hours block
    doc.setFillColor(ar, ag, ab); doc.roundedRect(W - m - 64, y, 64, infoH, 2, 2, 'F');
    doc.setFontSize(6); doc.setFont('helvetica', 'bold'); doc.setTextColor(255, 255, 255);
    doc.text('WEEK TOTAL', W - m - 61, y + 5);
    doc.setFontSize(18); doc.setFont('helvetica', 'bold');
    doc.text(`${weekTotal.toFixed(1)}h`, W - m - 61, y + 17);
    doc.setTextColor(50, 50, 50);
    y += infoH + 5;

    if (tpl.headerNote) {
      doc.setFontSize(8); doc.setFont('helvetica', 'italic'); doc.setTextColor(160, 100, 20);
      doc.text(tpl.headerNote, m, y); y += 6; doc.setTextColor(50, 50, 50);
    }

    // Build data rows — ALL 7 days, 0 hours if no entry
    const head = [['Date', ...visibleCols.map(c => c.label)]];
    const body: any[][] = [];
    weekDays.forEach(d => {
      const ds = format(d, 'yyyy-MM-dd');
      const dayEntries = entries.filter(e => e.date === ds);
      if (dayEntries.length === 0) {
        const row: any[] = [format(d, 'EEE d MMM')];
        visibleCols.forEach(c => { row.push(c.key === 'hours' ? '0h' : ''); });
        body.push(row);
      } else {
        dayEntries.forEach(e => {
          const row: any[] = [format(d, 'EEE d MMM')];
          visibleCols.forEach(c => {
            if (c.key === 'project') row.push(e.custom_project || e.project_name || '—');
            else if (c.key === 'task') row.push(e.custom_task || e.task_name || '—');
            else if (c.key === 'hours') row.push(`${e.hours}h`);
            else if (c.key === 'description') row.push(e.description || '');
            else if (c.key === 'notes') row.push(e.notes || '');
            else if (c.key === 'billable') row.push(e.billable ? 'Yes' : 'No');
            else row.push('');
          });
          body.push(row);
        });
      }
    });

    const foot = [['TOTAL', ...visibleCols.map(c => c.key === 'hours' ? `${weekTotal.toFixed(1)}h` : '')]];

    autoTable(doc, {
      head, body, foot, startY: y, margin: { left: m, right: m },
      styles: { fontSize: 8, cellPadding: 2.5, halign: 'left' },
      columnStyles: { 0: { fontStyle: 'bold', cellWidth: 25 } },
      headStyles: { fillColor: [ar, ag, ab], textColor: 255, fontStyle: 'bold', fontSize: 8 },
      footStyles: { fillColor: [ar, ag, ab, 40] as any, textColor: [ar, ag, ab], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 248, 252] },
      didParseCell: (data: any) => {
        const rowIdx = data.row.index;
        if (data.section === 'body' && rowIdx < weekDays.length) {
          const d = weekDays[rowIdx];
          if (d && isWeekend(d)) {
            data.cell.styles.fillColor = [245, 245, 250];
            data.cell.styles.textColor = [180, 180, 200];
          }
        }
      },
    });

    let fy = (doc as any).lastAutoTable.finalY + 8;
    if (tpl.footerNote) {
      doc.setFontSize(8); doc.setFont('helvetica', 'italic'); doc.setTextColor(100, 100, 100);
      doc.text(tpl.footerNote, m, fy); fy += 10;
    }

    // Signature section
    const sigW = (W - m * 2) / 2 - 10;
    const sigY = fy + 2;

    // Employee signature box
    doc.setFillColor(248, 249, 255); doc.roundedRect(m, sigY, sigW, 28, 2, 2, 'F');
    doc.setDrawColor(ar, ag, ab); doc.setLineWidth(0.5); doc.line(m, sigY, m, sigY + 28);
    doc.setFontSize(7); doc.setFont('helvetica', 'bold'); doc.setTextColor(ar, ag, ab);
    doc.text(tpl.signatoryLabel.toUpperCase(), m + 4, sigY + 6);
    if (profile?.signature_text) {
      doc.setFont('courier', 'italic'); doc.setFontSize(12); doc.setTextColor(30, 30, 80);
      doc.text(profile.signature_text, m + 4, sigY + 18);
    }
    doc.setDrawColor(ar, ag, ab); doc.setLineWidth(0.4); doc.line(m + 4, sigY + 22, m + sigW - 4, sigY + 22);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(130, 130, 150);
    doc.text(profile?.full_name || '', m + 4, sigY + 26);
    doc.text(docDate, m + sigW - 4, sigY + 26, { align: 'right' });

    // Manager/Approver signature box
    const sigX2 = m + sigW + 14;
    doc.setFillColor(250, 250, 252); doc.roundedRect(sigX2, sigY, sigW, 28, 2, 2, 'F');
    doc.setDrawColor(190, 190, 210); doc.setLineWidth(0.5); doc.line(sigX2, sigY, sigX2, sigY + 28);
    doc.setFontSize(7); doc.setFont('helvetica', 'bold'); doc.setTextColor(150, 150, 180);
    doc.text(tpl.approverLabel.toUpperCase(), sigX2 + 4, sigY + 6);
    doc.setDrawColor(190, 190, 210); doc.setLineWidth(0.4); doc.line(sigX2 + 4, sigY + 22, sigX2 + sigW - 4, sigY + 22);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(160, 160, 180);
    doc.text('Authorised Signatory', sigX2 + 4, sigY + 26);
    doc.setTextColor(150, 150, 170);
    doc.text('Pending Approval', sigX2 + sigW - 4, sigY + 26, { align: 'right' });

    // Footer bar on all pages
    const tp = (doc as any).internal.pages.length - 1;
    for (let i = 1; i <= tp; i++) {
      doc.setPage(i);
      const ph = doc.internal.pageSize.getHeight();
      doc.setFillColor(ar, ag, ab); doc.rect(0, ph - 10, W, 10, 'F');
      doc.setTextColor(255); doc.setFontSize(7);
      doc.text(`${settings?.org_name || ''} — Confidential`, m, ph - 4);
      doc.text(`Page ${i} / ${tp}`, W - m, ph - 4, { align: 'right' });
    }
    doc.save(`Timesheet_${profile?.full_name?.replace(/\s+/g, '_')}_${format(weekStart, 'yyyy-MM-dd')}.pdf`);
  };

  // ────────────────────────────────────────────────────────────────────────────
  // RENDER
  // ────────────────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col gap-4 min-h-full">

      {/* Toast */}
      {toast && (
        <div className={`fixed bottom-6 right-6 z-[100] flex items-center gap-3 px-5 py-3.5 rounded-2xl shadow-2xl text-white text-sm font-medium animate-in slide-in-from-bottom-4 ${toast.type === 'success' ? 'bg-emerald-600' : 'bg-red-600'}`}>
          {toast.type === 'success' ? <CheckCircle2 className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
          {toast.msg}
        </div>
      )}

      {/* Timer banner */}
      {timerBanner && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 animate-in slide-in-from-top-2">
          <Timer className="h-4 w-4 text-emerald-600 shrink-0" />
          <p className="text-sm text-emerald-700 dark:text-emerald-300 font-medium">{timerBanner}</p>
          <button onClick={() => setTimerBanner(null)} className="ml-auto text-emerald-600"><X className="h-3.5 w-3.5" /></button>
        </div>
      )}

      {/* ── Page Header ── */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Timesheet</h1>
          <p className="text-muted-foreground text-sm mt-0.5">
            {format(weekStart, 'MMM d')} – {format(weekDays[6], 'MMM d, yyyy')} · Week {format(weekStart, 'w')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Week nav */}
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 overflow-hidden">
            <button className="h-8 w-8 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-zinc-800" onClick={() => setCurrentDate(addDays(currentDate, -7))}>
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button className="px-3 text-xs font-medium h-8 border-x border-slate-100 dark:border-zinc-700 hover:bg-slate-50" onClick={() => setCurrentDate(new Date())}>Today</button>
            <button className="h-8 w-8 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-zinc-800" onClick={() => setCurrentDate(addDays(currentDate, 7))}>
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <button onClick={handleExportCSV} className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-medium hover:bg-emerald-100">
            <FileSpreadsheet className="h-3.5 w-3.5" /> CSV
          </button>
          <button onClick={handleExportPDF} className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-red-200 bg-red-50 text-red-700 text-xs font-medium hover:bg-red-100">
            <FileText className="h-3.5 w-3.5" /> PDF
          </button>
          {!isLocked && (
            <button onClick={() => { setAddRowDate(format(new Date(), 'yyyy-MM-dd')); setShowAddRow(true); }} className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 shadow-sm">
              <Plus className="h-3.5 w-3.5" /> Log Time
            </button>
          )}
        </div>
      </div>

      {/* ── Tabs ── */}
      <div className="inline-flex rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 overflow-hidden self-start">
        {(['timesheet', 'submissions'] as PageTab[]).map(t => (
          <button key={t} onClick={() => setPageTab(t)}
            className={`px-5 py-2 text-sm font-medium flex items-center gap-1.5 transition-all ${pageTab === t ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800'}`}>
            {t === 'timesheet' ? <><Clock className="h-3.5 w-3.5" /> Timesheet</> : <><History className="h-3.5 w-3.5" /> My Submissions {allSubmissions.length > 0 && <span className="bg-indigo-200 text-indigo-800 text-[10px] font-bold px-1.5 py-0.5 rounded-full">{allSubmissions.length}</span>}</>}
          </button>
        ))}
      </div>

      {pageTab === 'submissions' && (
        <SubmissionsHistoryPanel submissions={allSubmissions} onResubmit={(weekDate) => {
          setSubmitTargetWeek(weekDate);
          setShowSubmitModal(true);
        }} />
      )}

      {pageTab === 'timesheet' && (
        <>
          {/* ── Lock Banner ── */}
          {isLocked && (
            <div className={`flex items-center gap-3 px-5 py-3.5 rounded-xl border ${currentWeekSub?.status === 'approved' ? 'bg-emerald-50 border-emerald-200 dark:bg-emerald-950/30 dark:border-emerald-800' : 'bg-amber-50 border-amber-200 dark:bg-amber-950/30 dark:border-amber-800'}`}>
              <Lock className={`h-5 w-5 shrink-0 ${currentWeekSub?.status === 'approved' ? 'text-emerald-600' : 'text-amber-600'}`} />
              <div>
                <p className={`text-sm font-bold ${currentWeekSub?.status === 'approved' ? 'text-emerald-800 dark:text-emerald-300' : 'text-amber-800 dark:text-amber-300'}`}>
                  {currentWeekSub?.status === 'approved' ? '✅ Timesheet Approved' : '⏳ Submitted — Awaiting Approval'}
                </p>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  This week is locked. Submitted on {currentWeekSub?.submitted_at ? format(parseISO(currentWeekSub.submitted_at), 'dd MMM yyyy') : '—'}. You cannot edit entries or resubmit.
                </p>
              </div>
            </div>
          )}

          {/* ── Rejected Banner ── */}
          {isRejected && (
            <div className="flex items-center gap-3 px-5 py-3.5 rounded-xl bg-red-50 border border-red-200 dark:bg-red-950/30 dark:border-red-800">
              <AlertCircle className="h-5 w-5 text-red-600 shrink-0" />
              <div className="flex-1">
                <p className="text-sm font-bold text-red-800 dark:text-red-300">❌ Timesheet Rejected</p>
                {currentWeekSub?.rejection_reason && <p className="text-xs text-red-600 dark:text-red-400 mt-0.5">Reason: {currentWeekSub.rejection_reason}</p>}
                <p className="text-xs text-slate-500 mt-0.5">Please update your entries and resubmit.</p>
              </div>
            </div>
          )}

          {/* ── Header note ── */}
          {tpl.headerNote && (
            <div className="flex items-start gap-3 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200">
              <AlertCircle className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
              <p className="text-sm text-amber-800">{tpl.headerNote}</p>
            </div>
          )}

          {/* ── Week Progress ── */}
          <WeekProgress total={weekTotal} target={targetHours} pct={pct} dailyTotals={dailyTotals} weekDays={weekDays} tpd={tpd} />

          {/* ── Main Grid ── */}
          <TimesheetGrid
            weekDays={weekDays}
            entries={entries}
            dailyTotals={dailyTotals}
            weekTotal={weekTotal}
            isLoading={isLoading}
            tpl={tpl}
            cellEdit={cellEdit}
            setCellEdit={isLocked ? () => {} : setCellEdit}
            commitCellEdit={commitCellEdit}
            onDelete={(id: string) => {
              if (isLocked) return;
              setDeleteEntryId(id);
            }}
            onAddRow={(dateStr: string) => {
              if (isLocked) return;
              setAddRowDate(dateStr);
              setShowAddRow(true);
            }}
            projectGroups={projectGroups}
            isLocked={!!isLocked}
          />

          {/* ── Footer CTA ── */}
          <div className="flex items-center justify-between bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200 dark:border-zinc-800 px-5 py-4">
            {tpl.footerNote
              ? <p className="text-xs italic text-slate-500 flex-1 mr-4">{tpl.footerNote}</p>
              : <div className="text-sm text-slate-400">Week total: <span className="font-bold text-indigo-600 text-lg">{weekTotal.toFixed(1)}h</span> <span className="text-xs text-slate-300">/ {targetHours}h target</span></div>
            }
            {isLocked ? (
              <div className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-100 dark:bg-zinc-800 text-slate-500 dark:text-zinc-400 text-sm font-medium">
                <Lock className="h-4 w-4" />
                {currentWeekSub?.status === 'approved' ? 'Approved' : 'Submitted'}
              </div>
            ) : (
              <button
                onClick={() => {
                  if (entries.length === 0) return showToast('error', 'Cannot submit an empty timesheet.');
                  setSubmitTargetWeek(null);
                  setShowSubmitModal(true);
                }}
                disabled={submitMutation.isPending}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-60"
              >
                {submitMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                Submit for Approval
              </button>
            )}
          </div>
        </>
      )}

      {/* ── Add Row Modal ── */}
      {showAddRow && (
        <AddRowModal
          newRow={newRow}
          setNewRow={setNewRow}
          addRowDate={addRowDate}
          setAddRowDate={setAddRowDate}
          addRowHours={addRowHours}
          setAddRowHours={setAddRowHours}
          projectGroups={projectGroups}
          availableTasks={availableTasks}
          weekDays={weekDays}
          onSave={handleAddRow}
          onClose={() => { setShowAddRow(false); setNewRow(EMPTY_ROW); setAddRowDate(''); setAddRowHours(''); }}
          isPending={createMutation.isPending}
        />
      )}

      {/* ── Submit Confirm Modal ── */}
      {showSubmitModal && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-indigo-950/40 dark:bg-black/60 backdrop-blur-md animate-in fade-in duration-300" onClick={() => !submitMutation.isPending && setShowSubmitModal(false)} />
          <div className="relative bg-white dark:bg-zinc-900 rounded-3xl shadow-2xl w-full max-w-sm overflow-hidden animate-in slide-in-from-bottom-8 zoom-in-95 duration-500 p-8 flex flex-col items-center text-center">
            <div className="w-20 h-20 bg-indigo-50 dark:bg-indigo-500/10 rounded-full flex items-center justify-center mb-6 relative">
              <div className="absolute inset-0 bg-indigo-400/20 rounded-full animate-ping" />
              <Send className="h-8 w-8 text-indigo-600 dark:text-indigo-400 relative z-10" />
            </div>
            <h2 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight mb-2">Ready to Submit?</h2>
            <p className="text-slate-500 dark:text-zinc-400 text-sm mb-8 font-medium">
              You are about to submit this week's timesheet for manager approval. You won't be able to edit these entries after submission.
            </p>
            <div className="flex gap-3 w-full">
              <button 
                onClick={() => setShowSubmitModal(false)}
                disabled={submitMutation.isPending}
                className="flex-1 px-4 py-3 rounded-2xl border-2 border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 font-bold hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors"
              >
                Cancel
              </button>
              <button
                disabled={submitMutation.isPending}
                onClick={() => {
                  submitMutation.mutate();
                  setShowSubmitModal(false);
                }}
                className="flex-1 px-4 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-lg shadow-indigo-600/30 transition-all active:scale-95 flex items-center justify-center gap-2"
              >
                {submitMutation.isPending ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Delete Confirm Modal ── */}
      {deleteEntryId && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-red-950/40 dark:bg-black/60 backdrop-blur-md animate-in fade-in duration-300" onClick={() => !deleteMutation.isPending && setDeleteEntryId(null)} />
          <div className="relative bg-white dark:bg-zinc-900 rounded-3xl shadow-2xl w-full max-w-sm overflow-hidden animate-in slide-in-from-bottom-8 zoom-in-95 duration-500 p-8 flex flex-col items-center text-center border border-red-100 dark:border-red-900/50">
            <div className="w-16 h-16 bg-red-50 dark:bg-red-500/10 rounded-full flex items-center justify-center mb-5 relative">
              <div className="absolute inset-0 bg-red-400/20 rounded-full animate-ping" />
              <Trash2 className="h-8 w-8 text-red-600 dark:text-red-400 relative z-10" />
            </div>
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white tracking-tight mb-2">Delete Entry?</h2>
            <p className="text-slate-500 dark:text-zinc-400 text-sm mb-6 font-medium">
              Are you sure you want to delete this time entry? This action cannot be undone.
            </p>
            <div className="flex gap-3 w-full">
              <button 
                onClick={() => setDeleteEntryId(null)}
                disabled={deleteMutation.isPending}
                className="flex-1 px-4 py-3 rounded-2xl border-2 border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 font-bold hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors"
              >
                Cancel
              </button>
              <button
                disabled={deleteMutation.isPending}
                onClick={() => {
                  deleteMutation.mutate(deleteEntryId);
                  setDeleteEntryId(null);
                }}
                className="flex-1 px-4 py-3 rounded-2xl bg-red-600 hover:bg-red-700 text-white font-bold shadow-lg shadow-red-600/30 transition-all active:scale-95 flex items-center justify-center gap-2"
              >
                {deleteMutation.isPending ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Week Progress ─────────────────────────────────────────────────────────────

function WeekProgress({ total, target, pct, dailyTotals, weekDays, tpd }: any) {
  const color = pct < 50 ? 'bg-red-400' : pct < 80 ? 'bg-amber-400' : pct < 100 ? 'bg-indigo-500' : 'bg-emerald-500';
  return (
    <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200 dark:border-zinc-800 px-5 py-3">
      <div className="flex items-center gap-4 mb-2">
        <div className="flex items-baseline gap-1.5">
          <span className="text-3xl font-black text-indigo-600">{total.toFixed(1)}</span>
          <span className="text-sm text-slate-400 font-medium">/ {target}h target</span>
        </div>
        <div className="flex-1 h-2 bg-slate-100 dark:bg-zinc-800 rounded-full overflow-hidden">
          <div className={`h-full rounded-full transition-all duration-700 ${color}`} style={{ width: `${pct}%` }} />
        </div>
        <span className={`text-xs font-bold px-2 py-1 rounded-full ${pct >= 100 ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{pct.toFixed(0)}%</span>
        {pct >= 100 && <CheckCircle2 className="h-5 w-5 text-emerald-500" />}
      </div>
      <div className="flex gap-1.5 mt-1">
        {weekDays.map((day: Date, i: number) => {
          const dp = Math.min(100, (dailyTotals[i] / tpd) * 100);
          const dc = dp === 0 ? 'bg-slate-100 dark:bg-zinc-800' : dp < 80 ? 'bg-amber-400' : 'bg-emerald-400';
          const weekend = isWeekend(day);
          return (
            <div key={i} className="flex-1">
              <div className={`h-6 rounded relative overflow-hidden ${weekend ? 'bg-slate-50 dark:bg-zinc-900' : 'bg-slate-100 dark:bg-zinc-800'}`}>
                {!weekend && <div className={`absolute bottom-0 left-0 right-0 ${dc} transition-all`} style={{ height: `${dp}%` }} />}
                {weekend && <div className="absolute inset-0 flex items-center justify-center">
                  <span className="text-[9px] text-slate-300 font-medium">wkd</span>
                </div>}
              </div>
              <div className={`text-center text-[10px] mt-0.5 font-medium ${isToday(day) ? 'text-indigo-600 font-bold' : weekend ? 'text-slate-300' : 'text-slate-400'}`}>
                {format(day, 'EEE')}
              </div>
              {dailyTotals[i] > 0 && <div className="text-center text-[10px] text-slate-400">{dailyTotals[i]}h</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Timesheet Grid ─────────────────────────────────────────────────────────

function TimesheetGrid({ weekDays, entries, tpl, cellEdit, setCellEdit, commitCellEdit, onDelete, onAddRow, dailyTotals, weekTotal, isLoading, projectGroups, isLocked }: any) {
  const allTasks = projectGroups.flatMap((p: ProjectTaskGroup) => p.tasks.map((t: any) => ({ ...t, project_name: p.project_name })));

  function editableCell(entry: TimeEntry, field: string, display: string) {
    const isEditing = cellEdit?.entryId === entry.id && cellEdit?.field === field;
    const isHours = field === 'hours';
    const isBillable = field === 'billable';

    if (isLocked) {
      return (
        <td key={field} className={`px-3 py-2.5 text-xs align-middle ${isHours ? 'text-center font-mono font-bold text-indigo-700' : 'text-slate-700 dark:text-slate-300'}`}>
          {isHours ? `${entry.hours}h` : display}
        </td>
      );
    }

    if (isEditing) {
      if (isBillable) {
        return (
          <td className="px-2 py-1.5 align-middle">
            <select autoFocus value={cellEdit.value} onChange={e => setCellEdit({ ...cellEdit, value: e.target.value })} onBlur={() => commitCellEdit(entry)} className="w-full text-xs px-2 py-1 rounded-lg border-2 border-indigo-400 bg-indigo-50 focus:outline-none">
              <option>Yes</option><option>No</option>
            </select>
          </td>
        );
      }
      if (field === 'project') {
        return (
          <td className="px-2 py-1.5 align-middle" style={{ minWidth: 140 }}>
            <input list={`proj-list-${entry.id}`} autoFocus type="text" value={cellEdit.value}
              onChange={e => setCellEdit({ ...cellEdit, value: e.target.value })}
              onBlur={() => commitCellEdit(entry)}
              onKeyDown={e => { if (e.key === 'Enter') commitCellEdit(entry); if (e.key === 'Escape') setCellEdit(null); }}
              className="w-full text-xs px-2 py-1 rounded-lg border-2 border-indigo-400 bg-indigo-50 focus:outline-none" />
            <datalist id={`proj-list-${entry.id}`}>
              {projectGroups.map((pg: ProjectTaskGroup) => <option key={pg.project_id} value={pg.project_name} />)}
            </datalist>
          </td>
        );
      }
      if (field === 'task') {
        return (
          <td className="px-2 py-1.5 align-middle" style={{ minWidth: 140 }}>
            <input list={`task-list-${entry.id}`} autoFocus type="text" value={cellEdit.value}
              onChange={e => setCellEdit({ ...cellEdit, value: e.target.value })}
              onBlur={() => commitCellEdit(entry)}
              onKeyDown={e => { if (e.key === 'Enter') commitCellEdit(entry); if (e.key === 'Escape') setCellEdit(null); }}
              className="w-full text-xs px-2 py-1 rounded-lg border-2 border-indigo-400 bg-indigo-50 focus:outline-none" />
            <datalist id={`task-list-${entry.id}`}>
              {allTasks.map((t: any) => <option key={t.id} value={t.name} />)}
            </datalist>
          </td>
        );
      }
      return (
        <td className="px-2 py-1.5 align-middle" style={{ minWidth: isHours ? 72 : 160 }}>
          <input autoFocus type={isHours ? 'number' : 'text'}
            min={isHours ? '0' : undefined} max={isHours ? '24' : undefined} step={isHours ? '0.25' : undefined}
            value={cellEdit.value}
            onChange={e => setCellEdit({ ...cellEdit, value: e.target.value })}
            onBlur={() => commitCellEdit(entry)}
            onKeyDown={e => { if (e.key === 'Enter') commitCellEdit(entry); if (e.key === 'Escape') setCellEdit(null); }}
            className={`w-full text-xs font-${isHours ? 'mono' : 'normal'} px-2 py-1 rounded-lg border-2 border-indigo-400 bg-indigo-50 focus:outline-none`} />
        </td>
      );
    }

    return (
      <td key={field}
        onClick={() => setCellEdit({ entryId: entry.id, field, value: isBillable ? (entry.billable ? 'Yes' : 'No') : (isHours ? String(entry.hours) : display) })}
        className={`px-3 py-2.5 text-xs align-middle cursor-pointer group/cell relative ${isHours ? 'text-center font-mono font-bold text-indigo-700' : 'text-slate-700 dark:text-slate-300'} hover:bg-indigo-50/60 dark:hover:bg-indigo-900/10 transition-colors`}
        title="Click to edit"
      >
        <span>{isHours ? `${entry.hours}h` : display}</span>
        <Pencil className="absolute right-1.5 top-1/2 -translate-y-1/2 h-2.5 w-2.5 text-indigo-400 opacity-0 group-hover/cell:opacity-100 transition-opacity" />
      </td>
    );
  }

  return (
    <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200 dark:border-zinc-800 overflow-hidden flex-1">
      {isLoading ? (
        <div className="flex items-center justify-center py-16"><Loader2 className="h-8 w-8 text-indigo-500 animate-spin" /></div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse min-w-[600px]">
            <thead>
              <tr className="bg-gradient-to-r from-indigo-600 to-violet-600 text-white">
                <th className="px-4 py-3 text-left text-xs font-bold w-[120px] border-r border-indigo-500/30">Date</th>
                {tpl.cols.filter((c: ColConfig) => c.visible).map((c: ColConfig) => (
                  <th key={c.key} className={`px-3 py-3 text-left text-xs font-bold border-r border-indigo-500/20 ${c.key === 'hours' ? 'text-center w-[90px]' : ''}`}>{c.label}</th>
                ))}
                {!isLocked && <th className="w-10 px-2" />}
              </tr>
            </thead>
            <tbody>
              {weekDays.map((d: Date) => {
                const ds = format(d, 'yyyy-MM-dd');
                const idx = weekDays.indexOf(d);
                const dayEntries = entries.filter((e: TimeEntry) => e.date === ds);
                const dayTotal = dailyTotals[idx] || 0;
                const weekend = isWeekend(d);
                const todayCls = isToday(d) ? 'bg-indigo-50/40 dark:bg-indigo-900/10' : weekend ? 'bg-slate-50/50 dark:bg-zinc-950/50' : '';

                if (dayEntries.length === 0) {
                  return (
                    <tr key={ds} className={`border-b border-slate-100 dark:border-zinc-800 ${todayCls}`}>
                      <td className="px-4 py-3 align-middle border-r border-slate-100 dark:border-zinc-800">
                        <div className={`font-semibold ${isToday(d) ? 'text-indigo-600' : weekend ? 'text-slate-400' : 'text-slate-600'}`}>
                          <div className={`text-[10px] uppercase font-bold mb-0.5 ${weekend ? 'text-slate-300' : 'text-slate-400'}`}>{format(d, 'EEE')}</div>
                          <div>{format(d, 'd MMM')}</div>
                          {weekend && <div className="text-[9px] text-slate-300 mt-0.5">Weekend</div>}
                        </div>
                      </td>
                      <td colSpan={tpl.cols.filter((c: ColConfig) => c.visible).length + (isLocked ? 0 : 1)} className="px-3 py-3">
                        {!isLocked && (
                          <button onClick={() => onAddRow(ds)} className="text-xs font-semibold text-slate-300 hover:text-indigo-600 flex items-center gap-1.5 transition-colors group">
                            <Plus className="h-3.5 w-3.5 group-hover:scale-110 transition-transform" /> Log Time {weekend && <span className="text-[10px] text-slate-300">(weekend)</span>}
                          </button>
                        )}
                        {isLocked && <span className="text-xs text-slate-300">—</span>}
                      </td>
                    </tr>
                  );
                }

                return dayEntries.map((e: TimeEntry, i: number) => (
                  <tr key={e.id} className={`group border-b border-slate-50 dark:border-zinc-800 transition-colors ${todayCls} ${!isLocked ? 'hover:bg-indigo-50/30 dark:hover:bg-indigo-900/10' : ''}`}>
                    <td className="px-4 py-2.5 align-middle border-r border-slate-100 dark:border-zinc-800">
                      {i === 0 && (
                        <div className={`font-semibold ${isToday(d) ? 'text-indigo-600' : weekend ? 'text-slate-400' : 'text-slate-600 dark:text-slate-300'}`}>
                          <div className="text-[10px] uppercase text-slate-400 font-bold mb-0.5">{format(d, 'EEE')}</div>
                          <div>{format(d, 'd MMM')}</div>
                          {dayTotal > 0 && dayEntries.length > 1 && <div className="text-[10px] text-indigo-500 font-semibold mt-0.5">{dayTotal}h</div>}
                        </div>
                      )}
                    </td>
                    {tpl.cols.filter((c: ColConfig) => c.visible).map((c: ColConfig) => {
                      if (c.key === 'hours') return editableCell(e, 'hours', String(e.hours));
                      if (c.key === 'project') return editableCell(e, 'project', e.custom_project || e.project_name || '—');
                      if (c.key === 'task') return editableCell(e, 'task', e.custom_task || e.task_name || '—');
                      if (c.key === 'description') return editableCell(e, 'description', e.description || '—');
                      if (c.key === 'notes') return editableCell(e, 'notes', e.notes || '—');
                      if (c.key === 'billable') return editableCell(e, 'billable', e.billable ? 'Yes' : 'No');
                      return <td key={c.key} className="px-3 py-2.5 text-xs text-slate-500">—</td>;
                    })}
                    {!isLocked && (
                      <td className="px-2 py-2 text-center align-middle">
                        <div className="flex justify-center items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button onClick={() => onAddRow(ds)} className="p-1 hover:bg-indigo-100 text-slate-300 hover:text-indigo-600 rounded-lg" title="Add entry for this day"><Plus className="h-3.5 w-3.5" /></button>
                          <button onClick={() => onDelete(e.id)} className="p-1 hover:bg-red-100 text-slate-300 hover:text-red-500 rounded-lg" title="Delete entry"><Trash2 className="h-3.5 w-3.5" /></button>
                        </div>
                      </td>
                    )}
                  </tr>
                ));
              })}

              {/* Totals row */}
              <tr className="border-t-2 border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-900/20 font-semibold">
                <td className="px-4 py-3 text-xs font-bold text-indigo-700 dark:text-indigo-300 uppercase tracking-wide border-r border-indigo-200 dark:border-indigo-800">Week Total</td>
                {tpl.cols.filter((c: ColConfig) => c.visible).map((c: ColConfig) => (
                  <td key={c.key} className={`px-3 py-3 text-xs ${c.key === 'hours' ? 'text-center font-black text-indigo-700 dark:text-indigo-300 text-base' : 'text-slate-400'}`}>
                    {c.key === 'hours' ? `${weekTotal.toFixed(1)}h` : ''}
                  </td>
                ))}
                {!isLocked && <td />}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ─── Submissions History Panel ────────────────────────────────────────────────

function SubmissionsHistoryPanel({ submissions, onResubmit }: { submissions: Submission[]; onResubmit: (weekDate: string) => void }) {
  const [expanded, setExpanded] = useState<string | null>(null);

  if (submissions.length === 0) {
    return (
      <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200 dark:border-zinc-800 p-10 flex flex-col items-center justify-center gap-3 text-center">
        <History className="h-12 w-12 text-slate-200 dark:text-zinc-700" />
        <p className="text-sm font-semibold text-slate-400">No submissions yet</p>
        <p className="text-xs text-slate-300 dark:text-zinc-600">After you submit a timesheet week, it will appear here. You can track approval status and history.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 mb-1">
        <History className="h-4 w-4 text-indigo-500" />
        <h2 className="text-sm font-bold text-slate-800 dark:text-white">Submission History</h2>
        <span className="text-xs text-slate-400">{submissions.length} record{submissions.length !== 1 ? 's' : ''}</span>
      </div>

      {submissions.map(sub => {
        const isOpen = expanded === sub.id;
        const wStart = parseISO(sub.week_start_date);
        const wEnd = parseISO(sub.week_end_date || sub.week_start_date);

        return (
          <div key={sub.id} className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200 dark:border-zinc-800 overflow-hidden hover:shadow-sm transition-shadow">
            <button
              className="w-full flex items-center gap-4 px-5 py-4 text-left"
              onClick={() => setExpanded(isOpen ? null : sub.id)}
            >
              {/* Status icon */}
              <div className={`flex-shrink-0 h-10 w-10 rounded-xl flex items-center justify-center ${sub.status === 'approved' ? 'bg-emerald-100 dark:bg-emerald-900/30' : sub.status === 'rejected' ? 'bg-red-100 dark:bg-red-900/30' : 'bg-amber-100 dark:bg-amber-900/30'}`}>
                {sub.status === 'approved' ? <ThumbsUp className="h-5 w-5 text-emerald-600" /> : sub.status === 'rejected' ? <ThumbsDown className="h-5 w-5 text-red-500" /> : <Send className="h-5 w-5 text-amber-600" />}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-semibold text-slate-800 dark:text-white text-sm">
                    Week of {format(wStart, 'MMM d')} – {format(wEnd, 'MMM d, yyyy')}
                  </p>
                  <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${STATUS_COLORS[sub.status]}`}>
                    {STATUS_LABELS[sub.status]}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  Submitted {format(parseISO(sub.submitted_at), 'dd MMM yyyy, h:mm a')}
                  {sub.approved_at && ` · Approved ${format(parseISO(sub.approved_at), 'dd MMM yyyy')}`}
                </p>
              </div>
              {isOpen ? <ChevronUp className="h-4 w-4 text-slate-400 shrink-0" /> : <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />}
            </button>

            {isOpen && (
              <div className="border-t border-slate-100 dark:border-zinc-800 px-5 py-4 bg-slate-50/50 dark:bg-zinc-950/30 space-y-3">
                {sub.status === 'rejected' && sub.rejection_reason && (
                  <div className="flex items-start gap-3 p-3 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800">
                    <AlertCircle className="h-4 w-4 text-red-500 mt-0.5 shrink-0" />
                    <div>
                      <p className="text-xs font-bold text-red-700 dark:text-red-400">Rejection Reason</p>
                      <p className="text-xs text-red-600 dark:text-red-500 mt-0.5">{sub.rejection_reason}</p>
                    </div>
                  </div>
                )}

                {sub.status === 'approved' && (
                  <div className="flex items-start gap-3 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
                    <CheckCircle2 className="h-4 w-4 text-emerald-500 mt-0.5 shrink-0" />
                    <div>
                      <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400">Timesheet Approved</p>
                      {sub.approved_at && <p className="text-xs text-emerald-600 mt-0.5">Approved on {format(parseISO(sub.approved_at), 'dd MMM yyyy, h:mm a')}</p>}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <p className="text-slate-400 uppercase tracking-widest text-[10px] font-bold mb-1">Period</p>
                    <p className="text-slate-700 dark:text-slate-300 font-medium">{format(wStart, 'dd MMM')} – {format(wEnd, 'dd MMM yyyy')}</p>
                  </div>
                  <div>
                    <p className="text-slate-400 uppercase tracking-widest text-[10px] font-bold mb-1">Submitted At</p>
                    <p className="text-slate-700 dark:text-slate-300 font-medium">{format(parseISO(sub.submitted_at), 'dd MMM yyyy, h:mm a')}</p>
                  </div>
                </div>

                {sub.status === 'rejected' && (
                  <button
                    onClick={() => onResubmit(sub.week_start_date)}
                    className="flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Resubmit Week
                  </button>
                )}

                {/* Download submitted PDF for pending weeks */}
                {sub.status === 'submitted' && sub.submitted_pdf_url && (
                  <a
                    href={`${import.meta.env.VITE_API_URL || 'http://localhost:8000'}${sub.submitted_pdf_url}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    download
                    className="flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-100 text-indigo-700 text-xs font-semibold hover:bg-indigo-200 border border-indigo-200"
                  >
                    <Download className="h-3.5 w-3.5" /> Download Submitted PDF
                  </a>
                )}

                {/* Download co-signed PDF for approved weeks */}
                {sub.status === 'approved' && sub.export_url && (
                  <a
                    href={`${import.meta.env.VITE_API_URL || 'http://localhost:8000'}${sub.export_url}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    download
                    className="flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                  >
                    <Download className="h-3.5 w-3.5" /> Download Approved PDF
                  </a>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ─── Add Row Modal ─────────────────────────────────────────────────────────────

function AddRowModal({ newRow, setNewRow, addRowDate, setAddRowDate, addRowHours, setAddRowHours, projectGroups, availableTasks, weekDays, onSave, onClose, isPending }: any) {
  const set = <K extends keyof NewRowForm>(k: K, v: NewRowForm[K]) => setNewRow((f: NewRowForm) => ({ ...f, [k]: v }));

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-zinc-900 rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden animate-in slide-in-from-bottom-4 sm:zoom-in-95 max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="bg-gradient-to-br from-indigo-600 to-violet-600 px-6 py-5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-white/20 rounded-2xl"><Clock className="h-5 w-5 text-white" /></div>
            <div>
              <h3 className="font-bold text-white text-lg">Log Time Entry</h3>
              <p className="text-white/60 text-xs mt-0.5">Record hours worked</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-xl hover:bg-white/20 text-white/80"><X className="h-4 w-4" /></button>
        </div>

        <div className="overflow-y-auto flex-1 p-6 space-y-5">
          {/* Date */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-zinc-300 mb-1.5 uppercase tracking-wide">Date *</label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {weekDays.map((d: Date) => {
                const ds = format(d, 'yyyy-MM-dd');
                return (
                  <button key={ds} onClick={() => setAddRowDate(ds)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold border transition-all ${addRowDate === ds ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm' : 'border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300 hover:border-indigo-400 dark:bg-zinc-800'} ${isToday(d) ? 'ring-2 ring-indigo-200' : ''} ${isWeekend(d) ? 'border-dashed opacity-70' : ''}`}
                  >
                    {format(d, 'EEE d')} {isWeekend(d) ? '(wkd)' : ''}
                  </button>
                );
              })}
            </div>
            <input type="date" value={addRowDate} onChange={e => setAddRowDate(e.target.value)} className={fieldCls} />
          </div>

          {/* Project */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-zinc-300 mb-1.5 uppercase tracking-wide">Project *</label>
            <input list="add-project-list" type="text" placeholder="Search or type project name…" value={newRow.projectInput} onChange={e => set('projectInput', e.target.value)} className={fieldCls} />
            <datalist id="add-project-list">
              {projectGroups.map((pg: ProjectTaskGroup) => <option key={pg.project_id} value={pg.project_name} />)}
            </datalist>
          </div>

          {/* Task */}
          {newRow.projectInput && (
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-zinc-300 mb-1.5 uppercase tracking-wide">Task (optional)</label>
              <input list="add-task-list" type="text" placeholder="Search or type task name…" value={newRow.taskInput} onChange={e => set('taskInput', e.target.value)} className={fieldCls} />
              <datalist id="add-task-list">
                {availableTasks.map((t: any) => <option key={t.id} value={t.name} />)}
              </datalist>
            </div>
          )}

          {/* Hours */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-zinc-300 mb-1.5 uppercase tracking-wide">Hours <span className="text-slate-300">(0 for weekend placeholder)</span></label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {QUICK_HOURS.map(h => (
                <button key={h} onClick={() => setAddRowHours(String(h))}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all ${addRowHours === String(h) ? 'bg-indigo-600 text-white border-indigo-600' : 'border-slate-200 dark:border-zinc-700 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 hover:border-indigo-400'}`}
                >{h}h</button>
              ))}
            </div>
            <input type="number" min="0" max="24" step="0.25" placeholder="Enter hours (0 for weekend with no time)…" value={addRowHours} onChange={e => setAddRowHours(e.target.value)} className={fieldCls} />
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-zinc-300 mb-1.5 uppercase tracking-wide">Description</label>
            <textarea rows={2} placeholder="What did you work on?" value={newRow.description} onChange={e => set('description', e.target.value)} className={`${fieldCls} resize-none`} />
          </div>

          {/* Billable */}
          <button type="button" onClick={() => set('billable', !newRow.billable)}
            className={`w-full flex items-center justify-between px-4 py-3 rounded-xl border transition-all ${newRow.billable ? 'border-emerald-200 bg-emerald-50 dark:bg-emerald-900/20 dark:border-emerald-800' : 'border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800'}`}
          >
            <div className="flex items-center gap-2">
              <DollarSign className={`h-4 w-4 ${newRow.billable ? 'text-emerald-500' : 'text-slate-400'}`} />
              <span className="text-sm font-medium text-slate-700 dark:text-zinc-300">Billable</span>
            </div>
            <div className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${newRow.billable ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-zinc-600'}`}>
              <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${newRow.billable ? 'translate-x-4' : 'translate-x-1'}`} />
            </div>
          </button>
        </div>

        {/* Footer */}
        <div className="flex items-center gap-3 px-6 py-4 border-t border-slate-100 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/40 shrink-0">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 text-sm font-medium text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800">Cancel</button>
          <button onClick={onSave} disabled={isPending} className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-60 shadow-sm">
            {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {isPending ? 'Saving…' : 'Save Entry'}
          </button>
        </div>
      </div>
    </div>
  );
}
