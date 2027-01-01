import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { Menu, RefreshCw } from 'lucide-react';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  googleProvider,
  testConnection,
} from './lib/firebase';
import {
  ensureUserProfile,
  fetchAllSchoolData,
  fetchStudentDashboardData,
  seedSampleSchoolData,
} from './lib/schoolService';
import { fetchAnalyticsOverview } from './lib/api';
import type {
  AnalyticsOverview,
  Announcement,
  AttendanceRecord,
  FeeInvoice,
  GradeRecord,
  NavSection,
  SchoolClass,
  SchoolSettings,
  Student,
  Teacher,
  UserProfile,
  UserRole,
} from './types/school';
import { PendingApprovalView, SignInView } from './components/AuthGate';
import { Sidebar } from './components/Sidebar';
import { OverviewView } from './components/views/OverviewView';
import { StudentsView } from './components/views/StudentsView';
import { TeachersView } from './components/views/TeachersView';
import { ClassesView } from './components/views/ClassesView';
import { AttendanceView } from './components/views/AttendanceView';
import { GradesView } from './components/views/GradesView';
import { FeesView } from './components/views/FeesView';
import { AnnouncementsView } from './components/views/AnnouncementsView';
import { SettingsView } from './components/views/SettingsView';

const SECTION_LABELS: Record<NavSection, string> = {
  overview: 'Overview',
  students: 'Students',
  teachers: 'Teachers',
  classes: 'Classes',
  attendance: 'Attendance',
  grades: 'Grades',
  fees: 'Fees',
  announcements: 'Announcements',
  settings: 'Settings',
};

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [approvalChecking, setApprovalChecking] = useState(false);
  const [approvalMessage, setApprovalMessage] = useState<string | null>(null);
  const pendingDisplayNameRef = useRef<string | null>(null);
  const roleRef = useRef<UserRole | null>(null);

  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [studentGradeFilter, setStudentGradeFilter] = useState<string>('all');
  const [sectionJump, setSectionJump] = useState<{
    gradeLevel: string;
    classId: string;
    openRoster?: boolean;
    token: number;
  }>({ gradeLevel: 'all', classId: '', token: 0 });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navigateToSection = useCallback(
    (nav: NavSection, gradeLevel: string, classId: string, openRoster = false) => {
      setSectionJump((prev) => ({
        gradeLevel,
        classId,
        openRoster,
        token: prev.token + 1,
      }));
      setActiveNav(nav);
    },
    [],
  );

  const [dataLoading, setDataLoading] = useState(false);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [settings, setSettings] = useState<SchoolSettings | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [grades, setGrades] = useState<GradeRecord[]>([]);
  const [fees, setFees] = useState<FeeInvoice[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsOverview | null>(null);

  const [toast, setToast] = useState<{ message: string; tone: 'ok' | 'error' } | null>(null);

  const showToast = useCallback((message: string, tone: 'ok' | 'error' = 'ok') => {
    setToast({ message, tone });
    window.setTimeout(() => {
      setToast((curr) => (curr?.message === message ? null : curr));
    }, 3500);
  }, []);

  const loadSchoolData = useCallback(async (roleOverride?: UserRole) => {
    const activeRole = roleOverride || roleRef.current;
    setDataLoading(true);
    setDataError(null);
    try {
      if (activeRole === 'student') {
        const data = await fetchStudentDashboardData();
        setSettings(data.settings);
        setClasses(data.classes);
        setAnnouncements(data.announcements);
        setStudents([]);
        setTeachers([]);
        setAttendance([]);
        setGrades([]);
        setFees([]);
        setAnalytics(null);
        return;
      }

      const data = await fetchAllSchoolData();
      setSettings(data.settings);
      setStudents(data.students);
      setTeachers(data.teachers);
      setClasses(data.classes);
      setAttendance(data.attendance);
      setGrades(data.grades);
      setFees(data.fees);
      setAnnouncements(data.announcements);

      setAnalyticsLoading(true);
      try {
        const computed = await fetchAnalyticsOverview({
          students: data.students,
          teachers: data.teachers,
          classes: data.classes,
          attendance: data.attendance,
          grades: data.grades,
          fees: data.fees,
        });
        setAnalytics(computed);
      } catch (apiErr) {
        console.error('Analytics endpoint error:', apiErr);
      } finally {
        setAnalyticsLoading(false);
      }
    } catch (err) {
      let message = 'Unable to load school records.';
      try {
        const parsed = JSON.parse(err instanceof Error ? err.message : '') as { error?: string };
        if (parsed.error) message = parsed.error;
      } catch {
        if (err instanceof Error && err.message) message = err.message;
      }
      setDataError(message);
    } finally {
      setDataLoading(false);
    }
  }, []);

  const formatAuthError = useCallback((err: unknown): string => {
    const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : '';
    switch (code) {
      case 'auth/operation-not-allowed':
        return 'Email/Password sign-in is not enabled yet in Firebase Console. Enable it under Authentication → Sign-in method → Email/Password.';
      case 'auth/email-already-in-use':
        return 'An account with this email already exists. Switch to Sign in instead.';
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return 'Invalid email or password.';
      case 'auth/weak-password':
        return 'Password must be at least 6 characters.';
      case 'auth/invalid-email':
        return 'Please enter a valid email address.';
      case 'auth/too-many-requests':
        return 'Too many attempts. Please wait a moment and try again.';
      default:
        return 'Authentication could not be completed. Please try again.';
    }
  }, []);

  const hydrateUser = useCallback(async (firebaseUser: User): Promise<UserProfile> => {
    const isBootstrappedAdmin =
      firebaseUser.emailVerified &&
      firebaseUser.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

    const chosenName = pendingDisplayNameRef.current;
    pendingDisplayNameRef.current = null;

    const userProfile = await ensureUserProfile(
      {
        uid: firebaseUser.uid,
        email: firebaseUser.email,
        displayName: chosenName || firebaseUser.displayName,
      },
      isBootstrappedAdmin,
    );
    const resolvedRole: UserRole = isBootstrappedAdmin ? 'admin' : userProfile.role;
    roleRef.current = resolvedRole;
    setProfile(userProfile);

    if (userProfile.role !== 'pending' || isBootstrappedAdmin) {
      await loadSchoolData(resolvedRole);
    }
    return userProfile;
  }, [loadSchoolData]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setProfile(null);
      setAuthError(null);
      setApprovalMessage(null);
      if (nextUser) {
        try {
          await testConnection();
          await hydrateUser(nextUser);
        } catch (err) {
          console.error('Auth hydration failed:', err);
          setAuthError('Could not initialize your account profile. Please try signing in again.');
        }
      } else {
        roleRef.current = null;
      }
      setAuthReady(true);
    });
    return unsub;
  }, [hydrateUser]);

  async function handleGoogleSignIn() {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed.';
      if (!msg.toLowerCase().includes('popup-closed-by-user')) {
        setAuthError('Google sign-in could not be completed. Please try again.');
      }
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleEmailSignIn(email: string, password: string) {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleEmailSignUp(displayName: string, email: string, password: string) {
    setAuthLoading(true);
    setAuthError(null);
    pendingDisplayNameRef.current = displayName;
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(cred.user, { displayName }).catch(() => {});
      await sendEmailVerification(cred.user).catch(() => {});
    } catch (err) {
      pendingDisplayNameRef.current = null;
      setAuthError(formatAuthError(err));
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleCheckApproval() {
    if (!user) return;
    setApprovalChecking(true);
    setApprovalMessage(null);
    try {
      await user.reload();
      await user.getIdToken(true);
      const nextUser = auth.currentUser || user;
      setUser(nextUser);
      const refreshedProfile = await hydrateUser(nextUser);
      const isBootstrapped =
        nextUser.emailVerified && nextUser.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
      if (refreshedProfile.role === 'pending' && !isBootstrapped) {
        setApprovalMessage('Still pending approval. Ask your administrator to assign your role under Settings.');
      }
    } catch {
      setApprovalMessage('Could not check approval status right now. Please try again.');
    } finally {
      setApprovalChecking(false);
    }
  }

  async function handleResendVerification() {
    if (!user) return;
    try {
      await sendEmailVerification(user);
      setApprovalMessage(`Verification email sent to ${user.email}.`);
    } catch {
      setApprovalMessage('Could not resend verification email right now. Please wait a moment and try again.');
    }
  }

  async function handleSignOut() {
    await signOut(auth);
    roleRef.current = null;
    setProfile(null);
    setStudents([]);
    setTeachers([]);
    setClasses([]);
    setAttendance([]);
    setGrades([]);
    setFees([]);
    setAnnouncements([]);
    setAnalytics(null);
    setActiveNav('overview');
  }

  async function handleLoadSample() {
    if (!user || !profile) return;
    setSeeding(true);
    try {
      await seedSampleSchoolData(user.uid, profile.displayName);
      showToast('Sample school data loaded.');
      await loadSchoolData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load sample data.', 'error');
    } finally {
      setSeeding(false);
    }
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center">
        <p className="text-sm text-[#64748B]">Loading Hayu School...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <SignInView
        loading={authLoading}
        error={authError}
        onClearError={() => setAuthError(null)}
        onGoogleSignIn={handleGoogleSignIn}
        onEmailSignIn={handleEmailSignIn}
        onEmailSignUp={handleEmailSignUp}
      />
    );
  }

  if (!profile) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center p-6">
        <div className="max-w-sm w-full bg-white border border-[#E4E7EC] rounded-lg p-6 text-center space-y-3">
          <p className="text-sm text-[#0F172A] font-medium">
            {authError || 'Verifying account access...'}
          </p>
          {authError ? (
            <button
              type="button"
              onClick={handleSignOut}
              className="px-4 py-2 text-xs font-medium text-[#334155] border border-[#E4E7EC] rounded-md"
            >
              Sign out
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  const isBootstrapped =
    user.emailVerified && user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
  const effectiveRole = isBootstrapped ? 'admin' : profile.role;

  if (effectiveRole === 'pending') {
    return (
      <PendingApprovalView
        profile={profile}
        emailVerified={user.emailVerified}
        checking={approvalChecking}
        statusMessage={approvalMessage}
        onSignOut={handleSignOut}
        onRefresh={() => {
          void handleCheckApproval();
        }}
        onResendVerification={() => {
          void handleResendVerification();
        }}
      />
    );
  }

  const isAdmin = effectiveRole === 'admin';
  const isStudent = effectiveRole === 'student';
  const canTeach = isAdmin || effectiveRole === 'teacher';
  const isEmpty = students.length === 0 && teachers.length === 0 && classes.length === 0;
  const schoolName = settings?.schoolName || 'Alderbrook Academy';
  const currentTerm = settings?.currentTerm || 'Term 2';
  const visibleNav: NavSection =
    isStudent && activeNav !== 'overview' && activeNav !== 'classes' && activeNav !== 'announcements'
      ? 'overview'
      : activeNav;

  return (
    <div className="min-h-screen bg-[#F7F8FA] flex">
      <Sidebar
        active={visibleNav}
        onSelect={(nav) => {
          if (isStudent && nav !== 'overview' && nav !== 'classes' && nav !== 'announcements') return;
          setSectionJump((prev) => ({ gradeLevel: 'all', classId: '', openRoster: false, token: prev.token + 1 }));
          setActiveNav(nav);
        }}
        schoolName={schoolName}
        profile={{ ...profile, role: effectiveRole }}
        onSignOut={handleSignOut}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="h-16 bg-white border-b border-[#E4E7EC] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 -ml-2 text-[#475569] hover:text-[#0F172A] rounded-md"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-[#64748B] truncate hidden sm:inline">{schoolName}</span>
              <span className="text-[#CBD5E1] hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-[#0F172A] whitespace-nowrap">
                {SECTION_LABELS[visibleNav]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => void loadSchoolData(effectiveRole)}
              disabled={dataLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#334155] border border-[#E4E7EC] rounded-md hover:bg-[#F8FAFC] disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${dataLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </header>

        {/* Main Content Viewport */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1360px] w-full mx-auto">
          {dataError ? (
            <div className="mb-5 p-4 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B]">
              {dataError}
            </div>
          ) : null}

          {visibleNav === 'overview' ? (
            <OverviewView
              settings={settings}
              analytics={analytics}
              analyticsLoading={analyticsLoading || dataLoading}
              announcements={announcements}
              isAdmin={isAdmin}
              isStudent={isStudent}
              classCount={classes.length}
              isEmpty={isEmpty}
              seeding={seeding}
              onLoadSample={handleLoadSample}
              onNavigate={(nav) => {
                if (isStudent && nav !== 'overview' && nav !== 'classes' && nav !== 'announcements') return;
                setActiveNav(nav);
              }}
              onSelectGrade={(grade) => {
                if (isStudent) return;
                setStudentGradeFilter(grade);
                setActiveNav('students');
              }}
            />
          ) : isStudent ? (
            visibleNav === 'classes' ? (
              <ClassesView
                classes={classes}
                teachers={[]}
                students={[]}
                attendance={[]}
                grades={[]}
                uid={user.uid}
                isAdmin={false}
                isStudent
                onOpenAttendance={() => {}}
                onOpenGrades={() => {}}
                onRefresh={() => loadSchoolData('student')}
                onToast={showToast}
              />
            ) : (
              <AnnouncementsView
                announcements={announcements}
                uid={user.uid}
                authorName={profile.displayName}
                canPost={false}
                isAdmin={false}
                isStudent
                onRefresh={() => loadSchoolData('student')}
                onToast={showToast}
              />
            )
          ) : activeNav === 'students' ? (
            <StudentsView
              students={students}
              classes={classes}
              grades={grades}
              attendance={attendance}
              fees={fees}
              settings={settings}
              uid={user.uid}
              isAdmin={isAdmin}
              initialGradeFilter={studentGradeFilter}
              onRefresh={loadSchoolData}
              onToast={showToast}
            />
          ) : activeNav === 'teachers' ? (
            <TeachersView
              teachers={teachers}
              uid={user.uid}
              isAdmin={isAdmin}
              onRefresh={loadSchoolData}
              onToast={showToast}
            />
          ) : activeNav === 'classes' ? (
            <ClassesView
              classes={classes}
              teachers={teachers}
              students={students}
              attendance={attendance}
              grades={grades}
              uid={user.uid}
              isAdmin={isAdmin}
              initialGradeFilter={sectionJump.gradeLevel}
              initialRosterClassId={sectionJump.openRoster ? sectionJump.classId : undefined}
              navigationToken={sectionJump.token}
              onOpenAttendance={(gl, cid) => navigateToSection('attendance', gl, cid)}
              onOpenGrades={(gl, cid) => navigateToSection('grades', gl, cid)}
              onRefresh={loadSchoolData}
              onToast={showToast}
            />
          ) : activeNav === 'attendance' ? (
            <AttendanceView
              classes={classes}
              students={students}
              attendance={attendance}
              uid={user.uid}
              canEdit={canTeach}
              initialGradeFilter={sectionJump.gradeLevel}
              initialClassId={sectionJump.classId}
              navigationToken={sectionJump.token}
              onOpenClassRoster={(gl, cid) => navigateToSection('classes', gl, cid, true)}
              onOpenGrades={(gl, cid) => navigateToSection('grades', gl, cid)}
              onRefresh={loadSchoolData}
              onToast={showToast}
            />
          ) : activeNav === 'grades' ? (
            <GradesView
              grades={grades}
              students={students}
              classes={classes}
              attendance={attendance}
              currentTerm={currentTerm}
              uid={user.uid}
              canEdit={canTeach}
              initialGradeFilter={sectionJump.gradeLevel}
              initialClassFilter={sectionJump.classId || 'all'}
              navigationToken={sectionJump.token}
              onRefresh={loadSchoolData}
              onToast={showToast}
            />
          ) : activeNav === 'fees' ? (
            <FeesView
              fees={fees}
              students={students}
              uid={user.uid}
              isAdmin={isAdmin}
              onRefresh={loadSchoolData}
              onToast={showToast}
            />
          ) : activeNav === 'announcements' ? (
            <AnnouncementsView
              announcements={announcements}
              uid={user.uid}
              authorName={profile.displayName}
              canPost={canTeach}
              isAdmin={isAdmin}
              isStudent={isStudent}
              onRefresh={loadSchoolData}
              onToast={showToast}
            />
          ) : (
            <SettingsView
              settings={settings}
              uid={user.uid}
              isAdmin={isAdmin}
              onRefresh={loadSchoolData}
              onToast={showToast}
            />
          )}
        </main>
      </div>

      {/* Transient Toast Notification */}
      {toast ? (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-md text-sm font-medium border shadow-sm ${
            toast.tone === 'error'
              ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
              : 'bg-[#0F172A] border-[#0F172A] text-white'
          }`}
        >
          {toast.message}
        </div>
      ) : null}
    </div>
  );
}
