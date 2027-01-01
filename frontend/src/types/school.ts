import type { Timestamp } from 'firebase/firestore';

export type UserRole = 'admin' | 'teacher' | 'staff' | 'student' | 'pending';
export type EnrollmentStatus = 'active' | 'inactive' | 'graduated';
export type TeacherStatus = 'active' | 'on_leave' | 'inactive';
export type StudentGender = 'Female' | 'Male' | 'Other' | 'Unspecified';
export type AttendanceStatus = 'present' | 'absent' | 'late' | 'excused';
export type GradeCategory = 'exam' | 'quiz' | 'assignment' | 'project';
export type FeeCategory = 'tuition' | 'library' | 'transport' | 'lab' | 'other';
export type FeeStatus = 'paid' | 'partial' | 'unpaid' | 'overdue';
export type AnnouncementAudience = 'all' | 'teachers' | 'students' | 'parents';
export type AnnouncementPriority = 'normal' | 'important';

export type NavSection =
  | 'overview'
  | 'students'
  | 'teachers'
  | 'classes'
  | 'attendance'
  | 'grades'
  | 'fees'
  | 'announcements'
  | 'settings';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  role: UserRole;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SchoolSettings {
  schoolName: string;
  academicYear: string;
  currentTerm: string;
  address: string;
  phone: string;
  email: string;
  updatedBy: string;
  updatedAt?: Timestamp;
}

export interface Student {
  id: string;
  studentCode: string;
  firstName: string;
  lastName: string;
  gradeLevel: string;
  classId: string;
  dateOfBirth: string;
  gender: StudentGender;
  guardianName: string;
  guardianPhone: string;
  enrollmentStatus: EnrollmentStatus;
  notes: string;
  ownerId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Teacher {
  id: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  email: string;
  department: string;
  subjectSpecialty: string;
  phone: string;
  status: TeacherStatus;
  ownerId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SchoolClass {
  id: string;
  classCode: string;
  name: string;
  gradeLevel: string;
  subject: string;
  teacherId: string;
  room: string;
  schedule: string;
  capacity: number;
  ownerId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AttendanceRecord {
  id: string;
  studentId: string;
  classId: string;
  date: string;
  status: AttendanceStatus;
  note: string;
  recordedBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface GradeRecord {
  id: string;
  studentId: string;
  classId: string;
  assessmentTitle: string;
  category: GradeCategory;
  score: number;
  maxScore: number;
  term: string;
  recordedBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface FeeInvoice {
  id: string;
  studentId: string;
  invoiceCode: string;
  title: string;
  category: FeeCategory;
  amount: number;
  amountPaid: number;
  dueDate: string;
  status: FeeStatus;
  ownerId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  audience: AnnouncementAudience;
  priority: AnnouncementPriority;
  authorName: string;
  authorId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AnalyticsOverview {
  computedAt: string;
  totals: {
    totalStudents: number;
    activeStudents: number;
    totalTeachers: number;
    activeTeachers: number;
    totalClasses: number;
    totalCapacity: number;
    capacityFillRate: number;
    attendanceRate: number;
    averageScorePct: number;
    averageGpa: number;
  };
  fees: {
    totalBilled: number;
    totalCollected: number;
    totalOutstanding: number;
    overdueCount: number;
    paidCount: number;
    collectionRate: number;
  };
  attendanceTrend: Array<{
    date: string;
    present: number;
    late: number;
    absent: number;
    excused: number;
    total: number;
    rate: number;
  }>;
  gradeDistribution: Array<{
    band: string;
    count: number;
  }>;
  classBreakdown: Array<{
    id: string;
    name: string;
    gradeLevel: string;
    enrolled: number;
    capacity: number;
    fillRate: number;
  }>;
  gradeLevelBreakdown: Array<{
    gradeLevel: string;
    students: number;
    activeStudents: number;
    classes: number;
    attendanceRate: number;
    averageScorePct: number;
    averageGpa: number;
  }>;
}

export interface StudentTranscript {
  generatedAt: string;
  schoolName: string;
  academicYear: string;
  currentTerm: string;
  student: {
    id: string;
    studentCode: string;
    fullName: string;
    gradeLevel: string;
    enrollmentStatus: EnrollmentStatus;
  };
  academics: {
    overallPct: number | null;
    overallGpa: number | null;
    overallLetter: string | null;
    subjects: Array<{
      classId: string;
      className: string;
      subject: string;
      assessments: number;
      averagePct: number;
      letterGrade: string;
      gpaPoints: number;
    }>;
  };
  attendance: {
    present: number;
    late: number;
    absent: number;
    excused: number;
    total: number;
  };
  fees: {
    billed: number;
    paid: number;
    balance: number;
  };
}
