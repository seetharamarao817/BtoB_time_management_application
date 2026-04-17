import { useState } from 'react';
import { useAuth0 } from '@auth0/auth0-react';
import axios from 'axios';
import { useUser } from '@/contexts/UserContext';
import { Lock, Eye, EyeOff, CheckCircle2, ShieldCheck } from 'lucide-react';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000';

export function SetPasswordModal() {
  const { getAccessTokenSilently } = useAuth0();
  const { setNeedsPassword, profile } = useUser();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const strength = password.length >= 12 ? 'Strong' : password.length >= 8 ? 'Good' : password.length > 0 ? 'Weak' : '';
  const strengthColor = strength === 'Strong' ? '#22c55e' : strength === 'Good' ? '#f59e0b' : '#ef4444';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 8) { setError('Password must be at least 8 characters.'); return; }
    if (password !== confirm) { setError('Passwords do not match.'); return; }

    setLoading(true);
    try {
      const token = await getAccessTokenSilently();
      await axios.post(
        `${API_BASE}/auth/set-password`,
        { password },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setSuccess(true);
      setTimeout(() => setNeedsPassword(false), 1500);
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to set password. Try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 9999,
      background: 'rgba(0,0,0,0.75)', display: 'flex',
      alignItems: 'center', justifyContent: 'center',
      backdropFilter: 'blur(6px)',
    }}>
      <div style={{
        background: 'linear-gradient(145deg, #1e1e2e, #16162a)',
        border: '1px solid rgba(139,92,246,0.3)',
        borderRadius: '20px', padding: '48px 40px',
        width: '100%', maxWidth: '440px',
        boxShadow: '0 25px 60px rgba(0,0,0,0.5)',
      }}>
        {success ? (
          <div style={{ textAlign: 'center' }}>
            <div style={{
              width: 72, height: 72, borderRadius: '50%',
              background: 'rgba(34,197,94,0.15)', display: 'flex',
              alignItems: 'center', justifyContent: 'center',
              margin: '0 auto 20px',
            }}>
              <CheckCircle2 size={36} color="#22c55e" />
            </div>
            <h2 style={{ color: '#e2e8f0', fontSize: 22, fontWeight: 700 }}>Password Set!</h2>
            <p style={{ color: '#94a3b8', marginTop: 8 }}>Redirecting to your dashboard…</p>
          </div>
        ) : (
          <>
            <div style={{ textAlign: 'center', marginBottom: 32 }}>
              <div style={{
                width: 64, height: 64, borderRadius: '50%',
                background: 'linear-gradient(135deg, #8b5cf6, #6366f1)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                margin: '0 auto 16px',
              }}>
                <ShieldCheck size={30} color="white" />
              </div>
              <h2 style={{ color: '#e2e8f0', fontSize: 24, fontWeight: 700, margin: 0 }}>
                Set Your Password
              </h2>
              <p style={{ color: '#94a3b8', marginTop: 8, fontSize: 14 }}>
                Welcome, <strong style={{ color: '#c4b5fd' }}>{profile?.full_name || profile?.email}</strong>!<br />
                Create a password to enable direct login in the future.
              </p>
            </div>

            <form onSubmit={handleSubmit}>
              <div style={{ marginBottom: 16 }}>
                <label style={{ color: '#94a3b8', fontSize: 13, display: 'block', marginBottom: 6 }}>
                  Password
                </label>
                <div style={{ position: 'relative' }}>
                  <div style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }}>
                    <Lock size={16} color="#6366f1" />
                  </div>
                  <input
                    type={showPw ? 'text' : 'password'}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="Min. 8 characters"
                    style={{
                      width: '100%', padding: '12px 42px',
                      background: 'rgba(255,255,255,0.05)',
                      border: '1px solid rgba(255,255,255,0.1)',
                      borderRadius: 10, color: '#e2e8f0',
                      fontSize: 14, outline: 'none', boxSizing: 'border-box',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw(!showPw)}
                    style={{
                      position: 'absolute', right: 12, top: '50%',
                      transform: 'translateY(-50%)', background: 'none',
                      border: 'none', cursor: 'pointer', color: '#94a3b8',
                    }}
                  >
                    {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                {strength && (
                  <div style={{ marginTop: 6, fontSize: 12, color: strengthColor }}>
                    Strength: {strength}
                  </div>
                )}
              </div>

              <div style={{ marginBottom: 24 }}>
                <label style={{ color: '#94a3b8', fontSize: 13, display: 'block', marginBottom: 6 }}>
                  Confirm Password
                </label>
                <div style={{ position: 'relative' }}>
                  <div style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }}>
                    <Lock size={16} color="#6366f1" />
                  </div>
                  <input
                    type="password"
                    value={confirm}
                    onChange={e => setConfirm(e.target.value)}
                    placeholder="Repeat password"
                    style={{
                      width: '100%', padding: '12px 42px',
                      background: 'rgba(255,255,255,0.05)',
                      border: `1px solid ${confirm && confirm !== password ? 'rgba(239,68,68,0.5)' : 'rgba(255,255,255,0.1)'}`,
                      borderRadius: 10, color: '#e2e8f0',
                      fontSize: 14, outline: 'none', boxSizing: 'border-box',
                    }}
                  />
                </div>
              </div>

              {error && (
                <div style={{
                  background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)',
                  borderRadius: 8, padding: '10px 14px', color: '#fca5a5',
                  fontSize: 13, marginBottom: 16,
                }}>
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                style={{
                  width: '100%', padding: '14px',
                  background: loading ? 'rgba(99,102,241,0.5)' : 'linear-gradient(135deg, #8b5cf6, #6366f1)',
                  border: 'none', borderRadius: 10,
                  color: 'white', fontWeight: 600, fontSize: 15,
                  cursor: loading ? 'not-allowed' : 'pointer',
                  transition: 'all 0.2s',
                }}
              >
                {loading ? 'Saving…' : 'Set Password & Continue'}
              </button>

              <button
                type="button"
                onClick={() => setNeedsPassword(false)}
                style={{
                  width: '100%', marginTop: 10, padding: '10px',
                  background: 'none', border: 'none',
                  color: '#64748b', fontSize: 13,
                  cursor: 'pointer', textDecoration: 'underline',
                }}
              >
                Skip for now (you can set this later in Settings)
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
