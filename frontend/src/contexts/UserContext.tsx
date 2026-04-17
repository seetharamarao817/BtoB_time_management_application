import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { useAuth0 } from '@auth0/auth0-react';
import axios from 'axios';

const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:8000');

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  role: 'employee' | 'project_manager' | 'org_admin' | 'super_admin';
  account_status: 'pending' | 'active' | 'rejected';
  department?: string;
  job_title?: string;
  employee_id?: string;
  phone?: string;
  avatar_url?: string;
  org_name?: string;
  org_logo_url?: string;
  signature_text?: string;
  is_active: boolean;
  created_at: string;
}

interface UserContextType {
  profile: UserProfile | null;
  isLoading: boolean;
  isAdmin: boolean;
  isManager: boolean;
  isSuperAdmin: boolean;
  needsPassword: boolean;
  setNeedsPassword: (v: boolean) => void;
  refetchProfile: () => Promise<void>;
  /** Manually set profile (used after email+password login) */
  setProfile: (p: UserProfile | null) => void;
}

const UserContext = createContext<UserContextType | undefined>(undefined);

export function UserProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading: isAuthLoading, getAccessTokenSilently } = useAuth0();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [needsPassword, setNeedsPassword] = useState(false);

  const syncUserWithBackend = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const token = await getAccessTokenSilently();
      const resp = await axios.post(
        `${API_BASE}/auth/sync`,
        {},
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setProfile(resp.data.user);
      setNeedsPassword(resp.data.needs_password === true);
    } catch (err: any) {
      // If token audience mismatch, try /users/me as fallback
      try {
        const token = await getAccessTokenSilently();
        const resp = await axios.get(`${API_BASE}/api/v1/users/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        setProfile(resp.data);
        setNeedsPassword(false);
      } catch {
        console.error('Failed to sync user profile', err);
      }
    }
  }, [isAuthenticated, getAccessTokenSilently]);

  const refetchProfile = useCallback(async () => {
    await syncUserWithBackend();
  }, [syncUserWithBackend]);

  useEffect(() => {
    async function init() {
      setIsLoading(true);
      if (isAuthenticated) {
        await syncUserWithBackend();
      } else if (!isAuthLoading) {
        // Not authenticated via Auth0 — check if we have a local session (email+password)
        const localProfile = sessionStorage.getItem('local_user_profile');
        if (localProfile) {
          try {
            setProfile(JSON.parse(localProfile));
          } catch {
            sessionStorage.removeItem('local_user_profile');
          }
        }
      }
      setIsLoading(false);
    }

    if (!isAuthLoading) {
      init();
    }
  }, [isAuthenticated, isAuthLoading, syncUserWithBackend]);

  const isAdmin = profile?.role === 'org_admin' || profile?.role === 'super_admin';
  const isSuperAdmin = profile?.role === 'super_admin';
  const isManager = isAdmin || profile?.role === 'project_manager';

  const handleSetProfile = useCallback((p: UserProfile | null) => {
    setProfile(p);
    if (p) {
      sessionStorage.setItem('local_user_profile', JSON.stringify(p));
    } else {
      sessionStorage.removeItem('local_user_profile');
      sessionStorage.removeItem('local_access_token'); // clear JWT on logout
    }
  }, []);

  return (
    <UserContext.Provider value={{
      profile,
      isLoading,
      isAdmin,
      isManager,
      isSuperAdmin,
      needsPassword,
      setNeedsPassword,
      refetchProfile,
      setProfile: handleSetProfile,
    }}>
      {children}
    </UserContext.Provider>
  );
}

export function useUser() {
  const context = useContext(UserContext);
  if (context === undefined) {
    throw new Error('useUser must be used within a UserProvider');
  }
  return context;
}
