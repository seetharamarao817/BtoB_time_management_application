import React, { useState } from 'react';
import { useAuth0 } from '@auth0/auth0-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useUser } from '@/contexts/UserContext';
import { Navigate } from 'react-router-dom';
import axios from 'axios';
import { LogIn, Mail, Lock } from 'lucide-react';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000';

export function LoginPage() {
  const { loginWithRedirect, isAuthenticated, logout } = useAuth0();
  const { profile, setProfile, isLoading } = useUser();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Wait until user context is done attempting to fetch/sync the profile
  if (isLoading) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-slate-50 dark:bg-zinc-950">
        <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-indigo-500" />
      </div>
    );
  }

  // If already logged in AND we have a valid profile, let the AppRoutes component handle the redirect
  if (profile) {
    if (profile.account_status === 'pending') {
      return <Navigate to="/pending" replace />;
    }
    return <Navigate to="/dashboard" replace />;
  }

  // If Auth0 thinks we are authenticated but the backend rejected our token (e.g., 401 Unauthorized on /auth/sync),
  // we do NOT want to redirect to /dashboard. We want to show an error and stay on /login.
  const isAuthFailed = isAuthenticated && !profile && !isLoading;

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    
    if (!email || !password) {
      setError('Please provide both email and password.');
      return;
    }

    setLoading(true);
    try {
      const resp = await axios.post(`${API_BASE}/auth/login`, { email, password });
      // Store the JWT so useApi() can attach it to all subsequent requests
      if (resp.data.access_token) {
        sessionStorage.setItem('local_access_token', resp.data.access_token);
      }
      setProfile(resp.data.user);
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Invalid credentials or account access denied.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex h-screen w-screen items-center justify-center bg-slate-50 dark:bg-zinc-950 px-4">
      <div className="w-full max-w-[400px] space-y-8">
        <div className="text-center">
          <div className="inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-600 mb-6 shadow-xl shadow-indigo-600/20">
            <LogIn className="h-8 w-8 text-white" />
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight mb-2">TimeTracker Pro</h1>
          <p className="text-muted-foreground">Sign in to your enterprise account</p>
        </div>

        <div className="bg-white dark:bg-zinc-900 border p-8 rounded-2xl shadow-sm">
          {isAuthFailed && (
            <div className="mb-6 p-4 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-900">
              <h3 className="text-sm font-bold text-red-800 dark:text-red-400">Authentication Failed</h3>
              <p className="text-sm text-red-700 dark:text-red-300 mt-1">
                Your Single Sign-On was successful, but our systems refused the connection. Please ask an administrator to check your permissions or try again.
              </p>
              <Button 
                variant="outline" 
                size="sm" 
                className="mt-3 border-red-200 text-red-700 hover:bg-red-100"
                onClick={() => logout({ logoutParams: { returnTo: window.location.origin } })}
              >
                Sign out of SSO
              </Button>
            </div>
          )}

          {/* Email / Password Form */}
          <form onSubmit={handleEmailLogin} className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium leading-none">Email Address</label>
              <div className="relative">
                <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input 
                  type="email" 
                  placeholder="you@company.com" 
                  className="pl-10 h-11"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </div>
            
            <div className="space-y-2">
              <label className="text-sm font-medium leading-none">Password</label>
              <div className="relative">
                <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input 
                  type="password" 
                  placeholder="••••••••" 
                  className="pl-10 h-11"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            </div>

            {error && (
              <div className="text-sm font-medium text-red-500 bg-red-50 dark:bg-red-950/50 p-3 rounded-lg border border-red-200 dark:border-red-900 border-l-4 border-l-red-500">
                {error}
              </div>
            )}

            <Button type="submit" className="w-full h-11 bg-indigo-600 hover:bg-indigo-700" disabled={loading}>
              {loading ? 'Signing in...' : 'Sign In'}
            </Button>
          </form>

          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-white dark:bg-zinc-900 px-2 text-muted-foreground">
                Or continue with
              </span>
            </div>
          </div>

          {/* Auth0 SSO Login */}
          <Button 
            variant="outline" 
            className="w-full h-11 font-medium"
            onClick={() => loginWithRedirect()}
          >
            <svg viewBox="0 0 24 24" className="w-5 h-5 mr-3" aria-hidden="true" fill="currentColor">
              <path d="M12.0003 4.75C13.7703 4.75 15.3553 5.36 16.6053 6.54998L20.0303 3.125C17.9502 1.19 15.2353 0 12.0003 0C7.31028 0 3.25527 2.69 1.28027 6.60998L5.27028 9.70498C6.21525 6.86 8.87028 4.75 12.0003 4.75Z" fill="#EA4335" />
              <path d="M23.49 12.275C23.49 11.49 23.415 10.73 23.3 10H12V14.51H18.47C18.18 15.99 17.34 17.25 16.08 18.1L19.945 21.1C22.2 19.01 23.49 15.92 23.49 12.275Z" fill="#4285F4" />
              <path d="M5.26498 14.2949C5.02498 13.5699 4.88501 12.7999 4.88501 11.9999C4.88501 11.1999 5.01998 10.4299 5.26498 9.7049L1.275 6.60986C0.46 8.22986 0 10.0599 0 11.9999C0 13.9399 0.46 15.7699 1.28 17.3899L5.26498 14.2949Z" fill="#FBBC05" />
              <path d="M12.0004 24.0001C15.2404 24.0001 17.9654 22.935 19.9454 21.095L16.0804 18.095C15.0054 18.82 13.6204 19.245 12.0004 19.245C8.8704 19.245 6.21537 17.135 5.26538 14.29L1.27539 17.385C3.25539 21.31 7.3104 24.0001 12.0004 24.0001Z" fill="#34A853" />
            </svg>
            Single Sign-On (SSO)
          </Button>
        </div>
      </div>
    </div>
  );
}
