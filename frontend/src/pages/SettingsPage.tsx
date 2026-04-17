/**
 * SettingsPage — Personal Profile & Signature Settings
 * Employee can set their signature text here, which appears on PDF exports.
 */

import { useState, useEffect } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useApi } from '@/lib/api';
import { useUser } from '@/contexts/UserContext';
import { Pencil, Save, CheckCircle2, User, Phone, AlertCircle, Loader2 } from 'lucide-react';

const fieldCls = 'w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:text-white placeholder:text-slate-400';

export function SettingsPage() {
  const api = useApi();
  const { profile, refetchProfile } = useUser();

  const [signatureText, setSignatureText] = useState('');
  const [phone, setPhone] = useState('');
  const [saveSuccess, setSaveSuccess] = useState(false);

  useEffect(() => {
    if (profile) {
      setSignatureText(profile.signature_text || '');
      setPhone(profile.phone || '');
    }
  }, [profile]);

  const saveMutation = useMutation({
    mutationFn: async () => api.patch('/users/me', { signature_text: signatureText || null, phone: phone || null }),
    onSuccess: async () => {
      await refetchProfile();
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    },
  });

  return (
    <div className="flex flex-col gap-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">My Settings</h1>
        <p className="text-muted-foreground text-sm mt-0.5">Manage your personal profile and signature for timesheet exports.</p>
      </div>

      {/* Profile info (read-only) */}
      <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200 dark:border-zinc-800 overflow-hidden">
        <div className="px-5 py-4 bg-slate-50 dark:bg-zinc-950/60 border-b border-slate-100 dark:border-zinc-800 flex items-center gap-2">
          <User className="h-4 w-4 text-indigo-500" />
          <h2 className="text-sm font-bold text-slate-800 dark:text-white">Account Details</h2>
        </div>
        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-semibold text-slate-400 uppercase tracking-wide block mb-1">Full Name</label>
            <p className="text-sm font-medium text-slate-800 dark:text-white">{profile?.full_name || '—'}</p>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-400 uppercase tracking-wide block mb-1">Email</label>
            <p className="text-sm font-medium text-slate-800 dark:text-white">{profile?.email || '—'}</p>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-400 uppercase tracking-wide block mb-1">Job Title</label>
            <p className="text-sm font-medium text-slate-800 dark:text-white">{profile?.job_title || '—'}</p>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-400 uppercase tracking-wide block mb-1">Department</label>
            <p className="text-sm font-medium text-slate-800 dark:text-white">{profile?.department || '—'}</p>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-400 uppercase tracking-wide block mb-1">Employee ID</label>
            <p className="text-sm font-medium text-slate-800 dark:text-white">{profile?.employee_id || '—'}</p>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-400 uppercase tracking-wide block mb-1">Role</label>
            <p className="text-sm font-medium text-slate-800 dark:text-white capitalize">{profile?.role?.replace('_', ' ') || '—'}</p>
          </div>
        </div>
      </div>

      {/* Editable section */}
      <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200 dark:border-zinc-800 overflow-hidden">
        <div className="px-5 py-4 bg-slate-50 dark:bg-zinc-950/60 border-b border-slate-100 dark:border-zinc-800 flex items-center gap-2">
          <Phone className="h-4 w-4 text-indigo-500" />
          <h2 className="text-sm font-bold text-slate-800 dark:text-white">Contact & Profile</h2>
        </div>
        <div className="p-5">
          <label className="text-xs font-semibold text-slate-500 dark:text-zinc-400 uppercase tracking-wide block mb-1.5">Phone Number</label>
          <input
            type="tel"
            value={phone}
            onChange={e => setPhone(e.target.value)}
            placeholder="+91 99000 00000"
            className={fieldCls}
          />
        </div>
      </div>

      {/* Signature section */}
      <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200 dark:border-zinc-800 overflow-hidden">
        <div className="px-5 py-4 bg-slate-50 dark:bg-zinc-950/60 border-b border-slate-100 dark:border-zinc-800 flex items-center gap-2">
          <Pencil className="h-4 w-4 text-indigo-500" />
          <h2 className="text-sm font-bold text-slate-800 dark:text-white">Timesheet Signature</h2>
        </div>
        <div className="p-5 space-y-4">
          <div className="flex items-start gap-3 p-3 rounded-xl bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-100 dark:border-indigo-800 text-xs text-indigo-700 dark:text-indigo-300">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-indigo-500" />
            <div>
              <p className="font-semibold">Appears on all PDF Timesheet exports</p>
              <p className="mt-0.5 text-indigo-600/80 dark:text-indigo-400/70">Your signature text will be printed in a cursive/monospace style above the signature line when you download your timesheet as a PDF. Keep it concise — just your name or initials.</p>
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-500 dark:text-zinc-400 uppercase tracking-wide block mb-1.5">Your Signature Text</label>
            <input
              type="text"
              value={signatureText}
              onChange={e => setSignatureText(e.target.value)}
              placeholder="e.g. John Smith or J. Smith"
              className={fieldCls}
              maxLength={80}
            />
            <p className="text-xs text-slate-400 mt-1">{signatureText.length}/80 characters</p>
          </div>

          {/* Live preview */}
          {signatureText && (
            <div className="rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800/50 p-4">
              <p className="text-[10px] text-slate-400 uppercase tracking-widest font-bold mb-2">Signature Preview</p>
              <p className="font-mono italic text-indigo-700 dark:text-indigo-300 text-lg">{signatureText}</p>
              <div className="border-b border-slate-300 dark:border-zinc-600 mt-2 mb-1" />
              <p className="text-[10px] text-slate-300">{profile?.full_name} · {new Date().toLocaleDateString()}</p>
            </div>
          )}

          {!signatureText && (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-zinc-700 p-4 text-slate-400 text-xs text-center italic">
              No signature set. Enter text above to preview.
            </div>
          )}
        </div>
      </div>

      {/* Save */}
      <div className="flex items-center justify-end gap-3">
        {saveSuccess && (
          <span className="flex items-center gap-1.5 text-sm text-emerald-600 font-medium animate-in fade-in">
            <CheckCircle2 className="h-4 w-4" /> Profile & signature saved!
          </span>
        )}
        <button
          onClick={() => saveMutation.mutate()}
          disabled={saveMutation.isPending}
          className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-indigo-600 text-white font-semibold text-sm hover:bg-indigo-700 disabled:opacity-60 shadow-sm"
        >
          {saveMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {saveMutation.isPending ? 'Saving…' : 'Save Changes'}
        </button>
      </div>
    </div>
  );
}
