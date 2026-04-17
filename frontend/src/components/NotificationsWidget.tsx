import {
  Bell, CheckCheck, Briefcase, Info, AlertTriangle, Inbox,
  Shield, UserCheck, Crown, X, FolderMinus,
} from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useApi } from '@/lib/api';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';

interface NotificationItem {
  id: string;
  title: string;
  body: string;
  type: string;
  is_read: boolean;
  created_at: string;
  reference_id?: string | null;
  reference_type?: string | null;
}

function getIcon(type: string) {
  switch (type) {
    case 'project_assigned':      return <Briefcase className="h-4 w-4 text-emerald-500" />;
    case 'project_role_changed':  return <Crown className="h-4 w-4 text-indigo-500" />;
    case 'removed_from_project':  return <FolderMinus className="h-4 w-4 text-red-500" />;
    case 'role_changed':          return <Shield className="h-4 w-4 text-purple-500" />;
    case 'manager_assigned':      return <UserCheck className="h-4 w-4 text-blue-500" />;
    case 'submission_approved':   return <CheckCheck className="h-4 w-4 text-emerald-500" />;
    case 'submission_rejected':   return <X className="h-4 w-4 text-red-500" />;
    case 'submission_received':   return <Briefcase className="h-4 w-4 text-blue-400" />;
    case 'deadline_approaching':  return <AlertTriangle className="h-4 w-4 text-amber-500" />;
    case 'task_added':            return <Info className="h-4 w-4 text-blue-500" />;
    case 'system_info':           return <Info className="h-4 w-4 text-slate-400" />;
    default:                      return <Bell className="h-4 w-4 text-slate-400" />;
  }
}

function getAccentColor(type: string) {
  switch (type) {
    case 'role_changed':        return 'border-l-purple-400';
    case 'manager_assigned':    return 'border-l-blue-400';
    case 'project_assigned':    return 'border-l-emerald-400';
    case 'project_role_changed':return 'border-l-indigo-400';
    case 'removed_from_project':return 'border-l-red-400';
    case 'submission_approved': return 'border-l-emerald-400';
    case 'submission_rejected': return 'border-l-red-400';
    case 'deadline_approaching':return 'border-l-amber-400';
    default:                    return 'border-l-slate-300';
  }
}

export function NotificationsWidget() {
  const api = useApi();
  const queryClient = useQueryClient();

  const { data: notifications = [], isLoading } = useQuery<NotificationItem[]>({
    queryKey: ['notifications'],
    queryFn: async () => {
      const res = await api.get('/notifications');
      return res.data;
    },
    refetchInterval: 15_000, // poll every 15s
    retry: 1,
  });

  const markAllRead = useMutation({
    mutationFn: async () => api.post('/notifications/mark-all-read'),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const markOneRead = useMutation({
    mutationFn: async (id: string) => api.post(`/notifications/${id}/read`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const unreadCount = notifications.filter(n => !n.is_read).length;

  return (
    <DropdownMenu>
      {/* @ts-expect-error asChild not defined in base-ui wrapper */}
      <DropdownMenuTrigger asChild>
        <button
          className="relative inline-flex h-10 w-10 items-center justify-center rounded-full hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors focus:outline-none"
          aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        >
          <Bell className="h-5 w-5 text-slate-600 dark:text-slate-300" />
          {unreadCount > 0 && (
            <span className="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-4 w-4 bg-red-500 text-white text-[9px] font-bold items-center justify-center">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            </span>
          )}
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="end"
        className="w-[400px] p-0 shadow-2xl border-slate-200/50 dark:border-zinc-800/50 bg-white/95 dark:bg-zinc-950/95 backdrop-blur-3xl z-[100] animate-in fade-in zoom-in duration-300 rounded-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100/50 dark:border-zinc-800/50 bg-white/50 dark:bg-zinc-900/50">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-indigo-500" />
            <h3 className="font-bold text-slate-900 dark:text-white">Notifications</h3>
            {unreadCount > 0 && (
              <span className="bg-red-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                {unreadCount}
              </span>
            )}
          </div>
          {unreadCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 gap-1 hover:bg-indigo-50 dark:hover:bg-indigo-900/20"
              onClick={() => markAllRead.mutate()}
              disabled={markAllRead.isPending}
            >
              <CheckCheck className="h-3 w-3" />
              Mark all read
            </Button>
          )}
        </div>

        {/* Notification List */}
        <div className="max-h-[480px] overflow-y-auto">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-10 gap-2">
              <div className="animate-spin rounded-full h-6 w-6 border-t-2 border-indigo-500 border-r-2" />
              <p className="text-xs text-slate-400">Loading…</p>
            </div>
          ) : notifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center px-6">
              <div className="h-12 w-12 rounded-full bg-slate-100 dark:bg-zinc-800 flex items-center justify-center mb-3">
                <Inbox className="h-6 w-6 text-slate-400" />
              </div>
              <p className="text-sm font-semibold text-slate-700 dark:text-white">All caught up!</p>
              <p className="text-xs text-slate-400 mt-1">No notifications at the moment.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-50 dark:divide-zinc-800/50">
              {notifications.map(n => (
                <div
                  key={n.id}
                  onClick={() => { if (!n.is_read) markOneRead.mutate(n.id); }}
                  className={`group relative flex gap-3 px-4 py-3.5 hover:bg-slate-50/80 dark:hover:bg-zinc-800/30 transition-colors cursor-pointer border-l-4 ${getAccentColor(n.type)} ${
                    !n.is_read
                      ? 'bg-indigo-50/20 dark:bg-indigo-950/10'
                      : 'bg-white dark:bg-zinc-900'
                  }`}
                >
                  {/* Icon */}
                  <div className="flex-shrink-0 mt-0.5">
                    <div className="h-8 w-8 rounded-full bg-white dark:bg-zinc-800 border border-slate-100 dark:border-zinc-700 flex items-center justify-center shadow-sm">
                      {getIcon(n.type)}
                    </div>
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <p className={`text-sm leading-snug ${
                        !n.is_read
                          ? 'font-bold text-slate-900 dark:text-white'
                          : 'font-medium text-slate-600 dark:text-zinc-300'
                      }`}>
                        {n.title}
                      </p>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {!n.is_read && (
                          <span className="h-2 w-2 rounded-full bg-red-500 flex-shrink-0 shadow-[0_0_6px_rgba(239,68,68,0.5)]" />
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1 leading-relaxed line-clamp-2">
                      {n.body}
                    </p>
                    <p className="text-[10px] font-medium text-slate-400 dark:text-zinc-500 mt-1.5 uppercase tracking-wider">
                      {(() => {
                        try {
                          return formatDistanceToNow(new Date(n.created_at), { addSuffix: true });
                        } catch {
                          return 'just now';
                        }
                      })()}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        {notifications.length > 0 && (
          <div className="px-3 py-2.5 bg-slate-50 dark:bg-zinc-900 border-t border-slate-100 dark:border-zinc-800">
            <p className="text-xs text-center text-slate-400 dark:text-zinc-500">
              Showing {notifications.length} notification{notifications.length !== 1 ? 's' : ''} · Click to mark as read
            </p>
          </div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
