import { useAuth0 } from '@auth0/auth0-react';
import { Button } from '@/components/ui/button';
import { Clock } from 'lucide-react';
import { useUser } from '@/contexts/UserContext';
import { Navigate } from 'react-router-dom';

export function PendingApprovalPage() {
  const { logout } = useAuth0();
  const { profile } = useUser();

  if (profile?.account_status === 'active') {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <div className="flex flex-col h-screen w-screen items-center justify-center bg-slate-50 dark:bg-zinc-950 px-4">
      <div className="p-8 max-w-md w-full bg-white dark:bg-zinc-900 rounded-2xl border shadow-xl text-center space-y-6">
        <div className="w-16 h-16 bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 rounded-full flex items-center justify-center mx-auto">
          <Clock className="w-8 h-8" />
        </div>
        
        <div>
          <h2 className="text-2xl font-bold mb-2">Pending Approval</h2>
          <p className="text-muted-foreground">
            Hi {profile?.full_name}, your account request has been received. 
            An administrator will review your request and assign your role soon.
          </p>
        </div>

        <div className="pt-4 border-t border-slate-100 dark:border-zinc-800">
          <p className="text-sm text-slate-500 mb-4">
            If you believe this is taking too long, please contact your manager.
          </p>
          <Button 
            variant="outline" 
            onClick={() => logout({ logoutParams: { returnTo: window.location.origin } })}
            className="w-full"
          >
            Sign Out
          </Button>
        </div>
      </div>
    </div>
  );
}
