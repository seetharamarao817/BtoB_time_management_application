import { useState, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useApi } from '@/lib/api';
import { useSettings } from '@/contexts/SettingsContext';
import { format, parseISO, differenceInDays, startOfWeek, addDays } from 'date-fns';
import {
  Building2, Users, FolderKanban, CheckCircle2, XCircle, Settings2,
  LayoutDashboard, Upload, Globe, Clock, TrendingUp, AlertTriangle,
  Plus, Pencil, Trash2, Search, X,
  Calendar, DollarSign, Tag,
  Activity, Shield, FileText,
  RefreshCw, User,
  Check, Ban, ImageIcon, ClipboardList,
  MapPin, Crown, UserCheck, Bell, ChevronDown, ChevronUp, Download, Loader2, Eye
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface OrgSettings {
  id: string;
  grace_period_days: number;
  target_hours_per_day: number;
  default_week_start: string;
  lock_enabled: boolean;
  auto_lock: boolean;
  org_name?: string;
  org_logo_url?: string;
  org_email?: string;
  org_phone?: string;
  org_website?: string;
  org_address_line1?: string;
  org_address_line2?: string;
  org_city?: string;
  org_state?: string;
  org_country?: string;
  org_postal_code?: string;
  org_tax_id?: string;
  timesheet_header_note?: string;
  timesheet_footer_note?: string;
  timesheet_columns_json?: string;
}

interface UserRecord {
  id: string;
  email: string;
  full_name: string;
  role: string;
  account_status: string;
  department?: string;
  job_title?: string;
  employee_id?: string;
  phone?: string;
  avatar_url?: string;
  org_name?: string;
  is_active: boolean;
  created_at: string;
  project_count?: number;
  hours_this_week?: number;
  manager_id?: string | null;
}

interface Project {
  id: string;
  name: string;
  description?: string;
  color: string;
  status: string;
  priority: string;
  client_name?: string;
  client_email?: string;
  client_phone?: string;
  client_company?: string;
  client_country?: string;
  is_international_client: boolean;
  start_date?: string;
  deadline?: string;
  estimated_hours?: number;
  budget?: number;
  budget_currency: string;
  tags?: string;
  owner_id: string;
  created_at: string;
  updated_at: string;
  managers?: { id: string; name: string }[];
  members_count?: number;
  documents?: any[];
}

interface DashboardKPIs {
  employees: number;
  managers: number;
  pending_approvals: number;
  total_staff: number;
  active_projects: number;
  total_projects: number;
  clients: number;
  international_clients: number;
  hours_this_week: number;
  hours_this_month: number;
  pending_submissions: number;
  overdue_projects: number;
}

interface Submission {
  id: string;
  user_id: string;
  user_name: string;
  user_email: string;
  week_start_date: string;
  week_end_date?: string;
  status: string;
  submitted_at?: string;
  approved_at?: string;
  export_url?: string;
  submitted_pdf_url?: string;
}

interface ProjectMember {
  user_id: string;
  full_name: string;
  email: string;
  role: string;
  avatar_url?: string;
  department?: string;
  job_title?: string;
  joined_at: string;
}

// ─── Utility Helpers ─────────────────────────────────────────────────────────

const STORAGE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:8000') + '/storage/';

const statusColor: Record<string, string> = {
  active: 'bg-emerald-100 text-emerald-700 ring-emerald-200',
  on_hold: 'bg-amber-100 text-amber-700 ring-amber-200',
  completed: 'bg-blue-100 text-blue-700 ring-blue-200',
  archived: 'bg-slate-100 text-slate-600 ring-slate-200',
  cancelled: 'bg-red-100 text-red-700 ring-red-200',
};

const priorityColor: Record<string, string> = {
  low: 'bg-slate-100 text-slate-600',
  medium: 'bg-blue-100 text-blue-700',
  high: 'bg-orange-100 text-orange-700',
  critical: 'bg-red-100 text-red-700',
};

const roleColor: Record<string, string> = {
  employee: 'bg-slate-100 text-slate-700 dark:bg-zinc-700 dark:text-zinc-300',
  project_manager: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300',
  org_admin: 'bg-purple-100 text-purple-700 dark:bg-purple-900/50 dark:text-purple-300',
  super_admin: 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300',
};

const roleLabel: Record<string, string> = {
  employee: 'Employee',
  project_manager: 'Project Manager',
  org_admin: 'Org Admin',
  super_admin: 'Super Admin',
};

function Avatar({ name, url, size = 'sm' }: { name: string; url?: string; size?: 'sm' | 'md' | 'lg' }) {
  const sizeClass = size === 'sm' ? 'h-8 w-8 text-xs' : size === 'md' ? 'h-10 w-10 text-sm' : 'h-14 w-14 text-lg';
  if (url) return <img src={url} alt={name} className={`${sizeClass} rounded-full object-cover ring-2 ring-white`} />;
  return (
    <div className={`${sizeClass} rounded-full bg-gradient-to-br from-indigo-400 to-purple-600 flex items-center justify-center text-white font-bold ring-2 ring-white`}>
      {name.charAt(0).toUpperCase()}
    </div>
  );
}

function KPICard({
  icon: Icon, label, value, sub, color, trend,
}: { icon: any; label: string; value: string | number; sub?: string; color: string; trend?: string }) {
  return (
    <div className={`relative overflow-hidden rounded-2xl p-5 bg-gradient-to-br ${color} text-white shadow-lg`}>
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-widest opacity-80">{label}</p>
          <p className="mt-1 text-3xl font-extrabold">{value}</p>
          {sub && <p className="mt-0.5 text-xs opacity-70">{sub}</p>}
          {trend && <p className="mt-1 text-xs font-medium opacity-90">↑ {trend}</p>}
        </div>
        <div className="rounded-xl bg-white/20 p-2.5">
          <Icon className="h-6 w-6" />
        </div>
      </div>
      <div className="absolute -bottom-4 -right-4 h-20 w-20 rounded-full bg-white/10" />
    </div>
  );
}

// ─── Tab Definitions ─────────────────────────────────────────────────────────

type TabId = 'overview' | 'employees' | 'projects' | 'approvals' | 'submissions' | 'branding' | 'timesheet' | 'settings';

const TABS: { id: TabId; label: string; icon: any }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'employees', label: 'People', icon: Users },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'approvals', label: 'Approvals', icon: Shield },
  { id: 'submissions', label: 'Submissions', icon: ClipboardList },
  { id: 'branding', label: 'Organisation', icon: Building2 },
  { id: 'timesheet', label: 'Timesheet Template', icon: FileText },
  { id: 'settings', label: 'Settings', icon: Settings2 },
];

// ─── Main AdminConsole Component ─────────────────────────────────────────────

export function AdminConsole() {
  const [tab, setTab] = useState<TabId>('overview');
  const api = useApi();
  const queryClient = useQueryClient();

  const { data: kpis, isLoading: loadingKpis } = useQuery<DashboardKPIs>({
    queryKey: ['admin_kpis'],
    queryFn: async () => (await api.get('/admin/dashboard')).data,
    refetchInterval: 60_000,
  });

  const { data: pendingUsers = [] } = useQuery<UserRecord[]>({
    queryKey: ['admin_users_pending'],
    queryFn: async () => (await api.get('/users/pending')).data,
  });

  const pendingCount = pendingUsers.length;
  const submissionsCount = kpis?.pending_submissions ?? 0;

  return (
    <div className="flex flex-col min-h-[calc(100vh-8rem)] bg-slate-50/50 dark:bg-zinc-950/50 rounded-2xl overflow-hidden border border-slate-200 dark:border-zinc-800 shadow-sm animate-in fade-in zoom-in-[0.99] duration-500">
      {/* Header */}
      <div className="bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xl border-b border-slate-200 dark:border-zinc-800 px-6 py-5">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-indigo-600 rounded-xl shadow-sm shadow-indigo-600/30">
            <Building2 className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-black tracking-tight text-slate-900 dark:text-white drop-shadow-sm">Admin Console</h1>
            <p className="text-sm font-medium text-slate-500 dark:text-zinc-400 mt-0.5">Organisation management &amp; configuration</p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-white dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800 px-4 overflow-x-auto">
        <div className="flex gap-0.5">
          {TABS.map(({ id, label, icon: Icon }) => {
            const badge = id === 'approvals' ? pendingCount : id === 'submissions' ? submissionsCount : 0;
            return (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`flex items-center gap-2 px-4 py-3.5 text-sm font-semibold border-b-2 transition-all whitespace-nowrap hover:bg-slate-50 dark:hover:bg-zinc-800/50 ${
                  tab === id
                    ? 'border-indigo-600 text-indigo-600 dark:border-indigo-400 dark:text-indigo-400 bg-indigo-50/50 dark:bg-indigo-900/20'
                    : 'border-transparent text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
                {badge > 0 && (
                  <span className="bg-red-500 text-white text-xs font-bold px-1.5 py-0.5 rounded-full leading-none min-w-[18px] text-center">
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Content */}
      <div className="flex-1 p-6 overflow-auto animate-in fade-in slide-in-from-bottom-2 duration-300 fill-mode-both" key={tab}>
        {tab === 'overview' && <OverviewTab kpis={kpis} loading={loadingKpis} />}
        {tab === 'employees' && <EmployeesTab api={api} queryClient={queryClient} />}
        {tab === 'projects' && <ProjectsTab api={api} queryClient={queryClient} />}
        {tab === 'approvals' && <ApprovalsTab api={api} queryClient={queryClient} pendingUsers={pendingUsers} />}
        {tab === 'submissions' && <SubmissionsTab api={api} queryClient={queryClient} />}
        {tab === 'branding' && <BrandingTab api={api} queryClient={queryClient} />}
        {tab === 'timesheet' && <TimesheetTemplateTab api={api} queryClient={queryClient} />}
        {tab === 'settings' && <SettingsTab api={api} queryClient={queryClient} />}
      </div>
    </div>
  );
}

// ─── Overview Tab ─────────────────────────────────────────────────────────────

function OverviewTab({ kpis, loading }: { kpis?: DashboardKPIs; loading: boolean }) {
  if (loading) return <LoadingSpinner />;
  if (!kpis) return null;

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div>
        <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-1">Organisation Overview</h2>
        <p className="text-sm text-slate-500 dark:text-zinc-400">Live snapshot of your company's pulse.</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KPICard icon={Users} label="Total Staff" value={kpis.total_staff} sub={`${kpis.employees} emp · ${kpis.managers} mgr`} color="from-indigo-500 to-indigo-700" />
        <KPICard icon={FolderKanban} label="Active Projects" value={kpis.active_projects} sub={`${kpis.total_projects} total`} color="from-violet-500 to-violet-700" />
        <KPICard icon={Globe} label="Clients" value={kpis.clients} sub={`${kpis.international_clients} international`} color="from-cyan-500 to-cyan-700" />
        <KPICard icon={Clock} label="Hours This Week" value={kpis.hours_this_week} sub={`${kpis.hours_this_month}h this month`} color="from-emerald-500 to-emerald-700" />
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KPICard icon={Shield} label="Pending Approvals" value={kpis.pending_approvals} color="from-amber-500 to-orange-600" />
        <KPICard icon={ClipboardList} label="Pending Submissions" value={kpis.pending_submissions} color="from-blue-500 to-blue-700" />
        <KPICard icon={AlertTriangle} label="Overdue Projects" value={kpis.overdue_projects} color="from-red-500 to-red-700" />
        <KPICard icon={TrendingUp} label="Monthly Hours" value={kpis.hours_this_month} color="from-pink-500 to-rose-600" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="col-span-1 md:col-span-2 bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200 dark:border-zinc-800 p-5">
          <h3 className="font-semibold text-slate-800 dark:text-white mb-4 flex items-center gap-2">
            <Activity className="h-4 w-4 text-indigo-500" /> Quick Stats
          </h3>
          <div className="grid grid-cols-2 gap-4">
            {[
              { label: 'Avg hours/employee this week', value: kpis.total_staff > 0 ? (kpis.hours_this_week / kpis.total_staff).toFixed(1) : '0' },
              { label: 'Project completion rate', value: kpis.total_projects > 0 ? `${Math.round(((kpis.total_projects - kpis.active_projects) / kpis.total_projects) * 100)}%` : '0%' },
              { label: 'International clients %', value: kpis.clients > 0 ? `${Math.round((kpis.international_clients / kpis.clients) * 100)}%` : '0%' },
              { label: 'Manager to employee ratio', value: kpis.employees > 0 ? `1:${Math.round(kpis.employees / Math.max(kpis.managers, 1))}` : 'N/A' },
            ].map(({ label, value }) => (
              <div key={label} className="bg-slate-50 dark:bg-zinc-800 rounded-xl p-4">
                <p className="text-xs text-slate-500 dark:text-zinc-400">{label}</p>
                <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">{value}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200 dark:border-zinc-800 p-5">
          <h3 className="font-semibold text-slate-800 dark:text-white mb-4 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-500" /> Action Required
          </h3>
          <div className="space-y-3">
            {kpis.pending_approvals > 0 && (
              <div className="flex items-start gap-3 p-3 bg-amber-50 dark:bg-amber-900/20 rounded-xl border border-amber-200 dark:border-amber-800">
                <Shield className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
                <p className="text-sm text-amber-700 dark:text-amber-300">{kpis.pending_approvals} user{kpis.pending_approvals > 1 ? 's' : ''} awaiting approval</p>
              </div>
            )}
            {kpis.pending_submissions > 0 && (
              <div className="flex items-start gap-3 p-3 bg-blue-50 dark:bg-blue-900/20 rounded-xl border border-blue-200 dark:border-blue-800">
                <ClipboardList className="h-4 w-4 text-blue-600 mt-0.5 shrink-0" />
                <p className="text-sm text-blue-700 dark:text-blue-300">{kpis.pending_submissions} timesheet{kpis.pending_submissions > 1 ? 's' : ''} need review</p>
              </div>
            )}
            {kpis.overdue_projects > 0 && (
              <div className="flex items-start gap-3 p-3 bg-red-50 dark:bg-red-900/20 rounded-xl border border-red-200 dark:border-red-800">
                <AlertTriangle className="h-4 w-4 text-red-600 mt-0.5 shrink-0" />
                <p className="text-sm text-red-700 dark:text-red-300">{kpis.overdue_projects} project{kpis.overdue_projects > 1 ? 's' : ''} past deadline</p>
              </div>
            )}
            {kpis.pending_approvals === 0 && kpis.pending_submissions === 0 && kpis.overdue_projects === 0 && (
              <div className="flex flex-col items-center py-4 text-center text-slate-400">
                <CheckCircle2 className="h-10 w-10 text-emerald-400 mb-2" />
                <p className="text-sm font-medium text-emerald-600">All clear!</p>
                <p className="text-xs">No pending actions.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Employees Tab ────────────────────────────────────────────────────────────

function EmployeesTab({ api, queryClient }: { api: any; queryClient: any }) {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingEmployee, setEditingEmployee] = useState<UserRecord | null>(null);

  const { data: employees = [], isLoading } = useQuery<UserRecord[]>({
    queryKey: ['admin_employees', roleFilter],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (roleFilter) params.set('role', roleFilter);
      return (await api.get(`/admin/employees?${params}`)).data;
    },
  });

  // For assigning managers — need the full list regardless of filter
  const { data: allEmployees = [] } = useQuery<UserRecord[]>({
    queryKey: ['admin_employees'],
    queryFn: async () => (await api.get('/admin/employees')).data,
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: any }) => api.patch(`/users/${id}`, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin_employees'] });
      setEditingEmployee(null);
    },
  });

  // Change role with notification
  const changeRoleMutation = useMutation({
    mutationFn: async ({ id, new_role }: { id: string; new_role: string }) =>
      api.patch(`/users/${id}/change-role`, { new_role }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin_employees'] }),
  });

  // Assign manager with notification
  const assignManagerMutation = useMutation({
    mutationFn: async ({ id, manager_id }: { id: string; manager_id: string | null }) =>
      api.patch(`/users/${id}/assign-manager`, { manager_id }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin_employees'] }),
  });

  const filtered = employees.filter(e =>
    e.full_name.toLowerCase().includes(search.toLowerCase()) ||
    e.email.toLowerCase().includes(search.toLowerCase()) ||
    (e.department || '').toLowerCase().includes(search.toLowerCase())
  );

  if (isLoading) return <LoadingSpinner />;

  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      {/* Toolbar */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by name, email, department…"
            className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <select
          value={roleFilter}
          onChange={e => setRoleFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          <option value="">All Roles</option>
          <option value="employee">Employees</option>
          <option value="project_manager">Managers</option>
          <option value="org_admin">Admins</option>
        </select>
        <span className="text-sm text-slate-500 dark:text-zinc-400">{filtered.length} people</span>
      </div>

      {/* Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filtered.map(emp => {
          const managerInfo = emp.manager_id ? allEmployees.find(e => e.id === emp.manager_id) : null;
          const isExpanded = expandedId === emp.id;

          return (
            <div
              key={emp.id}
              className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200 dark:border-zinc-800 overflow-hidden hover:shadow-lg transition-shadow"
            >
              {/* Card Header */}
              <div className="p-4">
                <div className="flex items-start gap-3">
                  <Avatar name={emp.full_name} url={emp.avatar_url} size="md" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-slate-900 dark:text-white truncate">{emp.full_name}</p>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => setEditingEmployee(emp)}
                          className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-400 hover:text-indigo-600"
                          title="Edit profile"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => setExpandedId(isExpanded ? null : emp.id)}
                          className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-400 hover:text-indigo-600"
                          title="Manage role & manager"
                        >
                          {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-zinc-400 truncate">{emp.email}</p>

                    {/* Role badge */}
                    <div className="flex items-center gap-2 mt-2 flex-wrap">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${roleColor[emp.role] || 'bg-slate-100 text-slate-600'}`}>
                        {roleLabel[emp.role] || emp.role}
                      </span>
                      {emp.department && (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 dark:bg-zinc-700 text-slate-600 dark:text-zinc-300">
                          {emp.department}
                        </span>
                      )}
                    </div>

                    {/* Stats */}
                    <div className="flex items-center gap-3 mt-2 text-xs text-slate-500 dark:text-zinc-400">
                      <span className="flex items-center gap-1"><FolderKanban className="h-3 w-3" /> {emp.project_count ?? 0} projects</span>
                      <span className="flex items-center gap-1"><Clock className="h-3 w-3" /> {emp.hours_this_week?.toFixed(1) ?? '0'}h this week</span>
                    </div>

                    {/* Manager badge */}
                    {managerInfo && (
                      <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-500 dark:text-zinc-400">
                        <UserCheck className="h-3 w-3 text-indigo-400" />
                        <span>Manager: <span className="font-medium text-slate-700 dark:text-zinc-200">{managerInfo.full_name}</span></span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Expandable Admin Controls */}
              {isExpanded && (
                <div className="border-t border-slate-100 dark:border-zinc-800 bg-slate-50/60 dark:bg-zinc-950/40 p-4 space-y-3">
                  {/* Role change */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-widest text-slate-400 flex items-center gap-1.5">
                      <Shield className="h-3 w-3 text-indigo-400" /> Change Role
                      <span className="ml-auto text-[10px] font-normal normal-case text-indigo-400 flex items-center gap-0.5">
                        <Bell className="h-2.5 w-2.5" /> notifies user
                      </span>
                    </label>
                    <div className="flex gap-2">
                      {(['employee', 'project_manager', 'org_admin'] as const).map(r => (
                        <button
                          key={r}
                          onClick={() => changeRoleMutation.mutate({ id: emp.id, new_role: r })}
                          disabled={emp.role === r || changeRoleMutation.isPending}
                          className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-medium transition-all border ${
                            emp.role === r
                              ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                              : 'bg-white dark:bg-zinc-800 border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300 hover:border-indigo-400 hover:text-indigo-600'
                          } disabled:opacity-60`}
                        >
                          {r === 'employee' ? 'Employee' : r === 'project_manager' ? 'Manager' : 'Admin'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Assign manager */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-widest text-slate-400 flex items-center gap-1.5">
                      <UserCheck className="h-3 w-3 text-indigo-400" /> Assign Manager
                      <span className="ml-auto text-[10px] font-normal normal-case text-indigo-400 flex items-center gap-0.5">
                        <Bell className="h-2.5 w-2.5" /> notifies user
                      </span>
                    </label>
                    <select
                      defaultValue={emp.manager_id || ''}
                      onChange={e => assignManagerMutation.mutate({ id: emp.id, manager_id: e.target.value || null })}
                      disabled={assignManagerMutation.isPending}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60"
                    >
                      <option value="">No manager assigned</option>
                      {allEmployees
                        .filter(e => e.id !== emp.id && (e.role === 'project_manager' || e.role === 'org_admin'))
                        .map(m => (
                          <option key={m.id} value={m.id}>{m.full_name} ({roleLabel[m.role]})</option>
                        ))}
                    </select>
                  </div>

                  {/* Projects assigned */}
                  <EmployeeProjectsInfo userId={emp.id} api={api} />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Edit Modal */}
      {editingEmployee && (
        <EditEmployeeModal
          employee={editingEmployee}
          onClose={() => setEditingEmployee(null)}
          onSave={data => updateMutation.mutate({ id: editingEmployee.id, data })}
          saving={updateMutation.isPending}
        />
      )}
    </div>
  );
}

// Small component to show employee's projects inside expanded panel
function EmployeeProjectsInfo({ userId, api }: { userId: string; api: any }) {
  const { data } = useQuery({
    queryKey: ['admin_employee_detail', userId],
    queryFn: async () => (await api.get(`/admin/employees/${userId}`)).data,
  });

  if (!data?.projects?.length) return null;

  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-widest text-slate-400 mb-1.5 flex items-center gap-1.5">
        <FolderKanban className="h-3 w-3 text-indigo-400" /> Assigned Projects
      </p>
      <div className="flex flex-wrap gap-1.5">
        {data.projects.map((p: any) => (
          <div key={p.id} className="flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-medium border"
            style={{ background: p.color + '18', borderColor: p.color + '44', color: p.color }}>
            {p.name}
            {p.member_role === 'manager' && <Crown className="h-2.5 w-2.5" />}
          </div>
        ))}
      </div>
    </div>
  );
}

function EditEmployeeModal({ employee, onClose, onSave, saving }: { employee: UserRecord; onClose: () => void; onSave: (d: any) => void; saving: boolean }) {
  const [form, setForm] = useState({
    full_name: employee.full_name,
    department: employee.department || '',
    job_title: employee.job_title || '',
    employee_id: employee.employee_id || '',
    phone: employee.phone || '',
  });
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl w-full max-w-md p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold">Edit Employee</h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800"><X className="h-4 w-4" /></button>
        </div>
        <div className="space-y-3">
          {(['full_name', 'department', 'job_title', 'employee_id', 'phone'] as const).map(field => (
            <div key={field}>
              <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 capitalize">{field.replace('_', ' ')}</label>
              <input
                value={form[field]}
                onChange={e => setForm(f => ({ ...f, [field]: e.target.value }))}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          ))}
        </div>
        <div className="flex justify-end gap-3 mt-5">
          <button onClick={onClose} className="px-4 py-2 rounded-xl text-sm border border-slate-200 dark:border-zinc-700 hover:bg-slate-50 dark:hover:bg-zinc-800">Cancel</button>
          <button
            onClick={() => onSave(form)}
            disabled={saving}
            className="px-4 py-2 rounded-xl text-sm bg-indigo-600 text-white font-semibold hover:bg-indigo-700 disabled:opacity-60"
          >
            {saving ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Projects Tab ─────────────────────────────────────────────────────────────

function ProjectsTab({ api, queryClient }: { api: any; queryClient: any }) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [expandedProjectId, setExpandedProjectId] = useState<string | null>(null);

  const { data: projects = [], isLoading } = useQuery<Project[]>({
    queryKey: ['admin_projects'],
    queryFn: async () => (await api.get('/projects/')).data,
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => api.delete(`/projects/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin_projects'] }),
  });

  const filtered = projects.filter(p => {
    const q = search.toLowerCase();
    const matchSearch = p.name.toLowerCase().includes(q) || (p.client_name || '').toLowerCase().includes(q) || (p.client_company || '').toLowerCase().includes(q);
    const matchStatus = !statusFilter || p.status === statusFilter;
    return matchSearch && matchStatus;
  });

  if (isLoading) return <LoadingSpinner />;

  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search projects, clients…"
            className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <select
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm"
        >
          <option value="">All Status</option>
          {['active', 'on_hold', 'completed', 'archived', 'cancelled'].map(s => (
            <option key={s} value={s}>{s.replace('_', ' ')}</option>
          ))}
        </select>
        <button
          onClick={() => setShowCreateModal(true)}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 transition-colors"
        >
          <Plus className="h-4 w-4" /> New Project
        </button>
      </div>

      <div className="grid gap-4">
        {filtered.map(project => {
          const daysLeft = project.deadline ? differenceInDays(parseISO(project.deadline), new Date()) : null;
          const isExpanded = expandedProjectId === project.id;
          return (
            <div key={project.id} className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200 dark:border-zinc-800 overflow-hidden hover:shadow-md transition-shadow">
              {/* Project Header Row */}
              <div className="p-4 flex items-start gap-4">
                <div style={{ background: project.color, width: '4px', minHeight: 60, borderRadius: 4, flexShrink: 0 }} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-bold text-slate-900 dark:text-white">{project.name}</h3>
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ring-1 ring-inset ${statusColor[project.status] || 'bg-slate-100 text-slate-600'}`}>
                          {project.status.replace('_', ' ')}
                        </span>
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${priorityColor[project.priority] || ''}`}>
                          {project.priority}
                        </span>
                        {project.is_international_client && (
                          <span className="text-xs px-2 py-0.5 rounded-full bg-cyan-100 text-cyan-700 flex items-center gap-1">
                            <Globe className="h-3 w-3" /> International
                          </span>
                        )}
                      </div>
                      {project.description && <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1 line-clamp-1">{project.description}</p>}

                      {/* Manager badges */}
                      {project.managers && project.managers.length > 0 && (
                        <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                          {project.managers.map(m => (
                            <span key={m.id} className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 font-medium">
                              <Crown className="h-2.5 w-2.5" /> {m.name}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {/* Docs button */}
                      <button
                        onClick={() => setExpandedProjectId(isExpanded ? null : project.id)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                          isExpanded ? 'bg-emerald-600 text-white' : 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-300 hover:bg-emerald-100'
                        }`}
                        title="Upload & View Documents"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        Docs {project.documents && project.documents.length > 0 && <span className="ml-0.5 font-bold">{project.documents.length}</span>}
                      </button>
                      {/* Team button */}
                      <button
                        onClick={() => setExpandedProjectId(isExpanded ? null : project.id)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                          isExpanded ? 'bg-indigo-600 text-white' : 'bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-100'
                        }`}
                      >
                        <Users className="h-3.5 w-3.5" />
                        Team {project.members_count != null && <span className="ml-0.5 font-bold">{project.members_count}</span>}
                      </button>
                      <button onClick={() => setEditingProject(project)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-400 hover:text-indigo-600">
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button onClick={() => { if (confirm('Delete this project?')) deleteMutation.mutate(project.id); }} className="p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 text-slate-400 hover:text-red-600">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                    {project.client_name && (
                      <div className="flex items-center gap-1.5 text-slate-600 dark:text-zinc-400">
                        <User className="h-3.5 w-3.5 text-slate-400" />
                        <span>{project.client_name}{project.client_company ? ` · ${project.client_company}` : ''}</span>
                      </div>
                    )}
                    {project.deadline && (
                      <div className={`flex items-center gap-1.5 ${daysLeft !== null && daysLeft < 0 ? 'text-red-600' : daysLeft !== null && daysLeft <= 7 ? 'text-amber-600' : 'text-slate-600 dark:text-zinc-400'}`}>
                        <Calendar className="h-3.5 w-3.5" />
                        {daysLeft !== null && daysLeft < 0 ? `${Math.abs(daysLeft)}d overdue` : daysLeft !== null ? `${daysLeft}d left` : format(parseISO(project.deadline), 'MMM d')}
                      </div>
                    )}
                    {project.budget && (
                      <div className="flex items-center gap-1.5 text-slate-600 dark:text-zinc-400">
                        <DollarSign className="h-3.5 w-3.5 text-slate-400" />
                        {project.budget_currency} {Number(project.budget).toLocaleString()}
                      </div>
                    )}
                    {project.estimated_hours && (
                      <div className="flex items-center gap-1.5 text-slate-600 dark:text-zinc-400">
                        <Clock className="h-3.5 w-3.5 text-slate-400" />
                        {project.estimated_hours}h estimated
                      </div>
                    )}
                  </div>

                  {project.tags && (
                    <div className="flex items-center gap-1 mt-2 flex-wrap">
                      <Tag className="h-3 w-3 text-slate-300" />
                      {project.tags.split(',').map(t => t.trim()).filter(Boolean).map(tag => (
                        <span key={tag} className="text-xs px-2 py-0.5 rounded-full bg-slate-100 dark:bg-zinc-800 text-slate-500 dark:text-zinc-400">{tag}</span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Members Panel */}
              {isExpanded && (
                <div className="flex flex-col">
                  {/* Documents Sub-panel */}
                  <ProjectDocsPanel projectId={project.id} documents={project.documents || []} api={api} queryClient={queryClient} />
                  
                  {/* Members Sub-panel */}
                  <ProjectMembersPanel
                    projectId={project.id}
                    projectName={project.name}
                    api={api}
                    queryClient={queryClient}
                  />
                </div>
              )}
            </div>
          );
        })}
        {filtered.length === 0 && (
          <div className="text-center py-12 text-slate-400">
            <FolderKanban className="h-12 w-12 mx-auto mb-3 opacity-30" />
            <p className="font-medium">No projects found</p>
          </div>
        )}
      </div>

      {(showCreateModal || editingProject) && (
        <ProjectModal
          project={editingProject}
          api={api}
          queryClient={queryClient}
          onClose={() => { setShowCreateModal(false); setEditingProject(null); }}
        />
      )}
    </div>
  );
}

// ─── Project Members Panel ────────────────────────────────────────────────────

function ProjectMembersPanel({ projectId, projectName, api, queryClient }: { projectId: string; projectName: string; api: any; queryClient: any }) {
  const [addingUserId, setAddingUserId] = useState('');
  const [addingRole, setAddingRole] = useState<'member' | 'manager'>('member');

  const { data: members = [], isLoading: loadingMembers } = useQuery<ProjectMember[]>({
    queryKey: ['project_members', projectId],
    queryFn: async () => (await api.get(`/projects/${projectId}/members`)).data,
  });

  const { data: allUsers = [] } = useQuery<UserRecord[]>({
    queryKey: ['admin_employees'],
    queryFn: async () => (await api.get('/admin/employees')).data,
  });

  const memberIds = new Set(members.map((m: ProjectMember) => m.user_id));
  const availableUsers = allUsers.filter(u => !memberIds.has(u.id));

  const addMutation = useMutation({
    mutationFn: async () => api.post(`/projects/${projectId}/members`, { user_id: addingUserId, role: addingRole }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project_members', projectId] });
      queryClient.invalidateQueries({ queryKey: ['admin_projects'] });
      queryClient.invalidateQueries({ queryKey: ['admin_employees'] });
      setAddingUserId('');
    },
  });

  const removeMutation = useMutation({
    mutationFn: async (userId: string) => api.delete(`/projects/${projectId}/members/${userId}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project_members', projectId] });
      queryClient.invalidateQueries({ queryKey: ['admin_projects'] });
    },
  });

  const roleChangeMutation = useMutation({
    mutationFn: async ({ userId, role }: { userId: string; role: string }) =>
      api.patch(`/projects/${projectId}/members/${userId}/role`, { role }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project_members', projectId] });
      queryClient.invalidateQueries({ queryKey: ['admin_projects'] });
      queryClient.invalidateQueries({ queryKey: ['admin_employees'] });
    },
  });

  const managers = members.filter(m => m.role === 'manager');
  const regularMembers = members.filter(m => m.role !== 'manager');

  return (
    <div className="border-t border-slate-100 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950 p-4 space-y-4">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-semibold uppercase tracking-widest text-slate-400 flex items-center gap-2">
          <Users className="h-3.5 w-3.5" /> Team Members
          <span className="text-xs font-normal normal-case text-slate-300">— changes notify the user</span>
        </h4>
        <Bell className="h-3.5 w-3.5 text-indigo-400" />
      </div>

      {/* Add member row */}
      <div className="flex items-center gap-2 flex-wrap bg-white dark:bg-zinc-900 p-3 rounded-xl border border-dashed border-indigo-200 dark:border-indigo-800">
        <select
          value={addingUserId}
          onChange={e => setAddingUserId(e.target.value)}
          className="flex-1 min-w-[180px] px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          <option value="">Select employee to add…</option>
          {availableUsers.map(u => (
            <option key={u.id} value={u.id}>
              {u.full_name} — {roleLabel[u.role] || u.role}{u.department ? ` (${u.department})` : ''}
            </option>
          ))}
        </select>
        <select
          value={addingRole}
          onChange={e => setAddingRole(e.target.value as 'member' | 'manager')}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm"
        >
          <option value="member">As Member</option>
          <option value="manager">As Manager</option>
        </select>
        <button
          onClick={() => addMutation.mutate()}
          disabled={!addingUserId || addMutation.isPending}
          className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50 transition-colors"
        >
          <Plus className="h-4 w-4" /> Add & Notify
        </button>
      </div>

      {/* Members list */}
      {loadingMembers ? (
        <div className="text-center py-4"><div className="animate-spin rounded-full h-5 w-5 border-t-2 border-indigo-500 mx-auto" /></div>
      ) : members.length === 0 ? (
        <p className="text-xs text-slate-400 text-center py-3">No team members yet. Add someone above.</p>
      ) : (
        <div className="space-y-2">
          {/* Managers first */}
          {managers.length > 0 && (
            <div className="space-y-2">
              <p className="text-[10px] uppercase tracking-widest font-bold text-indigo-400 flex items-center gap-1">
                <Crown className="h-3 w-3" /> Project Managers
              </p>
              {managers.map((m: ProjectMember) => (
                <MemberRow
                  key={m.user_id}
                  member={m}
                  onRoleChange={role => roleChangeMutation.mutate({ userId: m.user_id, role })}
                  onRemove={() => { if (confirm(`Remove ${m.full_name} from ${projectName}?`)) removeMutation.mutate(m.user_id); }}
                  isChanging={roleChangeMutation.isPending || removeMutation.isPending}
                />
              ))}
            </div>
          )}

          {/* Regular members */}
          {regularMembers.length > 0 && (
            <div className="space-y-2">
              {managers.length > 0 && (
                <p className="text-[10px] uppercase tracking-widest font-bold text-slate-400 mt-3 flex items-center gap-1">
                  <Users className="h-3 w-3" /> Members
                </p>
              )}
              {regularMembers.map((m: ProjectMember) => (
                <MemberRow
                  key={m.user_id}
                  member={m}
                  onRoleChange={role => roleChangeMutation.mutate({ userId: m.user_id, role })}
                  onRemove={() => { if (confirm(`Remove ${m.full_name} from ${projectName}?`)) removeMutation.mutate(m.user_id); }}
                  isChanging={roleChangeMutation.isPending || removeMutation.isPending}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function MemberRow({ member: m, onRoleChange, onRemove, isChanging }: {
  member: ProjectMember;
  onRoleChange: (role: string) => void;
  onRemove: () => void;
  isChanging: boolean;
}) {
  return (
    <div className={`flex items-center gap-3 bg-white dark:bg-zinc-900 rounded-xl px-3 py-2.5 border transition-all ${
      m.role === 'manager'
        ? 'border-indigo-200 dark:border-indigo-800 bg-indigo-50/40 dark:bg-indigo-950/20'
        : 'border-slate-100 dark:border-zinc-800'
    }`}>
      <Avatar name={m.full_name} url={m.avatar_url} size="sm" />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-slate-900 dark:text-white truncate flex items-center gap-1.5">
          {m.full_name}
          {m.role === 'manager' && <Crown className="h-3 w-3 text-indigo-500" />}
        </p>
        <p className="text-xs text-slate-400 truncate">{m.job_title || m.email}</p>
      </div>

      {/* Role toggle — promote/demote */}
      <button
        onClick={() => onRoleChange(m.role === 'manager' ? 'member' : 'manager')}
        disabled={isChanging}
        title={m.role === 'manager' ? 'Demote to Member (notifies user)' : 'Promote to Manager (notifies user)'}
        className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition-all border ${
          m.role === 'manager'
            ? 'bg-indigo-100 text-indigo-700 border-indigo-200 hover:bg-red-50 hover:text-red-600 hover:border-red-200 dark:bg-indigo-900/30 dark:text-indigo-300'
            : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200 dark:bg-zinc-700 dark:text-zinc-300'
        } disabled:opacity-60`}
      >
        <Bell className="h-2.5 w-2.5 opacity-60" />
        {m.role === 'manager' ? 'Manager ↓' : '↑ Manager'}
      </button>

      <button
        onClick={onRemove}
        disabled={isChanging}
        title="Remove from project (notifies user)"
        className="p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 text-slate-300 hover:text-red-500 transition-colors disabled:opacity-60"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

function ProjectDocsPanel({ projectId, documents, api, queryClient }: { projectId: string; documents: any[]; api: any; queryClient: any }) {
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const STORAGE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000';

  const uploadDoc = useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData();
      fd.append('file', file);
      await api.post(`/projects/${projectId}/documents`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin_projects'] });
      setIsUploading(false);
    },
    onError: (err: any) => {
      alert('Upload failed: ' + (err.response?.data?.detail || err.message));
      setIsUploading(false);
    }
  });

  const deleteDoc = useMutation({
    mutationFn: async (docId: string) => api.delete(`/projects/${projectId}/documents/${docId}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin_projects'] })
  });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setIsUploading(true);
      uploadDoc.mutate(file);
    }
    if (e.target) e.target.value = '';
  };

  return (
    <div className="border-t border-slate-100 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950 p-4 space-y-4">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-semibold uppercase tracking-widest text-slate-400 flex items-center gap-2">
          <FileText className="h-3.5 w-3.5" /> Project Documents
        </h4>
        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={isUploading}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-xs font-medium hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors"
        >
          {isUploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
          Upload PDF/DOCX
        </button>
        <input type="file" ref={fileInputRef} className="hidden" accept=".pdf,.doc,.docx" onChange={handleFileChange} />
      </div>
      
      {documents.length === 0 ? (
        <p className="text-xs text-slate-400 text-center py-2">No documents attached.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {documents.map(doc => (
            <div key={doc.id} className="flex items-center justify-between p-2 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800">
              <div className="flex items-center gap-2 overflow-hidden">
                <div className="p-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400">
                  <FileText className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium truncate">{doc.file_name}</p>
                  <p className="text-[10px] text-slate-400">{(doc.file_size / 1024).toFixed(1)} KB</p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <a
                  href={`${STORAGE_URL}${doc.file_url}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-1.5 text-slate-400 hover:text-indigo-600 rounded-lg hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors"
                  title="Download"
                >
                  <Download className="h-3.5 w-3.5" />
                </a>
                <button
                  onClick={() => { if (confirm('Delete this document?')) deleteDoc.mutate(doc.id); }}
                  className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                  title="Delete"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ProjectModal({ project, api, queryClient, onClose }: { project: Project | null; api: any; queryClient: any; onClose: () => void }) {
  const isEdit = !!project;
  const [form, setForm] = useState({
    name: project?.name || '',
    description: project?.description || '',
    color: project?.color || '#6366f1',
    status: project?.status || 'active',
    priority: project?.priority || 'medium',
    client_name: project?.client_name || '',
    client_email: project?.client_email || '',
    client_phone: project?.client_phone || '',
    client_company: project?.client_company || '',
    client_country: project?.client_country || '',
    is_international_client: project?.is_international_client || false,
    start_date: project?.start_date || '',
    deadline: project?.deadline || '',
    estimated_hours: project?.estimated_hours?.toString() || '',
    budget: project?.budget?.toString() || '',
    budget_currency: project?.budget_currency || 'USD',
    tags: project?.tags || '',
    week_start: 'monday',
  });

  const mutation = useMutation({
    mutationFn: async (data: any) => {
      const payload = {
        ...data,
        estimated_hours: data.estimated_hours ? parseInt(data.estimated_hours) : null,
        budget: data.budget ? parseFloat(data.budget) : null,
        start_date: data.start_date || null,
        deadline: data.deadline || null,
      };
      if (isEdit) return api.put(`/projects/${project!.id}`, payload);
      return api.post('/projects/', payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin_projects'] });
      onClose();
    },
  });

  const set = (k: string, v: any) => setForm(f => ({ ...f, [k]: v }));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="sticky top-0 bg-white dark:bg-zinc-900 flex items-center justify-between p-6 border-b border-slate-100 dark:border-zinc-800">
          <h3 className="text-lg font-bold">{isEdit ? 'Edit Project' : 'Create Project'}</h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800"><X className="h-4 w-4" /></button>
        </div>
        <div className="p-6 space-y-6">
          <section>
            <h4 className="text-xs font-semibold uppercase tracking-widest text-slate-400 mb-3">Project Details</h4>
            <div className="grid grid-cols-1 gap-3">
              <FormField label="Project Name *">
                <input value={form.name} onChange={e => set('name', e.target.value)} className={inputCls} placeholder="e.g. Website Redesign" />
              </FormField>
              <FormField label="Description">
                <textarea value={form.description} onChange={e => set('description', e.target.value)} rows={2} className={inputCls} placeholder="Brief project overview…" />
              </FormField>
              <div className="grid grid-cols-3 gap-3">
                <FormField label="Status">
                  <select value={form.status} onChange={e => set('status', e.target.value)} className={inputCls}>
                    {['active', 'on_hold', 'completed', 'archived', 'cancelled'].map(s => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}
                  </select>
                </FormField>
                <FormField label="Priority">
                  <select value={form.priority} onChange={e => set('priority', e.target.value)} className={inputCls}>
                    {['low', 'medium', 'high', 'critical'].map(p => <option key={p} value={p}>{p}</option>)}
                  </select>
                </FormField>
                <FormField label="Color">
                  <div className="flex items-center gap-2">
                    <input type="color" value={form.color} onChange={e => set('color', e.target.value)} className="h-10 w-14 rounded-lg cursor-pointer border border-slate-200 dark:border-zinc-700 p-0.5" />
                    <input value={form.color} onChange={e => set('color', e.target.value)} className={`${inputCls} flex-1`} />
                  </div>
                </FormField>
              </div>
              <FormField label="Tags (comma separated)">
                <input value={form.tags} onChange={e => set('tags', e.target.value)} className={inputCls} placeholder="Frontend, React, Q2" />
              </FormField>
            </div>
          </section>

          <section>
            <h4 className="text-xs font-semibold uppercase tracking-widest text-slate-400 mb-3">Client Information</h4>
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Client Name"><input value={form.client_name} onChange={e => set('client_name', e.target.value)} className={inputCls} /></FormField>
              <FormField label="Client Company"><input value={form.client_company} onChange={e => set('client_company', e.target.value)} className={inputCls} /></FormField>
              <FormField label="Client Email"><input type="email" value={form.client_email} onChange={e => set('client_email', e.target.value)} className={inputCls} /></FormField>
              <FormField label="Client Phone"><input value={form.client_phone} onChange={e => set('client_phone', e.target.value)} className={inputCls} /></FormField>
              <FormField label="Client Country"><input value={form.client_country} onChange={e => set('client_country', e.target.value)} className={inputCls} /></FormField>
              <FormField label="International Client?">
                <label className="flex items-center gap-2 mt-2 cursor-pointer">
                  <input type="checkbox" checked={form.is_international_client} onChange={e => set('is_international_client', e.target.checked)} className="rounded accent-indigo-600 h-4 w-4" />
                  <span className="text-sm">Yes, international client</span>
                </label>
              </FormField>
            </div>
          </section>

          <section>
            <h4 className="text-xs font-semibold uppercase tracking-widest text-slate-400 mb-3">Timeline &amp; Budget</h4>
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Start Date"><input type="date" value={form.start_date} onChange={e => set('start_date', e.target.value)} className={inputCls} /></FormField>
              <FormField label="Deadline"><input type="date" value={form.deadline} onChange={e => set('deadline', e.target.value)} className={inputCls} /></FormField>
              <FormField label="Estimated Hours"><input type="number" value={form.estimated_hours} onChange={e => set('estimated_hours', e.target.value)} className={inputCls} placeholder="160" /></FormField>
              <FormField label="Budget">
                <div className="flex gap-2">
                  <select value={form.budget_currency} onChange={e => set('budget_currency', e.target.value)} className={`${inputCls} w-20`}>
                    {['USD', 'EUR', 'GBP', 'INR', 'CAD', 'AUD'].map(c => <option key={c}>{c}</option>)}
                  </select>
                  <input type="number" value={form.budget} onChange={e => set('budget', e.target.value)} className={`${inputCls} flex-1`} placeholder="50000" />
                </div>
              </FormField>
            </div>
          </section>
        </div>
        <div className="sticky bottom-0 bg-white dark:bg-zinc-900 flex justify-end gap-3 p-6 border-t border-slate-100 dark:border-zinc-800">
          <button onClick={onClose} className="px-5 py-2 rounded-xl text-sm border border-slate-200 dark:border-zinc-700 hover:bg-slate-50 dark:hover:bg-zinc-800">Cancel</button>
          <button
            onClick={() => mutation.mutate(form)}
            disabled={mutation.isPending || !form.name.trim()}
            className="px-5 py-2 rounded-xl text-sm bg-indigo-600 text-white font-semibold hover:bg-indigo-700 disabled:opacity-60"
          >
            {mutation.isPending ? 'Saving…' : isEdit ? 'Update Project' : 'Create Project'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Approvals Tab ────────────────────────────────────────────────────────────

function ApprovalsTab({ api, queryClient, pendingUsers }: { api: any; queryClient: any; pendingUsers: UserRecord[] }) {
  const [approvalRole, setApprovalRole] = useState<Record<string, string>>({});
  const [approvalDept, setApprovalDept] = useState<Record<string, string>>({});

  const approveMutation = useMutation({
    mutationFn: async ({ id, role, department }: any) => api.post(`/users/${id}/approve`, { role, department: department || undefined }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin_users_pending'] }),
  });

  const rejectMutation = useMutation({
    mutationFn: async (id: string) => api.post(`/users/${id}/reject`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin_users_pending'] }),
  });

  if (pendingUsers.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-slate-400 animate-in fade-in">
        <div className="p-4 bg-emerald-100 dark:bg-emerald-900/30 rounded-full mb-4">
          <CheckCircle2 className="h-12 w-12 text-emerald-500" />
        </div>
        <h3 className="font-semibold text-slate-700 dark:text-white text-lg">All clear!</h3>
        <p className="text-sm mt-1">No pending user approvals.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3 animate-in fade-in duration-200">
      <p className="text-sm text-slate-600 dark:text-zinc-400">{pendingUsers.length} user{pendingUsers.length > 1 ? 's' : ''} awaiting access approval</p>
      {pendingUsers.map(user => (
        <div key={user.id} className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200 dark:border-zinc-800 p-4 flex items-center gap-4 hover:shadow-sm transition-shadow">
          <Avatar name={user.full_name} url={user.avatar_url} size="md" />
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-slate-900 dark:text-white">{user.full_name}</p>
            <p className="text-xs text-slate-500 dark:text-zinc-400">{user.email}</p>
            <p className="text-xs text-slate-400 mt-0.5">Registered {format(parseISO(user.created_at), 'MMM d, yyyy HH:mm')}</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <input
              placeholder="Department (opt.)"
              value={approvalDept[user.id] || ''}
              onChange={e => setApprovalDept(d => ({ ...d, [user.id]: e.target.value }))}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-xs w-32 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <select
              value={approvalRole[user.id] || 'employee'}
              onChange={e => setApprovalRole(r => ({ ...r, [user.id]: e.target.value }))}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="employee">Employee</option>
              <option value="project_manager">Manager</option>
              <option value="org_admin">Admin</option>
            </select>
            <button
              onClick={() => approveMutation.mutate({ id: user.id, role: approvalRole[user.id] || 'employee', department: approvalDept[user.id] })}
              disabled={approveMutation.isPending}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-60"
            >
              <Check className="h-3.5 w-3.5" /> Approve
            </button>
            <button
              onClick={() => { if (confirm(`Reject ${user.full_name}?`)) rejectMutation.mutate(user.id); }}
              disabled={rejectMutation.isPending}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300 text-xs font-semibold hover:bg-red-200 dark:hover:bg-red-900/50 disabled:opacity-60"
            >
              <Ban className="h-3.5 w-3.5" /> Reject
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Submissions Tab ──────────────────────────────────────────────────────────

function SubmissionsTab({ api, queryClient }: { api: any; queryClient: any }) {
  const [statusFilter, setStatusFilter] = useState('submitted');
  const [previewSubId, setPreviewSubId] = useState<string | null>(null);
  const [rejectModalSubId, setRejectModalSubId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [approveModalSubId, setApproveModalSubId] = useState<string | null>(null);

  const { data: submissions = [], isLoading } = useQuery<Submission[]>({
    queryKey: ['admin_submissions', statusFilter],
    queryFn: async () => (await api.get(`/admin/submissions?status=${statusFilter}`)).data,
  });

  const isPreviewLoading = false; // PDF previews are shown directly in iframe — no separate fetch needed

  const approveMutation = useMutation({
    mutationFn: async (id: string) => api.post(`/submissions/${id}/approve`),
    onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['admin_submissions'] });
        queryClient.invalidateQueries({ queryKey: ['my_submissions'] });
        setApproveModalSubId(null);
    },
  });

  const rejectMutation = useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) =>
      api.post(`/submissions/${id}/reject?rejection_reason=${encodeURIComponent(reason)}`),
    onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['admin_submissions'] });
        queryClient.invalidateQueries({ queryKey: ['my_submissions'] });
        setRejectModalSubId(null);
        setRejectReason('');
    },
  });

  if (isLoading) return <LoadingSpinner />;

  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      <div className="flex items-center gap-3">
        <select
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm"
        >
          <option value="">All</option>
          <option value="submitted">Pending Review</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
        </select>
        <span className="text-sm text-slate-500">{submissions.length} submissions</span>
      </div>

      <div className="space-y-3">
        {submissions.map(sub => (
          <div key={sub.id} className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200 dark:border-zinc-800 p-4 flex items-center gap-4">
            <Avatar name={sub.user_name} size="sm" />
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-slate-900 dark:text-white">{sub.user_name}</p>
              <p className="text-xs text-slate-500">{sub.user_email}</p>
              <p className="text-xs text-slate-400 mt-0.5">
                Week: {format(parseISO(sub.week_start_date), 'MMM d')} · Submitted {sub.submitted_at ? format(parseISO(sub.submitted_at), 'MMM d, HH:mm') : '—'}
              </p>
            </div>
            <span className={`text-xs px-2.5 py-1 rounded-full font-medium ring-1 ring-inset ${sub.status === 'approved' ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : sub.status === 'rejected' ? 'bg-red-50 text-red-700 ring-red-200' : 'bg-amber-50 text-amber-700 ring-amber-200'}`}>
              {sub.status}
            </span>
            {sub.status === 'submitted' && (
              <div className="flex gap-2">
                <button
                  onClick={() => setApproveModalSubId(sub.id)}
                  disabled={approveMutation.isPending}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 shadow-sm shadow-emerald-600/20 active:scale-95 transition-all"
                >
                  <Check className="h-3.5 w-3.5" /> Approve
                </button>
                <button
                  onClick={() => setRejectModalSubId(sub.id)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400 text-xs font-semibold hover:bg-red-200 dark:hover:bg-red-900/50 active:scale-95 transition-all"
                >
                  <XCircle className="h-3.5 w-3.5" /> Reject
                </button>
              </div>
            )}
            <button
               onClick={() => setPreviewSubId(sub.id)}
               className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 dark:bg-zinc-800 dark:text-zinc-300 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-zinc-700"
            >
               <Eye className="h-3.5 w-3.5" /> Preview
            </button>
            {sub.status === 'approved' && (sub as any).export_url && (
              <a
                href={`${import.meta.env.VITE_API_URL || 'http://localhost:8000'}${(sub as any).export_url}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 dark:bg-indigo-900/30 dark:border-indigo-800 dark:text-indigo-300 text-xs font-semibold hover:bg-indigo-100 transition-colors ml-2"
                title="Download Co-Signed Timesheet"
              >
                <Download className="h-3.5 w-3.5" /> PDF
              </a>
            )}
          </div>
        ))}
        {submissions.length === 0 && (
          <div className="text-center py-12 text-slate-400">
            <ClipboardList className="h-12 w-12 mx-auto mb-3 opacity-30" />
            <p className="font-medium">No submissions found</p>
          </div>
        )}
      </div>

      {previewSubId && (() => {
        const previewSub = submissions.find((s: any) => s.id === previewSubId);
        const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000';

        // Priority: approved co-signed PDF → submitted branded PDF → nothing
        const pdfUrl = previewSub?.export_url
          ? `${API_BASE}${previewSub.export_url}`
          : previewSub?.submitted_pdf_url
          ? `${API_BASE}${previewSub.submitted_pdf_url}`
          : null;

        const isApproved  = previewSub?.status === 'approved';
        const isSubmitted = previewSub?.status === 'submitted';

        const badgeEl = isApproved
          ? <span className="text-xs font-semibold px-2 py-0.5 bg-emerald-100 text-emerald-700 rounded-full">✓ Co-Signed PDF</span>
          : isSubmitted && pdfUrl
          ? <span className="text-xs font-semibold px-2 py-0.5 bg-indigo-100 text-indigo-700 rounded-full">Submitted PDF</span>
          : null;

        return (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
            <div className="bg-white dark:bg-zinc-900 rounded-3xl shadow-2xl w-full max-w-5xl overflow-hidden animate-in zoom-in-95 max-h-[95vh] flex flex-col">

              {/* Modal Header */}
              <div className="px-6 py-4 border-b border-slate-100 dark:border-zinc-800 flex items-center justify-between shrink-0">
                <div>
                  <h3 className="font-bold text-lg text-slate-900 dark:text-white flex items-center gap-2">
                    <Eye className="h-5 w-5 text-indigo-500" />
                    Timesheet Preview
                    {badgeEl}
                  </h3>
                  <p className="text-sm text-slate-500 mt-0.5">
                    {previewSub?.user_name} &bull; Week of {previewSub?.week_start_date}
                    {isApproved && <span className="ml-2 text-emerald-600 font-semibold">✓ Approved</span>}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {pdfUrl && (
                    <a
                      href={pdfUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      download
                      className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700"
                    >
                      <Download className="h-4 w-4" />
                      {isApproved ? 'Download Co-Signed' : 'Download PDF'}
                    </a>
                  )}
                  <button onClick={() => setPreviewSubId(null)} className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-500"><X className="h-5 w-5" /></button>
                </div>
              </div>

              {/* Modal Body */}
              <div className="flex-1 overflow-hidden">
                {pdfUrl ? (
                  // ── Show the branded PDF (submitted or co-signed) in an iframe ──
                  <iframe
                    key={pdfUrl}
                    src={pdfUrl}
                    className="w-full h-full min-h-[72vh]"
                    title="Timesheet PDF"
                    style={{ border: 'none' }}
                  />
                ) : (
                  // ── No PDF yet — show loading or message ──
                  <div className="flex flex-col items-center justify-center h-full min-h-[40vh] gap-4 text-slate-400">
                    {isPreviewLoading ? (
                      <LoadingSpinner />
                    ) : (
                      <>
                        <FileText className="h-12 w-12 text-slate-300" />
                        <p className="text-sm font-medium">PDF not yet available.</p>
                        <p className="text-xs text-slate-400 max-w-xs text-center">
                          The branded timesheet PDF is generated automatically when the employee submits. It will appear here after submission.
                        </p>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              <div className="px-6 py-3 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between shrink-0">
                {isSubmitted && !isApproved && (
                  <p className="text-xs text-slate-400 italic">
                    💡 Approve to generate the co-signed PDF with your signature added.
                  </p>
                )}
                {isApproved && (
                  <p className="text-xs text-emerald-600 font-medium">
                    ✓ Co-signed PDF includes both employee & manager signatures.
                  </p>
                )}
                <button onClick={() => setPreviewSubId(null)} className="ml-auto px-5 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 text-sm font-medium hover:bg-slate-50 dark:hover:bg-zinc-800">
                  Close
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── Approve Modal ── */}
      {approveModalSubId && (() => {
        const sub = submissions.find((s: any) => s.id === approveModalSubId);
        return (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-emerald-950/40 dark:bg-black/60 backdrop-blur-md animate-in fade-in duration-300" onClick={() => !approveMutation.isPending && setApproveModalSubId(null)} />
            <div className="relative bg-white dark:bg-zinc-900 rounded-3xl shadow-2xl w-full max-w-sm overflow-hidden animate-in slide-in-from-bottom-8 zoom-in-95 duration-500 p-8 flex flex-col items-center text-center border border-emerald-100 dark:border-emerald-900/50">
              <div className="w-20 h-20 bg-emerald-50 dark:bg-emerald-500/10 rounded-full flex items-center justify-center mb-6 relative">
                <div className="absolute inset-0 bg-emerald-400/20 rounded-full animate-ping" />
                <Check className="h-10 w-10 text-emerald-600 dark:text-emerald-400 relative z-10" />
              </div>
              <h2 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight mb-2">Approve Timesheet?</h2>
              <p className="text-slate-500 dark:text-zinc-400 text-sm mb-6 font-medium">
                You are about to approve <span className="text-slate-800 dark:text-white font-bold">{sub?.user_name}</span>'s timesheet for the week of <span className="font-bold">{sub?.week_start_date ? format(parseISO(sub.week_start_date), 'MMM d') : ''}</span>. This will generate a co-signed PDF document.
              </p>
              <div className="flex gap-3 w-full">
                <button 
                  onClick={() => setApproveModalSubId(null)}
                  disabled={approveMutation.isPending}
                  className="flex-1 px-4 py-3 rounded-2xl border-2 border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 font-bold hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors"
                >
                  Cancel
                </button>
                <button
                  disabled={approveMutation.isPending}
                  onClick={() => approveMutation.mutate(approveModalSubId)}
                  className="flex-1 px-4 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-lg shadow-emerald-600/30 transition-all active:scale-95 flex items-center justify-center gap-2"
                >
                  {approveMutation.isPending ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Confirm'}
                </button>
              </div>
            </div>
          </div>
        )
      })()}

      {/* ── Reject Modal ── */}
      {rejectModalSubId && (() => {
        const sub = submissions.find((s: any) => s.id === rejectModalSubId);
        return (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-red-950/40 dark:bg-black/60 backdrop-blur-md animate-in fade-in duration-300" onClick={() => !rejectMutation.isPending && setRejectModalSubId(null)} />
            <div className="relative bg-white dark:bg-zinc-900 rounded-3xl shadow-2xl w-full max-w-sm overflow-hidden animate-in slide-in-from-bottom-8 zoom-in-95 duration-500 p-8 flex flex-col items-center text-center border border-red-100 dark:border-red-900/50">
              <div className="w-16 h-16 bg-red-50 dark:bg-red-500/10 rounded-full flex items-center justify-center mb-5 relative">
                <XCircle className="h-8 w-8 text-red-600 dark:text-red-400 relative z-10" />
              </div>
              <h2 className="text-xl font-extrabold text-slate-900 dark:text-white tracking-tight mb-2">Reject Timesheet</h2>
              <p className="text-slate-500 dark:text-zinc-400 text-sm mb-5 font-medium leading-relaxed">
                Provide a reason for rejecting <span className="text-slate-800 dark:text-white font-bold">{sub?.user_name}</span>'s submission so they can correct it.
              </p>
              
              <div className="w-full text-left mb-6">
                <label className="text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1.5 block">Rejection Reason *</label>
                <textarea 
                  autoFocus
                  placeholder="e.g., Missing hours for Wednesday's client meeting..."
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-all resize-none h-24"
                />
              </div>

              <div className="flex gap-3 w-full">
                <button 
                  onClick={() => setRejectModalSubId(null)}
                  disabled={rejectMutation.isPending}
                  className="flex-1 px-4 py-3 rounded-2xl border-2 border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 font-bold hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors"
                >
                  Cancel
                </button>
                <button
                  disabled={rejectMutation.isPending || rejectReason.trim() === ''}
                  onClick={() => rejectMutation.mutate({ id: rejectModalSubId, reason: rejectReason.trim() })}
                  className="flex-1 px-4 py-3 rounded-2xl bg-red-600 hover:bg-red-700 text-white font-bold shadow-lg shadow-red-600/30 transition-all active:scale-95 flex items-center justify-center gap-2 disabled:opacity-50 disabled:active:scale-100 disabled:shadow-none"
                >
                  {rejectMutation.isPending ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Reject'}
                </button>
              </div>
            </div>
          </div>
        )
      })()}
    </div>
  );
}

// ─── Branding Tab ─────────────────────────────────────────────────────────────

function BrandingTab({ api, queryClient }: { api: any; queryClient: any }) {
  const { data: settings, isLoading } = useQuery<OrgSettings>({
    queryKey: ['org_settings'],
    queryFn: async () => (await api.get('/settings/')).data,
  });
  const { fetchSettings } = useSettings();

  const [form, setForm] = useState<Partial<OrgSettings>>({});
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const set = (k: string, v: any) => setForm(f => ({ ...f, [k]: v }));

  const saveMutation = useMutation({
    mutationFn: async (data: any) => (await api.patch('/settings/', data)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['org_settings'] });
      fetchSettings();
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    },
  });

  const logoMutation = useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData();
      fd.append('file', file);
      return (await api.post('/settings/logo', fd, { headers: { 'Content-Type': 'multipart/form-data' } })).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['org_settings'] });
      setLogoPreview(null);
      fetchSettings();
    },
  });

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoPreview(URL.createObjectURL(file));
    logoMutation.mutate(file);
  };

  const merged = { ...settings, ...form };
  const logoUrl = logoPreview || (merged.org_logo_url ? STORAGE_URL + merged.org_logo_url : null);

  // Build formatted address for preview
  const addrParts = [
    merged.org_address_line1,
    merged.org_address_line2,
    [merged.org_city, merged.org_state, merged.org_postal_code].filter(Boolean).join(', '),
    merged.org_country,
  ].filter(Boolean);

  if (isLoading) return <LoadingSpinner />;

  return (
    <div className="animate-in fade-in duration-200">
      {/* Hero Header */}
      <div className="relative mb-6 rounded-2xl overflow-hidden bg-gradient-to-br from-indigo-600 via-violet-600 to-purple-700 p-6 shadow-xl">
        <div className="absolute inset-0 opacity-10" style={{ backgroundImage: 'radial-gradient(circle at 20% 80%, white 1px, transparent 1px), radial-gradient(circle at 80% 20%, white 1px, transparent 1px)', backgroundSize: '40px 40px' }} />
        <div className="relative flex items-center gap-5">
          {/* Logo Upload Zone */}
          <div
            className="relative group cursor-pointer"
            onClick={() => logoInputRef.current?.click()}
          >
            <div className="h-20 w-20 rounded-2xl border-4 border-white/30 bg-white/20 backdrop-blur flex items-center justify-center overflow-hidden shadow-2xl ring-2 ring-white/20 transition-all group-hover:ring-white/60">
              {logoUrl
                ? <img src={logoUrl} alt="Logo" className="h-full w-full object-contain p-1" />
                : <Building2 className="h-10 w-10 text-white/60" />
              }
            </div>
            <div className="absolute inset-0 flex items-center justify-center bg-black/40 rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity">
              <Upload className="h-5 w-5 text-white" />
            </div>
            {logoMutation.isPending && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/40 rounded-2xl">
                <RefreshCw className="h-5 w-5 text-white animate-spin" />
              </div>
            )}
          </div>
          <div className="flex-1">
            <p className="text-white/60 text-xs font-semibold uppercase tracking-widest mb-1">Organisation Profile</p>
            <h2 className="text-2xl font-black text-white">{merged.org_name || 'Your Company Name'}</h2>
            <p className="text-white/70 text-sm mt-1">{addrParts[0] || 'Complete your company details below'}</p>
          </div>
          <div className="text-right hidden md:block">
            {merged.org_website && (
              <p className="text-white/80 text-xs flex items-center gap-1.5 justify-end mb-1">
                <Globe className="h-3.5 w-3.5" /> {merged.org_website}
              </p>
            )}
            {merged.org_email && (
              <p className="text-white/80 text-xs mb-1">{merged.org_email}</p>
            )}
            {merged.org_tax_id && (
              <p className="text-white/60 text-xs">Tax ID: {merged.org_tax_id}</p>
            )}
          </div>
        </div>
        <input ref={logoInputRef} type="file" accept="image/*" onChange={handleLogoChange} className="hidden" />
        <p className="relative text-white/40 text-[10px] mt-3">Click the logo to upload a new one. Recommended: transparent PNG, min 200×200px</p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Main Form */}
        <div className="xl:col-span-2 space-y-5">

          {/* Identity */}
          <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200 dark:border-zinc-800 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/60 flex items-center gap-2">
              <Building2 className="h-4 w-4 text-indigo-500" />
              <h3 className="text-sm font-bold text-slate-800 dark:text-white">Business Identity</h3>
            </div>
            <div className="p-5 space-y-4">
              <FormField label="Organisation Name">
                <input value={merged.org_name || ''} onChange={e => set('org_name', e.target.value)} className={inputCls} placeholder="e.g. Acme Solutions Pvt. Ltd." />
              </FormField>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField label="Business Email">
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs">@</span>
                    <input type="email" value={merged.org_email || ''} onChange={e => set('org_email', e.target.value)} className={`${inputCls} pl-7`} placeholder="contact@company.com" />
                  </div>
                </FormField>
                <FormField label="Phone Number">
                  <input value={merged.org_phone || ''} onChange={e => set('org_phone', e.target.value)} className={inputCls} placeholder="+91 99000 00000" />
                </FormField>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField label="Website">
                  <div className="relative">
                    <Globe className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                    <input value={merged.org_website || ''} onChange={e => set('org_website', e.target.value)} className={`${inputCls} pl-8`} placeholder="https://company.com" />
                  </div>
                </FormField>
                <FormField label="Tax / GST / VAT ID">
                  <input value={merged.org_tax_id || ''} onChange={e => set('org_tax_id', e.target.value)} className={inputCls} placeholder="EIN / GSTIN / VAT number" />
                </FormField>
              </div>
            </div>
          </div>

          {/* Address */}
          <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200 dark:border-zinc-800 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/60 flex items-center gap-2">
              <MapPin className="h-4 w-4 text-indigo-500" />
              <h3 className="text-sm font-bold text-slate-800 dark:text-white">Registered Address</h3>
            </div>
            <div className="p-5 space-y-4">
              <FormField label="Street Address Line 1">
                <input value={merged.org_address_line1 || ''} onChange={e => set('org_address_line1', e.target.value)} className={inputCls} placeholder="123 Business Park, Tech Hub Road" />
              </FormField>
              <FormField label="Street Address Line 2">
                <input value={merged.org_address_line2 || ''} onChange={e => set('org_address_line2', e.target.value)} className={inputCls} placeholder="Floor 5, Tower B (optional)" />
              </FormField>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <FormField label="City"><input value={merged.org_city || ''} onChange={e => set('org_city', e.target.value)} className={inputCls} placeholder="Bangalore" /></FormField>
                <FormField label="State / Province"><input value={merged.org_state || ''} onChange={e => set('org_state', e.target.value)} className={inputCls} placeholder="Karnataka" /></FormField>
                <FormField label="Postal Code"><input value={merged.org_postal_code || ''} onChange={e => set('org_postal_code', e.target.value)} className={inputCls} placeholder="560001" /></FormField>
              </div>
              <FormField label="Country"><input value={merged.org_country || ''} onChange={e => set('org_country', e.target.value)} className={inputCls} placeholder="India" /></FormField>
            </div>
          </div>

          {/* Save Button */}
          <div className="flex items-center justify-end gap-3 pb-4">
            {saveSuccess && (
              <span className="flex items-center gap-1.5 text-sm text-emerald-600 font-medium animate-in fade-in">
                <CheckCircle2 className="h-4 w-4" /> Organisation details saved!
              </span>
            )}
            <button
              onClick={() => saveMutation.mutate(form)}
              disabled={saveMutation.isPending || Object.keys(form).length === 0}
              className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-indigo-600 text-white font-semibold text-sm hover:bg-indigo-700 disabled:opacity-60 shadow-sm transition-all"
            >
              {saveMutation.isPending ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              {saveMutation.isPending ? 'Saving…' : 'Save Organisation Profile'}
            </button>
          </div>
        </div>

        {/* Sidebar preview */}
        <div className="space-y-4">
          {/* Profile Card Preview */}
          <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200 dark:border-zinc-800 overflow-hidden shadow-sm">
            <div className="px-5 py-3 border-b border-slate-100 dark:border-zinc-800">
              <p className="text-xs font-bold uppercase tracking-widest text-slate-400">Letterhead Preview</p>
            </div>
            <div className="p-5">
              <div className="flex items-start gap-3 mb-4">
                <div className="h-12 w-12 rounded-xl border border-slate-100 flex items-center justify-center bg-slate-50 shrink-0 overflow-hidden">
                  {logoUrl
                    ? <img src={logoUrl} alt="Logo" className="h-full w-full object-contain p-0.5" />
                    : <Building2 className="h-6 w-6 text-slate-400" />
                  }
                </div>
                <div className="min-w-0">
                  <p className="font-black text-slate-900 dark:text-white text-sm leading-tight">{merged.org_name || 'Organisation Name'}</p>
                  {merged.org_tax_id && <p className="text-[10px] text-indigo-600 font-semibold mt-0.5">Tax ID: {merged.org_tax_id}</p>}
                </div>
              </div>

              <div className="space-y-1.5 text-[11px] text-slate-600 dark:text-zinc-400">
                {addrParts.map((l, i) => (
                  <div key={i} className="flex items-start gap-1.5">
                    {i === 0 && <MapPin className="h-3 w-3 text-slate-400 mt-0.5 shrink-0" />}
                    {i > 0 && <span className="h-3 w-3 shrink-0" />}
                    <span>{l}</span>
                  </div>
                ))}
              </div>

              <div className="mt-3 pt-3 border-t border-slate-100 dark:border-zinc-800 space-y-1 text-[11px]">
                {merged.org_email && (
                  <p className="text-slate-600 dark:text-zinc-400 flex items-center gap-1.5">
                    <span className="text-indigo-500 font-mono">@</span> {merged.org_email}
                  </p>
                )}
                {merged.org_phone && (
                  <p className="text-slate-600 dark:text-zinc-400 flex items-center gap-1.5">
                    <Activity className="h-3 w-3 text-indigo-400" /> {merged.org_phone}
                  </p>
                )}
                {merged.org_website && (
                  <p className="text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5">
                    <Globe className="h-3 w-3" /> {merged.org_website}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Info Card */}
          <div className="bg-indigo-50 dark:bg-indigo-900/20 rounded-2xl border border-indigo-100 dark:border-indigo-800 p-4">
            <div className="flex items-start gap-2">
              <Activity className="h-4 w-4 text-indigo-600 mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-bold text-indigo-800 dark:text-indigo-300">Used across the platform</p>
                <p className="text-xs text-indigo-600 dark:text-indigo-400 mt-1">Your logo and organisation details appear on all exported PDF timesheets, approval documents, and email notifications.</p>
              </div>
            </div>
          </div>

          {/* Upload tip */}
          <div className="bg-amber-50 dark:bg-amber-900/20 rounded-2xl border border-amber-100 dark:border-amber-800 p-4">
            <div className="flex items-start gap-2">
              <ImageIcon className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-bold text-amber-800 dark:text-amber-300">Logo Tip</p>
                <p className="text-xs text-amber-700 dark:text-amber-400 mt-1">Use a transparent PNG on a white/light background for best results on documents. Click the hero logo above to upload.</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Timesheet Template Tab ───────────────────────────────────────────────────

const DEFAULT_COLUMNS = [
  { key: 'date', label: 'Date', visible: true },
  { key: 'project', label: 'Project', visible: true },
  { key: 'task', label: 'Task', visible: true },
  { key: 'hours', label: 'Hours', visible: true },
  { key: 'billable', label: 'Billable', visible: false },
  { key: 'description', label: 'Description', visible: true },
  { key: 'notes', label: 'Notes', visible: false },
];

const PREVIEW_ROWS_DATA = [
  { project: 'Website Redesign', task: 'UI Development', description: 'Header & hero section', hours: '4.0', billable: 'Yes', notes: '' },
  { project: 'Mobile App', task: 'API Integration', description: 'OAuth flow implementation', hours: '3.5', billable: 'Yes', notes: 'Reviewed with team' },
  { project: 'Website Redesign', task: 'Client Review', description: 'Stakeholder call', hours: '2.0', billable: 'Yes', notes: '' },
  { project: 'Internal', task: 'Sprint Planning', description: 'Q2 roadmap session', hours: '1.5', billable: 'No', notes: 'Doc updated' },
  { project: 'Mobile App', task: 'QA Testing', description: 'Edge-case validation pass', hours: '2.0', billable: 'Yes', notes: '' },
];

function hexToRgb(hex: string): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `${r},${g},${b}`;
}

function TimesheetTemplateTab({ api, queryClient }: { api: any; queryClient: any }) {
  const { data: settings, isLoading } = useQuery<OrgSettings>({
    queryKey: ['org_settings'],
    queryFn: async () => (await api.get('/settings/')).data,
  });
  const { fetchSettings } = useSettings();

  const [headerNote, setHeaderNote] = useState('');
  const [footerNote, setFooterNote] = useState('');
  const [columns, setColumns] = useState(DEFAULT_COLUMNS);
  const [signatoryLabel, setSignatoryLabel] = useState('Employee Signature');
  const [approverLabel, setApproverLabel] = useState('Manager Approval');
  const [accentColor, setAccentColor] = useState('#4f46e5');
  const [initialized, setInitialized] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  if (settings && !initialized) {
    setHeaderNote(settings.timesheet_header_note || '');
    setFooterNote(settings.timesheet_footer_note || '');
    if (settings.timesheet_columns_json) {
      try {
        const parsed = JSON.parse(settings.timesheet_columns_json);
        if (parsed.columns) {
          setColumns(parsed.columns);
          setSignatoryLabel(parsed.signatoryLabel || 'Employee Signature');
          setApproverLabel(parsed.approverLabel || 'Manager Approval');
          if (parsed.accentColor) setAccentColor(parsed.accentColor);
        } else if (Array.isArray(parsed)) {
          setColumns(parsed);
        }
      } catch { /* ignore */ }
    }
    setInitialized(true);
  }

  const saveMutation = useMutation({
    mutationFn: async () => api.patch('/settings/', {
      timesheet_header_note: headerNote,
      timesheet_footer_note: footerNote,
      timesheet_columns_json: JSON.stringify({ columns, signatoryLabel, approverLabel, accentColor }),
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['org_settings'] });
      fetchSettings();
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    },
  });

  const toggleColumn = (key: string) => setColumns(cols => cols.map(c => c.key === key ? { ...c, visible: !c.visible } : c));
  const updateLabel = (key: string, label: string) => setColumns(cols => cols.map(c => c.key === key ? { ...c, label } : c));

  const org = settings;
  const logoUrl = org?.org_logo_url ? STORAGE_URL + org.org_logo_url : null;
  const visibleCols = columns.filter(c => c.visible);

  const weekStartDate = startOfWeek(new Date(), { weekStartsOn: 1 });
  const weekEndDate = addDays(weekStartDate, 4);
  const PREVIEW_ROWS = PREVIEW_ROWS_DATA.map((r, i) => ({
    ...r,
    date: format(addDays(weekStartDate, i), 'EEE dd MMM'),
  }));
  const todayStr = format(new Date(), 'dd MMM yyyy');
  const totalHours = PREVIEW_ROWS.reduce((s, r) => s + parseFloat(r.hours), 0);
  const billableHours = PREVIEW_ROWS.filter(r => r.billable === 'Yes').reduce((s, r) => s + parseFloat(r.hours), 0);
  const utilPct = Math.round((totalHours / 40) * 100);
  const rgb = hexToRgb(accentColor);

  const PRESET_COLORS = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#1e293b'];

  if (isLoading) return <LoadingSpinner />;

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Page Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Timesheet Export Template</h2>
          <p className="text-sm text-slate-500 dark:text-zinc-400 mt-0.5">
            Design the official branded PDF layout used across all employee & manager timesheet exports.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {saveSuccess && (
            <span className="flex items-center gap-1.5 text-sm text-emerald-600 font-medium animate-in fade-in">
              <CheckCircle2 className="h-4 w-4" /> Saved & applied to all exports!
            </span>
          )}
          <button
            onClick={() => saveMutation.mutate()}
            disabled={saveMutation.isPending}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 text-white font-semibold text-sm hover:bg-indigo-700 disabled:opacity-60 shadow-sm shadow-indigo-100 dark:shadow-none transition-all"
          >
            {saveMutation.isPending ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            {saveMutation.isPending ? 'Saving…' : 'Save Template'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[380px,1fr] gap-7 items-start">
        {/* ── LEFT: Controls ── */}
        <div className="space-y-4">

          {/* Column Config */}
          <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200 dark:border-zinc-800 p-5 shadow-sm">
            <h3 className="text-sm font-semibold text-slate-800 dark:text-white mb-1 flex items-center gap-2">
              <FileText className="h-4 w-4 text-indigo-500" /> Visible Columns
            </h3>
            <p className="text-xs text-slate-400 mb-3">Toggle and rename PDF table headers.</p>
            <div className="space-y-2">
              {columns.map(col => (
                <div key={col.key} className={`flex items-center gap-3 p-2.5 rounded-xl transition-all duration-100 ${col.visible ? 'bg-indigo-50/70 dark:bg-indigo-950/25' : 'bg-slate-50 dark:bg-zinc-800/40'}`}>
                  <button
                    onClick={() => toggleColumn(col.key)}
                    className={`shrink-0 h-5 w-5 rounded-md flex items-center justify-center border-2 transition-all ${col.visible ? 'border-indigo-600' : 'bg-white dark:bg-zinc-800 border-slate-300 dark:border-zinc-600'}`}
                    style={col.visible ? { background: accentColor, borderColor: accentColor } : undefined}
                  >
                    {col.visible && <Check className="h-3 w-3 text-white" />}
                  </button>
                  <input
                    value={col.label}
                    onChange={e => updateLabel(col.key, e.target.value)}
                    className={`flex-1 px-2.5 py-1.5 rounded-lg border text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors ${
                      col.visible
                        ? 'border-indigo-200 dark:border-indigo-800 bg-white dark:bg-zinc-800 text-slate-800 dark:text-white font-medium'
                        : 'border-slate-200 dark:border-zinc-700 bg-white/50 dark:bg-zinc-900 text-slate-400'
                    }`}
                  />
                  <code className={`text-[9px] font-mono px-1.5 py-0.5 rounded ${col.visible ? 'text-indigo-500 bg-indigo-50 dark:bg-indigo-950' : 'text-slate-300 bg-slate-100 dark:bg-zinc-800 dark:text-zinc-600'}`}>
                    {col.key}
                  </code>
                </div>
              ))}
            </div>
          </div>

          {/* Brand Color */}
          <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200 dark:border-zinc-800 p-5 shadow-sm">
            <h3 className="text-sm font-semibold text-slate-800 dark:text-white mb-1 flex items-center gap-2">
              <Activity className="h-4 w-4 text-indigo-500" /> Brand Accent Color
            </h3>
            <p className="text-xs text-slate-400 mb-3">Colors the PDF header bar, table header & footer.</p>
            <div className="flex items-center gap-3 flex-wrap">
              <input type="color" value={accentColor} onChange={e => setAccentColor(e.target.value)}
                className="h-10 w-12 rounded-xl border-2 border-slate-200 dark:border-zinc-700 cursor-pointer p-0.5 bg-white dark:bg-zinc-800" />
              <div className="flex gap-2 flex-wrap">
                {PRESET_COLORS.map(c => (
                  <button key={c} onClick={() => setAccentColor(c)} title={c}
                    style={{ background: c, boxShadow: accentColor === c ? `0 0 0 3px white, 0 0 0 5px ${c}` : undefined }}
                    className="h-7 w-7 rounded-lg transition-all hover:scale-110" />
                ))}
              </div>
            </div>
          </div>

          {/* Document Notes */}
          <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200 dark:border-zinc-800 p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-semibold text-slate-800 dark:text-white">Document Notes</h3>
            <FormField label="Header Notice">
              <textarea value={headerNote} onChange={e => setHeaderNote(e.target.value)} rows={2}
                placeholder="e.g. Submit by Friday 5PM for payroll processing…" className={`${inputCls} resize-none`} />
            </FormField>
            <FormField label="Footer / Disclaimer">
              <textarea value={footerNote} onChange={e => setFooterNote(e.target.value)} rows={2}
                placeholder="e.g. This document is confidential and for internal use only…" className={`${inputCls} resize-none`} />
            </FormField>
          </div>

          {/* Signature Labels */}
          <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200 dark:border-zinc-800 p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-semibold text-slate-800 dark:text-white flex items-center gap-2">
              <Pencil className="h-4 w-4 text-indigo-500" /> Signature Labels
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Employee Label">
                <input value={signatoryLabel} onChange={e => setSignatoryLabel(e.target.value)} className={inputCls} />
              </FormField>
              <FormField label="Approver Label">
                <input value={approverLabel} onChange={e => setApproverLabel(e.target.value)} className={inputCls} />
              </FormField>
            </div>
            <div className="rounded-xl p-3 text-xs flex items-start gap-2" style={{ background: `rgba(${rgb},0.07)`, color: accentColor }}>
              <Activity className="h-3.5 w-3.5 mt-0.5 shrink-0" />
              <span>Employees set their <strong>signature text</strong> in Profile Settings. On approved timesheets, the manager's name and signature are automatically embedded by the system.</span>
            </div>
          </div>
        </div>

        {/* ── RIGHT: Live Preview ── */}
        <div className="sticky top-6">
          <div className="flex items-center justify-between mb-3">
            <p className="text-xs font-semibold uppercase tracking-widest text-slate-400">Live Preview</p>
            <span className="text-[10px] text-slate-400 bg-slate-100 dark:bg-zinc-800 dark:text-zinc-500 px-2.5 py-1 rounded-full">
              Reflects your org branding & column config
            </span>
          </div>

          <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 overflow-hidden text-slate-800 ring-1 ring-black/5">

            {/* ── ACCENT HEADER ── */}
            <div className="px-8 py-6" style={{ background: `linear-gradient(135deg, ${accentColor} 0%, ${accentColor}cc 100%)` }}>
              <div className="flex items-start justify-between gap-6">
                {/* Logo + Company Info */}
                <div className="flex items-start gap-5">
                  <div className="shrink-0 rounded-2xl bg-white/15 backdrop-blur border border-white/25 shadow-xl p-2 h-24 w-24 flex items-center justify-center">
                    {logoUrl
                      ? <img src={logoUrl} alt="Logo" className="h-full w-full object-contain rounded-xl" />
                      : <Building2 className="h-10 w-10 text-white/70" />}
                  </div>
                  <div className="text-white pt-1">
                    <p className="font-black text-2xl leading-none tracking-tight">{org?.org_name || 'Your Company Name'}</p>
                    {(org?.org_address_line1 || org?.org_city) && (
                      <p className="text-white/65 text-xs mt-2 leading-relaxed">
                        {[org?.org_address_line1, org?.org_city, org?.org_state, org?.org_country].filter(Boolean).join(', ')}
                      </p>
                    )}
                    {org?.org_email && <p className="text-white/55 text-xs mt-1">{org.org_email}</p>}
                    {org?.org_phone && <p className="text-white/55 text-xs">{org.org_phone}</p>}
                    {org?.org_website && <p className="text-white/45 text-[10px] mt-0.5">{org.org_website}</p>}
                  </div>
                </div>

                {/* Document Title */}
                <div className="text-right shrink-0">
                  <div className="inline-block bg-white/10 border border-white/20 rounded-2xl px-5 py-4 backdrop-blur-sm">
                    <p className="text-4xl font-black text-white tracking-[0.15em] uppercase">Timesheet</p>
                    <div className="h-px bg-white/25 my-2.5 rounded-full" />
                    <p className="text-white/60 text-[10px] font-semibold uppercase tracking-[0.2em]">Official Weekly Report</p>
                    <p className="text-white/90 text-[11px] font-medium mt-1.5">
                      {format(weekStartDate, 'dd MMM')} – {format(weekEndDate, 'dd MMM yyyy')}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* ── EMPLOYEE INFO + STATS ── */}
            <div className="grid grid-cols-2 border-b border-slate-100" style={{ background: `rgba(${rgb},0.03)` }}>
              <div className="px-8 py-4 border-r border-slate-100">
                <p className="text-[9px] font-bold uppercase tracking-[0.2em] mb-2" style={{ color: accentColor }}>Employee Details</p>
                <p className="font-bold text-slate-900 text-base">Jane Smith</p>
                <p className="text-xs text-slate-500 mt-0.5">Senior Developer · Engineering</p>
                <p className="text-xs text-slate-400 mt-1 font-mono">EMP-001</p>
              </div>
              <div className="px-8 py-4 flex items-center justify-end gap-3">
                {[
                  { label: 'Total Hours', value: `${totalHours.toFixed(1)}h`, icon: '⏱' },
                  { label: 'Billable', value: `${billableHours.toFixed(1)}h`, icon: '💼' },
                  { label: 'Utilisation', value: `${utilPct}%`, icon: '📈' },
                ].map(stat => (
                  <div key={stat.label} className="text-center px-3 py-2.5 rounded-xl border" style={{ borderColor: `rgba(${rgb},0.15)`, background: `rgba(${rgb},0.06)` }}>
                    <p className="text-xs opacity-70">{stat.icon}</p>
                    <p className="font-black text-lg leading-none mt-1" style={{ color: accentColor }}>{stat.value}</p>
                    <p className="text-[9px] text-slate-400 mt-1 uppercase tracking-wider whitespace-nowrap">{stat.label}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* ── HEADER NOTE ── */}
            {headerNote && (
              <div className="mx-8 mt-4 px-4 py-2.5 rounded-xl text-xs text-amber-800 bg-amber-50 border border-amber-200 flex items-start gap-2">
                <span className="text-amber-500 mt-0.5 shrink-0">⚠</span>
                <span>{headerNote}</span>
              </div>
            )}

            {/* ── ENTRIES TABLE ── */}
            <div className="mx-8 mt-4 rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <table className="w-full text-xs">
                <thead>
                  <tr style={{ background: accentColor }}>
                    {visibleCols.map((col, i) => (
                      <th key={col.key}
                        className={`px-4 py-3 text-left font-semibold text-white whitespace-nowrap ${i === 0 ? 'rounded-tl-xl' : ''} ${i === visibleCols.length - 1 ? 'rounded-tr-xl' : ''}`}>
                        {col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {PREVIEW_ROWS.map((row, i) => (
                    <tr key={i} className={`border-t border-slate-100 ${i % 2 === 0 ? 'bg-white' : ''}`}
                      style={i % 2 !== 0 ? { background: `rgba(${rgb},0.025)` } : undefined}>
                      {visibleCols.map(col => (
                        <td key={col.key} className={`px-4 py-2.5 whitespace-nowrap ${col.key === 'hours' ? 'font-bold' : 'text-slate-600'}`}
                          style={col.key === 'hours' ? { color: accentColor } : undefined}>
                          {(row as any)[col.key] ?? ''}
                        </td>
                      ))}
                    </tr>
                  ))}
                  {/* Total row */}
                  <tr className="border-t-2 border-slate-200" style={{ background: `rgba(${rgb},0.07)` }}>
                    {visibleCols.map((col, i) => (
                      <td key={col.key} className="px-4 py-2.5 text-xs font-bold">
                        {col.key === 'hours'
                          ? <span style={{ color: accentColor }}>{totalHours.toFixed(1)}h</span>
                          : i === 0 ? <span className="text-slate-500 uppercase tracking-widest text-[9px]">Weekly Total</span> : ''}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>

            {/* ── FOOTER NOTE ── */}
            {footerNote && (
              <div className="mx-8 mt-3 px-4 py-2.5 text-[10px] text-slate-500 bg-slate-50 border border-slate-100 rounded-xl italic">
                {footerNote}
              </div>
            )}

            {/* ── SIGNATURE BLOCKS ── */}
            <div className="mx-8 mt-6 mb-2 grid grid-cols-2 gap-4">
              {/* Employee */}
              <div className="rounded-2xl border-2 p-5 relative" style={{ borderColor: `rgba(${rgb},0.25)`, background: `rgba(${rgb},0.025)` }}>
                <p className="text-[9px] font-bold uppercase tracking-[0.2em] mb-4" style={{ color: accentColor }}>{signatoryLabel}</p>
                <div className="h-12 flex items-end mb-3">
                  <p className="text-xl font-mono italic" style={{ color: accentColor, opacity: 0.45 }}>Jane Smith</p>
                </div>
                <div className="h-px rounded-full" style={{ background: `rgba(${rgb},0.35)` }} />
                <div className="flex justify-between mt-2">
                  <p className="text-[9px] text-slate-400">Employee Name</p>
                  <p className="text-[9px] text-slate-400">{todayStr}</p>
                </div>
              </div>

              {/* Manager */}
              <div className="rounded-2xl border-2 border-dashed border-slate-200 p-5 bg-slate-50/60">
                <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-slate-400 mb-4">{approverLabel}</p>
                <div className="h-12 mb-3 flex items-center justify-center">
                  <div className="flex flex-col items-center gap-1.5">
                    <div className="h-1 w-16 rounded-full bg-slate-200" />
                    <div className="h-1 w-24 rounded-full bg-slate-100" />
                    <p className="text-[9px] text-slate-300 italic mt-1">Pending manager signature</p>
                  </div>
                </div>
                <div className="h-px rounded-full bg-slate-200" />
                <div className="flex justify-between mt-2">
                  <p className="text-[9px] text-slate-400">Authorised Signatory</p>
                  <p className="text-[9px] text-slate-400">Date</p>
                </div>
              </div>
            </div>

            {/* ── BRAND FOOTER ── */}
            <div className="mt-5 px-8 py-3 flex items-center justify-between" style={{ background: accentColor }}>
              <div className="flex items-center gap-2">
                {logoUrl && <img src={logoUrl} alt="" className="h-5 w-5 object-contain rounded opacity-80" />}
                <p className="text-white text-[10px] font-medium opacity-85">{org?.org_name || 'Organisation'} — Confidential</p>
              </div>
              <p className="text-white text-[10px] opacity-70">Page 1 of 1 · Generated {todayStr}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}


// ─── Settings Tab ─────────────────────────────────────────────────────────────

function SettingsTab({ api, queryClient }: { api: any; queryClient: any }) {
  const { data: settings, isLoading } = useQuery<OrgSettings>({
    queryKey: ['org_settings'],
    queryFn: async () => (await api.get('/settings/')).data,
  });

  const [form, setForm] = useState<Partial<OrgSettings>>({});
  const set = (k: string, v: any) => setForm(f => ({ ...f, [k]: v }));

  const saveMutation = useMutation({
    mutationFn: async (data: any) => (await api.patch('/settings/', data)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['org_settings'] }),
  });

  const merged = { ...settings, ...form };

  if (isLoading) return <LoadingSpinner />;

  return (
    <div className="max-w-2xl space-y-5 animate-in fade-in duration-200">
      <div>
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">Compliance &amp; Workflow Settings</h2>
        <p className="text-sm text-slate-500 dark:text-zinc-400 mt-0.5">Control timesheet locking, grace periods, and default hours.</p>
      </div>

      <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200 dark:border-zinc-800 p-5 space-y-5">
        <SettingRow label="Default Week Start" description="Starting day for all timesheets in the organisation">
          <select value={merged.default_week_start || 'monday'} onChange={e => set('default_week_start', e.target.value)} className={`${inputCls} w-36`}>
            <option value="monday">Monday</option>
            <option value="sunday">Sunday</option>
          </select>
        </SettingRow>
        <Divider />
        <SettingRow label="Target Hours/Day" description="Used for productivity score calculations">
          <input type="number" min={1} max={24} value={merged.target_hours_per_day || 8} onChange={e => set('target_hours_per_day', parseInt(e.target.value))} className={`${inputCls} w-24`} />
        </SettingRow>
        <Divider />
        <SettingRow label="Grace Period (days)" description="How many days after week end before entries are hard-locked">
          <input type="number" min={0} max={30} value={merged.grace_period_days || 5} onChange={e => set('grace_period_days', parseInt(e.target.value))} className={`${inputCls} w-24`} />
        </SettingRow>
        <Divider />
        <SettingRow label="Enable Time Locking" description="Lock timesheet entries after the grace period expires">
          <Toggle checked={merged.lock_enabled ?? true} onChange={v => set('lock_enabled', v)} />
        </SettingRow>
        <Divider />
        <SettingRow label="Auto-Lock" description="Automatically lock entries without manual action">
          <Toggle checked={merged.auto_lock ?? true} onChange={v => set('auto_lock', v)} />
        </SettingRow>
      </div>

      <div className="flex justify-end">
        <button
          onClick={() => saveMutation.mutate(form)}
          disabled={saveMutation.isPending || Object.keys(form).length === 0}
          className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-indigo-600 text-white font-semibold text-sm hover:bg-indigo-700 disabled:opacity-60"
        >
          {saveMutation.isPending ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
          {saveMutation.isPending ? 'Saving…' : 'Save Settings'}
        </button>
      </div>
    </div>
  );
}

// ─── Micro-components ─────────────────────────────────────────────────────────

function LoadingSpinner() {
  return (
    <div className="flex items-center justify-center py-16">
      <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-indigo-500 border-r-2" />
    </div>
  );
}

function FormField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">{label}</label>
      {children}
    </div>
  );
}

function SettingRow({ label, description, children }: { label: string; description: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <p className="text-sm font-medium text-slate-800 dark:text-white">{label}</p>
        <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">{description}</p>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function Divider() {
  return <hr className="border-slate-100 dark:border-zinc-800" />;
}

function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${checked ? 'bg-indigo-600' : 'bg-slate-200 dark:bg-zinc-600'}`}
    >
      <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-6' : 'translate-x-1'}`} />
    </button>
  );
}

const inputCls = 'w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:text-white placeholder:text-slate-400';
