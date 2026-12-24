import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Database, Lock, LogIn, UserPlus } from 'lucide-react';
import { authService } from '../services/voxService';
import { AuthSessionInfo } from '../types';
import { BrandMark } from './BrandMark';

interface AuthPanelProps {
  title?: string;
  subtitle?: string;
  onAuthenticated: (session: AuthSessionInfo) => void;
  onCancel?: () => void;
}

export const AuthPanel: React.FC<AuthPanelProps> = ({
  title = 'Sign in to VoxLingua',
  subtitle = 'Authenticate with Supabase Auth to sync your library, bookmarks, progress, and translation history across devices.',
  onAuthenticated,
  onCancel,
}) => {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const isConfigured = authService.isConfigured();
  const configMessage = authService.getConfigMessage();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);

    try {
      if (mode === 'signin') {
        const res = await authService.signIn(email, password);
        if (!res.ok || !res.session) {
          setErrorMsg(res.message);
        } else {
          onAuthenticated(res.session);
        }
      } else {
        const res = await authService.signUp(email, password, fullName);
        if (!res.ok) {
          setErrorMsg(res.message);
        } else if (res.needsEmailConfirmation) {
          setInfoMsg(res.message);
          setMode('signin');
        } else if (res.session) {
          onAuthenticated(res.session);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
      <div className="mb-5 flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <BrandMark variant="admin-light" size="sm" />
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700">
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          Supabase Auth
        </span>
      </div>

      <h1 className="text-xl sm:text-2xl font-bold text-slate-900">{title}</h1>
      <p className="mt-1.5 text-sm text-slate-600">{subtitle}</p>

      {!isConfigured ? (
        <div className="mt-5 rounded-xl border border-orange-300 bg-orange-50 p-4 text-sm text-slate-900 space-y-2.5">
          <div className="flex items-start gap-2.5">
            <Database className="h-5 w-5 text-orange-600 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-bold">Supabase Environment Setup Required</p>
              <p className="mt-1 text-xs sm:text-sm text-slate-700 leading-relaxed">
                {configMessage}
              </p>
            </div>
          </div>
          <div className="rounded-lg bg-white border border-orange-200 p-3 text-xs font-mono text-slate-800 space-y-1 overflow-x-auto">
            <p>VITE_SUPABASE_URL=&quot;https://YOUR_PROJECT_REF.supabase.co&quot;</p>
            <p>VITE_SUPABASE_ANON_KEY=&quot;YOUR_SUPABASE_ANON_KEY&quot;</p>
          </div>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="mt-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Continue in Guest Local Mode
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="mt-5 grid grid-cols-2 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setErrorMsg(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-semibold transition-colors ${
                mode === 'signin'
                  ? 'bg-white text-blue-800 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setErrorMsg(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-semibold transition-colors ${
                mode === 'signup'
                  ? 'bg-white text-purple-800 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              Create Account
            </button>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
            {mode === 'signup' && (
              <div>
                <label
                  htmlFor="auth-full-name"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Full Name
                </label>
                <input
                  id="auth-full-name"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your name"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={6}
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-orange-300 bg-orange-50 p-3 text-xs text-slate-900"
              >
                <AlertCircle className="h-4 w-4 text-orange-600 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {infoMsg && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-950"
              >
                <CheckCircle2 className="h-4 w-4 text-blue-700 shrink-0 mt-0.5" />
                <span>{infoMsg}</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="submit"
                disabled={loading}
                className="flex-1 rounded-xl bg-gradient-to-r from-blue-700 to-purple-700 py-2.5 px-4 text-sm font-semibold text-white hover:from-blue-800 hover:to-purple-800 disabled:opacity-60 transition-all"
              >
                {loading
                  ? mode === 'signin'
                    ? 'Signing In...'
                    : 'Creating Account...'
                  : mode === 'signin'
                  ? 'Sign In'
                  : 'Create Account'}
              </button>
              {onCancel && (
                <button
                  type="button"
                  onClick={onCancel}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        </>
      )}
    </div>
  );
};
