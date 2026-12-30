import React, { useState } from 'react';
import { BookOpenCheck, LogOut } from 'lucide-react';
import type { UserProfile } from '../types/school';

const CAMPUS_IMAGE = '/src/assets/images/school_campus_courtyard_1798591276201.jpg';

interface SignInViewProps {
  loading: boolean;
  error: string | null;
  onSignIn: () => void;
}

export function SignInView({ loading, error, onSignIn }: SignInViewProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="min-h-screen bg-[#F7F8FA] grid grid-cols-1 lg:grid-cols-2">
      {/* Left: Auth Card Column */}
      <div className="flex flex-col justify-between px-8 py-10 sm:px-14 lg:px-20 bg-white border-r border-[#E4E7EC]">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-md bg-[#1B365D] text-white flex items-center justify-center shrink-0">
            <BookOpenCheck className="w-4 h-4" />
          </div>
          <span className="font-display font-bold text-lg tracking-tight text-[#0F172A] whitespace-nowrap">
            ScholarsLedger
          </span>
        </div>

        <div className="max-w-sm w-full mx-auto lg:mx-0 py-12">
          <h1 className="text-3xl font-bold tracking-tight text-[#0F172A] leading-tight mb-3">
            School records, attendance, and billing in one place
          </h1>
          <p className="text-sm text-[#475569] leading-relaxed mb-8">
            Sign in with your verified Google account to manage student rosters, faculty assignments, daily attendance, gradebooks, tuition invoices, and report card transcripts.
          </p>

          {error ? (
            <div className="mb-5 p-3.5 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B]">
              {error}
            </div>
          ) : null}

          <button
            type="button"
            onClick={onSignIn}
            disabled={loading}
            className="w-full flex items-center justify-center gap-3 px-5 py-3 text-sm font-semibold text-white bg-[#1B365D] rounded-md hover:bg-[#152B4A] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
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
            {loading ? 'Signing in...' : 'Continue with Google'}
          </button>

          <p className="text-xs text-[#64748B] mt-5 leading-relaxed">
            New accounts default to pending status until approved by a school administrator.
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
            src={CAMPUS_IMAGE}
            alt="Modern school campus courtyard in morning sunlight"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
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
  onSignOut: () => void;
  onRefresh: () => void;
}

export function PendingApprovalView({ profile, onSignOut, onRefresh }: PendingApprovalViewProps) {
  return (
    <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white border border-[#E4E7EC] rounded-lg p-8">
        <div className="flex items-center gap-2.5 mb-6">
          <div className="w-8 h-8 rounded-md bg-[#1B365D] text-white flex items-center justify-center">
            <BookOpenCheck className="w-4 h-4" />
          </div>
          <span className="font-display font-bold text-base text-[#0F172A]">ScholarsLedger</span>
        </div>

        <h1 className="text-xl font-bold text-[#0F172A] mb-2">Account pending approval</h1>
        <p className="text-sm text-[#475569] leading-relaxed mb-5">
          Your account has been created with limited access. Ask your school administrator to approve{' '}
          <span className="font-mono text-[#0F172A]">{profile.email}</span> as a teacher, staff member, or administrator under Settings.
        </p>

        <div className="flex items-center gap-3 pt-2">
          <button
            type="button"
            onClick={onRefresh}
            className="px-4 py-2 text-sm font-medium text-white bg-[#1B365D] rounded-md hover:bg-[#152B4A] transition-colors whitespace-nowrap"
          >
            Check approval status
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-[#334155] border border-[#E4E7EC] rounded-md hover:bg-[#F8FAFC] transition-colors whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}
