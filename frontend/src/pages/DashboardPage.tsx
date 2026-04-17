import React, { useEffect, useState } from 'react';
import { useApi } from '@/lib/api';
import { useUser } from '@/contexts/UserContext';
import { 
  Clock, CheckCircle, Users, LayoutDashboard,
  ShieldCheck, AlertTriangle
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts';

interface DashboardStats {
  role: string;
  hours_this_week: number;
  my_pending_submissions: number;
  team_member_count?: number;
  pending_approvals?: number;
  total_users?: number;
  active_projects?: number;
  org_hours_this_week?: number;
  all_pending_approvals?: number;
  my_active_projects?: number;
  my_pending_tasks?: number;
}

export function DashboardPage() {
  const api = useApi();
  const { profile, isAdmin, isManager } = useUser();
  const navigate = useNavigate();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [chartData, setChartData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchStats() {
      try {
        const [respStats, respCharts] = await Promise.all([
          api.get('/analytics/dashboard'),
          api.get('/analytics/charts')
        ]);
        setStats(respStats.data);
        setChartData(respCharts.data);
      } catch (err) {
        console.error('Failed to load dashboard stats', err);
      } finally {
        setLoading(false);
      }
    }
    fetchStats();
  }, [api]);

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-indigo-500" />
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-in fade-in duration-700 slide-in-from-bottom-4">
      <div className="flex items-center justify-between pb-4 border-b border-border/40">
        <div>
          <h1 className="text-4xl font-extrabold tracking-tight bg-gradient-to-br from-indigo-500 via-purple-500 to-pink-500 bg-clip-text text-transparent drop-shadow-sm">
            Welcome back, {profile?.full_name?.split(' ')[0]}
          </h1>
          <p className="text-slate-500 dark:text-zinc-400 mt-2 text-lg font-medium">
            Here's what's happening today.
          </p>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
        {/* Everyone gets personal stats */}
        <StatCard 
          title="My Hours This Week" 
          value={`${stats?.hours_this_week || 0}h`}
          icon={<Clock className="h-6 w-6 text-indigo-500" />}
          trend="Track your time"
          onClick={() => navigate('/timesheet')}
          delay="[animation-delay:100ms]"
          gradient="from-indigo-500/10 to-indigo-500/5 dark:from-indigo-400/10 dark:to-indigo-400/0"
        />
        <StatCard 
          title="Assigned Tasks" 
          value={stats?.my_pending_tasks || 0}
          icon={<AlertTriangle className="h-6 w-6 text-orange-500" />}
          trend="Pending tasks"
          delay="[animation-delay:150ms]"
          gradient="from-orange-500/10 to-orange-500/5 dark:from-orange-400/10 dark:to-orange-400/0"
        />
        <StatCard 
          title="My Active Projects" 
          value={stats?.my_active_projects || 0}
          icon={<LayoutDashboard className="h-6 w-6 text-cyan-500" />}
          trend="Projects assigned to me"
          onClick={() => navigate('/projects')}
          delay="[animation-delay:200ms]"
          gradient="from-cyan-500/10 to-cyan-500/5 dark:from-cyan-400/10 dark:to-cyan-400/0"
        />
        <StatCard 
          title="My Pending Submissions" 
          value={stats?.my_pending_submissions || 0}
          icon={<ShieldCheck className="h-6 w-6 text-amber-500" />}
          trend={stats?.my_pending_submissions ? "Awaiting manager approval" : "All caught up!"}
          onClick={() => navigate('/timesheet')}
          delay="[animation-delay:250ms]"
          gradient="from-amber-500/10 to-amber-500/5 dark:from-amber-400/10 dark:to-amber-400/0"
        />

        {/* Manager Stats */}
        {isManager && !isAdmin && (
          <>
            <StatCard 
              title="Team Members" 
              value={stats?.team_member_count || 0}
              icon={<Users className="h-6 w-6 text-blue-500" />}
              trend="Managed across projects"
              delay="[animation-delay:300ms]"
              gradient="from-blue-500/10 to-blue-500/5 dark:from-blue-400/10 dark:to-blue-400/0"
            />
            <StatCard 
              title="Pending Approvals" 
              value={stats?.pending_approvals || 0}
              icon={<CheckCircle className="h-6 w-6 text-emerald-500" />}
              trend="Awaiting your review"
              onClick={() => navigate('/approvals')}
              highlight={!!stats?.pending_approvals}
              delay="[animation-delay:350ms]"
              gradient="from-emerald-500/10 to-emerald-500/5 dark:from-emerald-400/10 dark:to-emerald-400/0"
            />
          </>
        )}

        {/* Admin Stats */}
        {isAdmin && (
          <>
            <StatCard 
              title="Total Active Users" 
              value={stats?.total_users || 0}
              icon={<Users className="h-6 w-6 text-emerald-500" />}
              trend="Across the organization"
              onClick={() => navigate('/admin')}
              delay="[animation-delay:300ms]"
              gradient="from-emerald-500/10 to-emerald-500/5 dark:from-emerald-400/10 dark:to-emerald-400/0"
            />
            <StatCard 
              title="Active Projects" 
              value={stats?.active_projects || 0}
              icon={<LayoutDashboard className="h-6 w-6 text-violet-500" />}
              trend="Managed projects"
              onClick={() => navigate('/projects')}
              delay="[animation-delay:350ms]"
              gradient="from-violet-500/10 to-violet-500/5 dark:from-violet-400/10 dark:to-violet-400/0"
            />
            <StatCard 
              title="Org Hours (Week)" 
              value={`${stats?.org_hours_this_week || 0}h`}
              icon={<Clock className="h-6 w-6 text-sky-500" />}
              trend="Total time logged"
              delay="[animation-delay:400ms]"
              gradient="from-sky-500/10 to-sky-500/5 dark:from-sky-400/10 dark:to-sky-400/0"
            />
            <StatCard 
              title="All Pending Approvals" 
              value={stats?.all_pending_approvals || 0}
              icon={<ShieldCheck className="h-6 w-6 text-rose-500" />}
              trend="Org-wide queue"
              highlight={!!stats?.all_pending_approvals}
              delay="[animation-delay:450ms]"
              gradient="from-rose-500/10 to-rose-500/5 dark:from-rose-400/10 dark:to-rose-400/0"
            />
          </>
        )}
      </div>

      {isAdmin && (
        <div className="mt-8 p-8 animate-in fade-in slide-in-from-bottom-4 duration-700 [animation-delay:500ms] relative overflow-hidden group rounded-3xl bg-gradient-to-r from-indigo-500/10 via-purple-500/5 to-pink-500/10 dark:from-indigo-500/20 dark:via-purple-500/10 dark:to-pink-500/20 border border-indigo-200/50 dark:border-indigo-800/50">
          <div className="absolute inset-0 bg-white/40 dark:bg-zinc-950/40 backdrop-blur-3xl -z-10" />
          <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-700 pointer-events-none bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-indigo-500/20 via-transparent to-transparent blur-2xl" />
          <h3 className="text-xl font-bold tracking-tight text-indigo-950 dark:text-indigo-100 mb-2">Administrator Tools</h3>
          <p className="text-indigo-800/80 dark:text-indigo-300/80 mb-6 font-medium max-w-2xl">
            Manage users, approve new registrations, and oversee all projects from the Admin Console.
          </p>
          <Button onClick={() => navigate('/admin')} className="bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg hover:shadow-indigo-500/25 transition-all text-sm px-6 h-11 rounded-xl">
            Open Admin Console
          </Button>
        </div>
      )}

      {/* Charts Section */}
      <div className="grid gap-6 md:grid-cols-2 mt-8">
        <div className="p-7 rounded-3xl bg-white/60 dark:bg-zinc-900/60 backdrop-blur-xl border shadow-sm animate-in fade-in duration-700 [animation-delay:600ms] slide-in-from-bottom-4">
          <h3 className="text-xl font-bold mb-6 tracking-tight flex items-center gap-2 text-slate-900 dark:text-white">
            <span className="w-2 h-6 rounded-full bg-indigo-500 inline-block" />
            Hours This Week
          </h3>
          <div className="h-72">
            {chartData?.weekly ? (
               <ResponsiveContainer width="100%" height="100%">
                 <BarChart data={chartData.weekly}>
                   <defs>
                     <linearGradient id="colorHours" x1="0" y1="0" x2="0" y2="1">
                       <stop offset="5%" stopColor="#6366f1" stopOpacity={1}/>
                       <stop offset="95%" stopColor="#6366f1" stopOpacity={0.6}/>
                     </linearGradient>
                   </defs>
                   <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#888888" strokeOpacity={0.2} />
                   <XAxis dataKey="name" fontSize={13} tickLine={false} axisLine={false} tickMargin={10} />
                   <YAxis fontSize={13} tickLine={false} axisLine={false} tickMargin={10} />
                   <Tooltip 
                     cursor={{ fill: 'rgba(99, 102, 241, 0.05)' }} 
                     contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)', fontWeight: 'bold' }}
                   />
                   <Bar dataKey="hours" fill="url(#colorHours)" radius={[6, 6, 0, 0]} animationDuration={1500} />
                 </BarChart>
               </ResponsiveContainer>
            ) : (
               <div className="h-full flex items-center justify-center text-muted-foreground animate-pulse font-medium">Loading chart data...</div>
            )}
          </div>
        </div>
        
        <div className="p-7 rounded-3xl bg-white/60 dark:bg-zinc-900/60 backdrop-blur-xl border shadow-sm animate-in fade-in duration-700 [animation-delay:700ms] slide-in-from-bottom-4">
          <h3 className="text-xl font-bold mb-6 tracking-tight flex items-center gap-2 text-slate-900 dark:text-white">
            <span className="w-2 h-6 rounded-full bg-pink-500 inline-block" />
             Project Breakdown (This Month)
          </h3>
          <div className="h-72">
             {chartData?.projects && chartData.projects.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart cursor="pointer">
                    <Pie
                      data={chartData.projects}
                      cx="50%"
                      cy="50%"
                      innerRadius={65}
                      outerRadius={90}
                      paddingAngle={6}
                      dataKey="value"
                      stroke="none"
                      animationDuration={1500}
                    >
                      {chartData.projects.map((_: any, index: number) => (
                        <Cell key={`cell-${index}`} fill={['#6366f1', '#a855f7', '#ec4899', '#14b8a6', '#f59e0b', '#3b82f6'][index % 6]} />
                      ))}
                    </Pie>
                    <Tooltip 
                      itemStyle={{ fontWeight: 600 }}
                      contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1)', fontWeight: 'bold' }}
                    />
                    <Legend 
                      verticalAlign="bottom" 
                      height={36} 
                      iconType="circle" 
                      wrapperStyle={{ paddingTop: '20px', fontSize: '13px', fontWeight: 500 }} 
                    />
                  </PieChart>
                </ResponsiveContainer>
             ) : (
                <div className="h-full flex flex-col items-center justify-center text-muted-foreground">
                   <div className="text-slate-200 dark:text-zinc-800 mb-4 bg-slate-50 dark:bg-zinc-900 p-4 rounded-full">
                     <LayoutDashboard className="h-8 w-8" />
                   </div>
                   <p className="font-medium">No project data this month</p>
                </div>
             )}
          </div>
        </div>
      </div>
    </div>
  );
}

function StatCard({ 
  title, 
  value, 
  icon, 
  trend, 
  onClick,
  highlight,
  delay = '',
  gradient = ''
}: { 
  title: string; 
  value: string | number; 
  icon: React.ReactNode; 
  trend?: string;
  onClick?: () => void;
  highlight?: boolean;
  delay?: string;
  gradient?: string;
}) {
  return (
    <div 
      onClick={onClick}
      className={`group relative overflow-hidden rounded-3xl p-7 transition-all duration-500 animate-in fade-in slide-in-from-bottom-4 zoom-in-95 fill-mode-both ${delay}
        ${highlight ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200/50 dark:border-amber-900/50 shadow-md ring-1 ring-amber-500/20' : 'bg-white/80 dark:bg-zinc-900/80 backdrop-blur-xl border border-white/20 dark:border-zinc-800/50 shadow-sm hover:shadow-xl hover:shadow-indigo-500/5 hover:border-indigo-500/20 dark:hover:border-indigo-400/20'}
        ${onClick ? 'cursor-pointer hover:-translate-y-1.5' : ''}
      `}
    >
      <div className={`absolute inset-0 bg-gradient-to-br ${gradient} opacity-0 group-hover:opacity-100 transition-opacity duration-500`} />
      
      <div className="relative z-10 flex items-center justify-between">
        <p className="text-sm font-bold tracking-wide text-slate-500 dark:text-zinc-400 uppercase">{title}</p>
        <div className={`p-3 rounded-2xl transition-transform duration-500 group-hover:scale-110 ${highlight ? 'bg-amber-100 dark:bg-amber-900/50' : 'bg-slate-50 dark:bg-zinc-800'}`}>
          {icon}
        </div>
      </div>
      <div className="relative z-10 mt-5 flex items-baseline gap-2">
        <h2 className="text-4xl font-black tracking-tight text-slate-900 dark:text-white drop-shadow-sm">{value}</h2>
      </div>
      {trend && (
        <p className={`relative z-10 text-sm mt-3 font-semibold transition-colors duration-300 ${highlight ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500 dark:text-zinc-400 group-hover:text-slate-800 dark:group-hover:text-zinc-200'}`}>
          {trend}
        </p>
      )}
    </div>
  );
}
