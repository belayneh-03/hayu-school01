import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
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

  const loadSchoolData = useCallback(async () => {
    setDataLoading(true);
    setDataError(null);
    try {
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

  const hydrateUser = useCallback(async (firebaseUser: User) => {
    const isBootstrappedAdmin =
      firebaseUser.emailVerified &&
      firebaseUser.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

    const userProfile = await ensureUserProfile(
      {
        uid: firebaseUser.uid,
        email: firebaseUser.email,
        displayName: firebaseUser.displayName,
      },
      isBootstrappedAdmin,
    );
    setProfile(userProfile);

    if (userProfile.role !== 'pending' || isBootstrappedAdmin) {
      await loadSchoolData();
    }
  }, [loadSchoolData]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setProfile(null);
      setAuthError(null);
      if (nextUser) {
        try {
          await testConnection();
          await hydrateUser(nextUser);
        } catch (err) {
          console.error('Auth hydration failed:', err);
          setAuthError('Could not initialize your account profile. Please try signing in again.');
        }
      }
      setAuthReady(true);
    });
    return unsub;
  }, [hydrateUser]);

  async function handleSignIn() {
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

  async function handleSignOut() {
    await signOut(auth);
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
        <p className="text-sm text-[#64748B]">Loading ScholarsLedger...</p>
      </div>
    );
  }

  if (!user) {
    return <SignInView loading={authLoading} error={authError} onSignIn={handleSignIn} />;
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
        onSignOut={handleSignOut}
        onRefresh={() => {
          void hydrateUser(user);
        }}
      />
    );
  }

  const isAdmin = effectiveRole === 'admin';
  const canTeach = isAdmin || effectiveRole === 'teacher';
  const isEmpty = students.length === 0 && teachers.length === 0 && classes.length === 0;
  const schoolName = settings?.schoolName || 'Alderbrook Academy';
  const currentTerm = settings?.currentTerm || 'Term 2';

  return (
    <div className="min-h-screen bg-[#F7F8FA] flex">
      <Sidebar
        active={activeNav}
        onSelect={(nav) => {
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
                {SECTION_LABELS[activeNav]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => void loadSchoolData()}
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

          {activeNav === 'overview' ? (
            <OverviewView
              settings={settings}
              analytics={analytics}
              analyticsLoading={analyticsLoading || dataLoading}
              announcements={announcements}
              isAdmin={isAdmin}
              isEmpty={isEmpty}
              seeding={seeding}
              onLoadSample={handleLoadSample}
              onNavigate={setActiveNav}
              onSelectGrade={(grade) => {
                setStudentGradeFilter(grade);
                setActiveNav('students');
              }}
            />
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
