import { useState } from "react";
import { Link, Outlet, useNavigate } from "react-router-dom";
import { useAuth0 } from "@auth0/auth0-react";
import { Button } from "@/components/ui/button";
import { useUser } from "@/contexts/UserContext";
import { ThemeToggle } from "@/components/ThemeToggle";
import { TimerWidget } from "@/components/TimerWidget";
import { NotificationsWidget } from "@/components/NotificationsWidget";
import { useMutation, useQuery } from '@tanstack/react-query';
import { useApi } from "@/lib/api";
import { User, Building2, Pencil, X } from "lucide-react";

function ProfileModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const { profile, setProfile } = useUser();
  const api = useApi();
  const [signature, setSignature] = useState(profile?.signature_text || '');
  const [editingSig, setEditingSig] = useState(false);

  const sigMutation = useMutation({
    mutationFn: async (text: string) => {
      const resp = await api.patch('/users/me', { signature_text: text });
      return resp.data;
    },
    onSuccess: (data) => {
      setProfile(data);
      setEditingSig(false);
    }
  });

  if (!isOpen || !profile) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 animate-in fade-in">
      <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95">
        <div className="bg-gradient-to-r from-indigo-500 to-violet-600 p-6 flex justify-between items-start">
          <div className="text-white">
            <h2 className="text-2xl font-bold">{profile.full_name}</h2>
            <p className="opacity-90">{profile.job_title || profile.role.replace('_', ' ')}</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg bg-white/20 hover:bg-white/30 text-white transition-colors">
            <X className="h-4 w-4" />
          </button>
        </div>
        
        <div className="p-6 space-y-6">
          {/* Org details */}
          <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 dark:bg-zinc-800/50 border border-slate-100 dark:border-zinc-800">
            <div className="p-2 bg-indigo-100 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 rounded-lg">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                {profile.org_name || 'Organization'}
              </p>
              {profile.department && <p className="text-xs text-slate-500">Dept: {profile.department}</p>}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="text-xs text-slate-500 mb-1">Email ID</p>
              <p className="font-medium truncate">{profile.email}</p>
            </div>
            {profile.employee_id && (
              <div>
                <p className="text-xs text-slate-500 mb-1">Employee ID</p>
                <p className="font-medium">{profile.employee_id}</p>
              </div>
            )}
            {profile.phone && (
              <div>
                <p className="text-xs text-slate-500 mb-1">Phone</p>
                <p className="font-medium">{profile.phone}</p>
              </div>
            )}
          </div>

          {/* Signature Setup */}
          <div className="pt-4 border-t border-slate-100 dark:border-zinc-800">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Timesheet Signature</h3>
              {!editingSig && (
                <button onClick={() => setEditingSig(true)} className="text-xs text-indigo-600 hover:text-indigo-700 font-medium flex items-center gap-1">
                  <Pencil className="h-3 w-3" /> Edit
                </button>
              )}
            </div>
            
            {editingSig ? (
              <div className="space-y-3">
                <p className="text-xs text-slate-500">This signature will be appended to your submitted timesheets.</p>
                <input 
                  type="text" 
                  value={signature}
                  onChange={e => setSignature(e.target.value)}
                  placeholder="e.g. John Doe - Approved"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" size="sm" onClick={() => {setEditingSig(false); setSignature(profile.signature_text || '');}}>Cancel</Button>
                  <Button size="sm" disabled={sigMutation.isPending} onClick={() => sigMutation.mutate(signature)}>
                    {sigMutation.isPending ? 'Saving...' : 'Save Signature'}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="p-3 bg-slate-50 dark:bg-zinc-800/50 rounded-lg border border-slate-100 dark:border-zinc-800 font-mono text-sm text-slate-700 dark:text-slate-300">
                {profile.signature_text ? profile.signature_text : <span className="text-slate-400 italic">No signature set</span>}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function AppLayout() {
  const { isAuthenticated, logout: auth0Logout, error } = useAuth0();
  const { profile, isAdmin, isManager, isLoading, setProfile } = useUser();
  const navigate = useNavigate();
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const api = useApi();

  // Background deadline checker simulation
  useQuery({
    queryKey: ['check_deadlines'],
    queryFn: async () => {
       if (profile && !isAdmin) {
          await api.post('/notifications/check-deadlines');
       }
       return true;
    },
    enabled: !!profile,
    refetchInterval: 60000 // every minute
  });

  // The ProtectedRoute handles redirecting to /login if there's no profile.
  // We just show a loader here if context is still booting.
  if (isLoading) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-slate-50 dark:bg-zinc-950">
        <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-indigo-600"></div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col h-screen w-screen items-center justify-center bg-slate-50 dark:bg-zinc-950 px-4">
        <div className="p-6 max-w-sm w-full bg-white dark:bg-zinc-900 rounded-2xl border shadow-xl text-center">
          <div className="w-12 h-12 bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-6 h-6">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z" />
            </svg>
          </div>
          <h2 className="text-xl font-bold mb-2">Login Error</h2>
          <p className="text-muted-foreground mb-6 text-sm">{error.message}</p>
          <Button onClick={() => window.location.origin} className="w-full">Back to Home</Button>
        </div>
      </div>
    );
  }

  const handleLogout = () => {
    // Clear local session
    setProfile(null);
    if (isAuthenticated) {
      // Trigger Auth0 logout (will redirect to Auth0 and then back)
      auth0Logout({ logoutParams: { returnTo: window.location.origin + '/login' } });
    } else {
      navigate('/login');
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-br from-indigo-50/50 via-slate-50 to-white dark:from-zinc-950 dark:via-zinc-900/90 dark:to-zinc-950">
      {/* Top Navigation */}
      <nav className="sticky top-0 z-50 w-full border-b bg-white/95 dark:bg-zinc-950/95 backdrop-blur shadow-sm">
        <div className="container px-4 lg:px-8 h-16 flex items-center justify-between mx-auto">
          <div className="flex items-center gap-6 md:gap-8">
            {/* Show org logo if available, otherwise app name */}
            {profile?.org_logo_url
              ? <img
                  src={(import.meta.env.VITE_API_URL || 'http://localhost:8000') + '/storage/' + profile.org_logo_url}
                  alt={profile.org_name || 'Org'}
                  className="h-10 w-auto object-contain hidden sm:block drop-shadow-sm"
                />
              : <Link to="/dashboard" className="font-black text-2xl tracking-tighter hidden sm:inline-block bg-gradient-to-r from-indigo-600 to-violet-600 bg-clip-text text-transparent hover:opacity-80 transition-opacity">
                  {profile?.org_name || 'TimeTracker Pro'}
                </Link>
            }
            <nav className="flex gap-1.5 sm:gap-2 text-sm font-bold">
                {/* Non-admin nav */}
                {!isAdmin && (
                  <>
                    <Link to="/dashboard" className="transition-all hover:bg-slate-100 dark:hover:bg-zinc-800 px-3 py-2 rounded-xl text-slate-600 dark:text-zinc-300 hover:text-indigo-600 dark:hover:text-white">Dashboard</Link>
                    <Link to="/timesheet" className="transition-all hover:bg-slate-100 dark:hover:bg-zinc-800 px-3 py-2 rounded-xl text-slate-600 dark:text-zinc-300 hover:text-indigo-600 dark:hover:text-white">Timesheet</Link>
                    <Link to="/tasks" className="transition-all hover:bg-slate-100 dark:hover:bg-zinc-800 px-3 py-2 rounded-xl text-slate-600 dark:text-zinc-300 hover:text-indigo-600 dark:hover:text-white">Tasks</Link>
                    <Link to="/projects" className="transition-all hover:bg-slate-100 dark:hover:bg-zinc-800 px-3 py-2 rounded-xl text-slate-600 dark:text-zinc-300 hover:text-indigo-600 dark:hover:text-white">Projects</Link>
                    <Link to="/chat" className="transition-all hover:bg-slate-100 dark:hover:bg-zinc-800 px-3 py-2 rounded-xl text-slate-600 dark:text-zinc-300 hover:text-indigo-600 dark:hover:text-white">Chat</Link>
                  </>
                )}

                {/* Manager sees approvals (non-admin managers) */}
                {isManager && !isAdmin && (
                  <Link to="/approvals" className="transition-all bg-indigo-50/50 hover:bg-indigo-100 text-indigo-700 dark:bg-indigo-900/20 dark:hover:bg-indigo-900/40 dark:text-indigo-300 px-3 py-2 rounded-xl border border-transparent hover:border-indigo-200 dark:hover:border-indigo-800">Approvals</Link>
                )}

                {/* Admin only sees Admin Console — everything else is inside */}
                {isAdmin && (
                  <>
                    <Link to="/chat" className="transition-all hover:bg-slate-100 dark:hover:bg-zinc-800 px-3 py-2 rounded-xl text-slate-600 dark:text-zinc-300 hover:text-indigo-600 dark:hover:text-white font-bold">Chat</Link>
                    <Link to="/admin" className="transition-all bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm shadow-indigo-600/30 px-4 py-2 rounded-xl">Admin Console</Link>
                  </>
                )}
            </nav>
          </div>
          <div className="flex items-center gap-3 sm:gap-4">
            <button 
              onClick={() => setProfileModalOpen(true)}
              className="hidden sm:flex flex-col items-end hover:bg-slate-100 dark:hover:bg-zinc-800 p-1.5 rounded-lg transition-colors text-right"
            >
              <span className="text-sm font-bold text-slate-900 dark:text-white leading-none">
                {profile?.full_name}
              </span>
              <span className="text-[10px] font-medium text-slate-500 uppercase tracking-wider mt-1">
                {profile?.role?.replace('_', ' ')}
              </span>
            </button>
            <button 
              onClick={() => setProfileModalOpen(true)}
              className="sm:hidden p-2 rounded-full bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-700"
            >
              <User className="h-4 w-4 text-slate-700 dark:text-slate-300" />
            </button>
            <NotificationsWidget />
            <TimerWidget />
            <ThemeToggle />
            <Button
              variant="outline"
              size="sm"
              onClick={handleLogout}
              className="border-slate-200 hover:bg-slate-100 dark:border-zinc-800 dark:hover:bg-zinc-800"
            >
              Sign Out
            </Button>
          </div>
        </div>
      </nav>

      <ProfileModal isOpen={profileModalOpen} onClose={() => setProfileModalOpen(false)} />

      {/* Main Content Area */}
      <main className="flex-1 container mx-auto p-4 md:p-6 lg:p-8">
        <div className="h-full rounded-2xl bg-white dark:bg-zinc-900 border shadow-sm p-4 md:p-8 min-h-[calc(100vh-8rem)]">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
