import React, { useState } from 'react';
import { BookOpenCheck, LogOut, MailCheck, RefreshCw } from 'lucide-react';
import type { UserProfile } from '../types/school';

const BACKGROUND_IMAGE = '/assets/aistudio/5888777540577464386_121_f60a0dd1.jpg';

interface SignInViewProps {
  loading: boolean;
  error: string | null;
  onClearError: () => void;
  onGoogleSignIn: () => void;
  onEmailSignIn: (email: string, password: string) => void;
  onEmailSignUp: (displayName: string, email: string, password: string) => void;
}

export function SignInView({
  loading,
  error,
  onClearError,
  onGoogleSignIn,
  onEmailSignIn,
  onEmailSignUp,
}: SignInViewProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  function switchMode(next: 'signin' | 'signup') {
    setMode(next);
    setLocalError(null);
    onClearError();
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLocalError(null);
    onClearError();

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setLocalError('Please enter your email and password.');
      return;
    }

    if (mode === 'signup') {
      const trimmedName = displayName.trim();
      if (trimmedName.length < 2) {
        setLocalError('Please enter your full name.');
        return;
      }
      if (password.length < 6) {
        setLocalError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('Passwords do not match.');
        return;
      }
      onEmailSignUp(trimmedName, trimmedEmail, password);
    } else {
      onEmailSignIn(trimmedEmail, password);
    }
  }

  const shownError = localError || error;

  return (
    <div className="min-h-screen bg-[#F7F8FA] grid grid-cols-1 lg:grid-cols-2">
      {/* Left: Auth Card Column */}
      <div className="flex flex-col justify-between px-8 py-10 sm:px-14 lg:px-20 bg-white border-r border-[#E4E7EC]">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-md bg-[#1B365D] text-white flex items-center justify-center shrink-0">
            <BookOpenCheck className="w-4 h-4" />
          </div>
          <span className="font-display font-bold text-lg tracking-tight text-[#0F172A] whitespace-nowrap">
            Hayu School
          </span>
        </div>

        <div className="max-w-sm w-full mx-auto lg:mx-0 py-10">
          <h1 className="text-3xl font-bold tracking-tight text-[#0F172A] leading-tight mb-2.5">
            {mode === 'signin'
              ? 'Sign in to your school ledger'
              : 'Create a staff account'}
          </h1>
          <p className="text-sm text-[#475569] leading-relaxed mb-6">
            {mode === 'signin'
              ? 'Use your approved email account or Google account to manage students, attendance, grades, and billing.'
              : 'Register with your email to request access. A school administrator will review and assign your role.'}
          </p>

          {/* Mode Toggle */}
          <div className="flex border-b border-[#E4E7EC] mb-6" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signin'}
              onClick={() => switchMode('signin')}
              className={`pb-2.5 px-1 mr-6 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                mode === 'signin'
                  ? 'border-[#1B365D] text-[#1B365D]'
                  : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              onClick={() => switchMode('signup')}
              className={`pb-2.5 px-1 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                mode === 'signup'
                  ? 'border-[#1B365D] text-[#1B365D]'
                  : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              Create account
            </button>
          </div>

          {shownError ? (
            <div className="mb-4 p-3.5 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B]">
              {shownError}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'signup' ? (
              <label className="block">
                <span className="text-xs font-medium text-[#334155]">Full name</span>
                <input
                  type="text"
                  required
                  maxLength={120}
                  autoComplete="name"
                  placeholder="e.g. Sara Bekele"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md focus:outline-none focus:ring-2 focus:ring-[#1B365D]/20 focus:border-[#1B365D]"
                />
              </label>
            ) : null}

            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Email address</span>
              <input
                type="email"
                required
                maxLength={160}
                autoComplete="email"
                placeholder="name@school.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md focus:outline-none focus:ring-2 focus:ring-[#1B365D]/20 focus:border-[#1B365D]"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Password</span>
              <input
                type="password"
                required
                minLength={mode === 'signup' ? 6 : 1}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md focus:outline-none focus:ring-2 focus:ring-[#1B365D]/20 focus:border-[#1B365D]"
              />
            </label>

            {mode === 'signup' ? (
              <label className="block">
                <span className="text-xs font-medium text-[#334155]">Confirm password</span>
                <input
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  placeholder="Re-enter password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md focus:outline-none focus:ring-2 focus:ring-[#1B365D]/20 focus:border-[#1B365D]"
                />
              </label>
            ) : null}

            <button
              type="submit"
              disabled={loading}
              className="w-full px-5 py-2.5 text-sm font-semibold text-white bg-[#1B365D] rounded-md hover:bg-[#152B4A] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {loading
                ? mode === 'signup'
                  ? 'Creating account...'
                  : 'Signing in...'
                : mode === 'signup'
                  ? 'Create account'
                  : 'Sign in'}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3 text-xs text-[#94A3B8]">
            <div className="h-px bg-[#E4E7EC] flex-1" />
            <span>or</span>
            <div className="h-px bg-[#E4E7EC] flex-1" />
          </div>

          <button
            type="button"
            onClick={onGoogleSignIn}
            disabled={loading}
            className="w-full flex items-center justify-center gap-3 px-5 py-2.5 text-sm font-semibold text-[#0F172A] bg-white border border-[#E4E7EC] rounded-md hover:bg-[#F8FAFC] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M21.35 11.1h-9.18v2.73h5.51c-.24 1.28-.96 2.36-2.04 3.09v2.57h3.3c1.93-1.78 3.05-4.4 3.05-7.49 0-.62-.06-1.22-.16-1.8z"
              />
              <path
                fill="currentColor"
                d="M12.17 22c2.76 0 5.07-.91 6.76-2.48l-3.3-2.57c-.91.61-2.08.98-3.46.98-2.66 0-4.91-1.8-5.72-4.21H3.04v2.64C4.73 19.72 8.18 22 12.17 22z"
              />
              <path
                fill="currentColor"
                d="M6.45 13.72a5.97 5.97 0 0 1 0-3.82V7.26H3.04a9.98 9.98 0 0 0 0 9.1l3.41-2.64z"
              />
              <path
                fill="currentColor"
                d="M12.17 6.07c1.5 0 2.85.52 3.91 1.53l2.93-2.93C17.24 2.98 14.93 2 12.17 2 8.18 2 4.73 4.28 3.04 7.26l3.41 2.64c.81-2.41 3.06-3.83 5.72-3.83z"
              />
            </svg>
            Continue with Google
          </button>

          <p className="text-xs text-[#64748B] mt-5 leading-relaxed">
            New accounts default to pending status until an administrator approves your account and assigns your role in Settings.
          </p>
        </div>

        <div className="text-xs text-[#64748B] flex items-center gap-2">
          <span>React &amp; Node.js</span>
          <span aria-hidden="true">·</span>
          <span>Role-Based Access Control</span>
        </div>
      </div>

      {/* Right: Architectural Campus Photo */}
      <div className="relative hidden lg:block bg-[#1B365D] overflow-hidden">
        {!imgFailed ? (
          <img
            src={BACKGROUND_IMAGE}
            alt="Hayu School background"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover object-top"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-[#1B365D] to-[#0F172A] flex items-center justify-center">
            <BookOpenCheck className="w-16 h-16 text-white/30" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#0F172A]/80 via-[#0F172A]/20 to-transparent" />
        <div className="absolute bottom-12 left-12 right-12 text-white">
          <p className="text-xl font-display font-semibold leading-snug max-w-md mb-2">
            Built for principals, registrars, and faculty teams who need dependable daily records.
          </p>
          <p className="text-sm text-white/80">
            Student Roster · Daily Attendance · Gradebook · Tuition Ledger · CSV Reports
          </p>
        </div>
      </div>
    </div>
  );
}

interface PendingApprovalViewProps {
  profile: UserProfile;
  emailVerified: boolean;
  checking: boolean;
  statusMessage: string | null;
  onSignOut: () => void;
  onRefresh: () => void;
  onResendVerification: () => void;
}

export function PendingApprovalView({
  profile,
  emailVerified,
  checking,
  statusMessage,
  onSignOut,
  onRefresh,
  onResendVerification,
}: PendingApprovalViewProps) {
  return (
    <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white border border-[#E4E7EC] rounded-lg p-8">
        <div className="flex items-center gap-2.5 mb-6">
          <div className="w-8 h-8 rounded-md bg-[#1B365D] text-white flex items-center justify-center">
            <BookOpenCheck className="w-4 h-4" />
          </div>
          <span className="font-display font-bold text-base text-[#0F172A]">Hayu School</span>
        </div>

        <h1 className="text-xl font-bold text-[#0F172A] mb-2">Account pending approval</h1>
        <p className="text-sm text-[#475569] leading-relaxed mb-4">
          Your account has been created with limited access. Ask your school administrator to approve{' '}
          <span className="font-mono text-[#0F172A]">{profile.email}</span> and assign your role (Teacher, Staff, or Admin) under Settings.
        </p>

        {!emailVerified ? (
          <div className="mb-4 p-3 rounded-md bg-[#F8FAFC] border border-[#E4E7EC] text-xs text-[#475569] flex items-start gap-2.5">
            <MailCheck className="w-4 h-4 text-[#1B365D] shrink-0 mt-0.5" />
            <div className="space-y-1.5">
              <p>
                A verification email was sent to <span className="font-mono text-[#0F172A]">{profile.email}</span>. You can verify your inbox and log back in once approved.
              </p>
              <button
                type="button"
                onClick={onResendVerification}
                className="font-semibold text-[#1B365D] hover:underline cursor-pointer"
              >
                Resend verification email
              </button>
            </div>
          </div>
        ) : null}

        {statusMessage ? (
          <p className="mb-4 text-xs text-[#475569] bg-[#F1F5F9] px-3 py-2 rounded-md">
            {statusMessage}
          </p>
        ) : null}

        <div className="flex items-center gap-3 pt-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={checking}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#1B365D] rounded-md hover:bg-[#152B4A] disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
            {checking ? 'Checking...' : 'Check approval status'}
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-[#334155] border border-[#E4E7EC] rounded-md hover:bg-[#F8FAFC] transition-colors whitespace-nowrap cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}
