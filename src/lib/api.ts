import { auth } from './firebase';
import type {
  AnalyticsOverview,
  AttendanceRecord,
  FeeInvoice,
  GradeRecord,
  SchoolClass,
  Student,
  StudentTranscript,
  Teacher,
} from '../types/school';

async function getBearerHeaders(): Promise<HeadersInit> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in to call backend API routes.');
  }
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function fetchAnalyticsOverview(payload: {
  students: Student[];
  teachers: Teacher[];
  classes: SchoolClass[];
  attendance: AttendanceRecord[];
  grades: GradeRecord[];
  fees: FeeInvoice[];
}): Promise<AnalyticsOverview> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/analytics/overview', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      students: payload.students.map((s) => ({
        id: s.id,
        studentCode: s.studentCode,
        firstName: s.firstName,
        lastName: s.lastName,
        gradeLevel: s.gradeLevel,
        classId: s.classId,
        enrollmentStatus: s.enrollmentStatus,
      })),
      teachers: payload.teachers.map((t) => ({
        id: t.id,
        status: t.status,
      })),
      classes: payload.classes.map((c) => ({
        id: c.id,
        name: c.name,
        subject: c.subject,
        gradeLevel: c.gradeLevel,
        capacity: c.capacity,
      })),
      attendance: payload.attendance.map((a) => ({
        studentId: a.studentId,
        classId: a.classId,
        date: a.date,
        status: a.status,
      })),
      grades: payload.grades.map((g) => ({
        studentId: g.studentId,
        classId: g.classId,
        assessmentTitle: g.assessmentTitle,
        category: g.category,
        score: g.score,
        maxScore: g.maxScore,
        term: g.term,
      })),
      fees: payload.fees.map((f) => ({
        studentId: f.studentId,
        invoiceCode: f.invoiceCode,
        title: f.title,
        category: f.category,
        amount: f.amount,
        amountPaid: f.amountPaid,
        dueDate: f.dueDate,
        status: f.status,
      })),
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Analytics request failed.' }));
    throw new Error(err.error || 'Analytics request failed.');
  }
  return res.json() as Promise<AnalyticsOverview>;
}

export async function generateStudentTranscript(payload: {
  schoolName: string;
  academicYear: string;
  currentTerm: string;
  student: Student;
  classes: SchoolClass[];
  grades: GradeRecord[];
  attendance: AttendanceRecord[];
  fees: FeeInvoice[];
}): Promise<StudentTranscript> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/reports/transcript', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      schoolName: payload.schoolName,
      academicYear: payload.academicYear,
      currentTerm: payload.currentTerm,
      student: {
        id: payload.student.id,
        studentCode: payload.student.studentCode,
        firstName: payload.student.firstName,
        lastName: payload.student.lastName,
        gradeLevel: payload.student.gradeLevel,
        classId: payload.student.classId,
        enrollmentStatus: payload.student.enrollmentStatus,
      },
      classes: payload.classes.map((c) => ({
        id: c.id,
        name: c.name,
        subject: c.subject,
        gradeLevel: c.gradeLevel,
        capacity: c.capacity,
      })),
      grades: payload.grades
        .filter((g) => g.studentId === payload.student.id)
        .map((g) => ({
          studentId: g.studentId,
          classId: g.classId,
          assessmentTitle: g.assessmentTitle,
          category: g.category,
          score: g.score,
          maxScore: g.maxScore,
          term: g.term,
        })),
      attendance: payload.attendance
        .filter((a) => a.studentId === payload.student.id)
        .map((a) => ({
          studentId: a.studentId,
          classId: a.classId,
          date: a.date,
          status: a.status,
        })),
      fees: payload.fees
        .filter((f) => f.studentId === payload.student.id)
        .map((f) => ({
          studentId: f.studentId,
          invoiceCode: f.invoiceCode,
          title: f.title,
          category: f.category,
          amount: f.amount,
          amountPaid: f.amountPaid,
          dueDate: f.dueDate,
          status: f.status,
        })),
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Transcript generation failed.' }));
    throw new Error(err.error || 'Transcript generation failed.');
  }
  return res.json() as Promise<StudentTranscript>;
}

export async function downloadCsvExport(payload: {
  entity: 'students' | 'teachers' | 'classes' | 'attendance' | 'grades' | 'fees';
  headers: string[];
  rows: Array<Array<string | number | boolean | null>>;
}): Promise<void> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/reports/export-csv', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'CSV export failed.' }));
    throw new Error(err.error || 'CSV export failed.');
  }

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `scholarsledger-${payload.entity}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export type ImportMode = 'students' | 'attendance' | 'grades';

export interface ParsedImportRow {
  rowNumber: number;
  studentCode: string;
  firstName: string;
  lastName: string;
  gradeLevel: string;
  gender: 'Female' | 'Male' | 'Other' | 'Unspecified';
  dateOfBirth: string;
  guardianName: string;
  guardianPhone: string;
  status: 'present' | 'absent' | 'late' | 'excused';
  note: string;
  score: number | null;
  maxScore: number | null;
  assessmentTitle: string;
  category: 'exam' | 'quiz' | 'assignment' | 'project' | '';
  term: string;
  errors: string[];
}

export interface ParsedImportResult {
  mode: ImportMode;
  hasScoreColumn?: boolean;
  totalRows: number;
  validCount: number;
  errorCount: number;
  rows: ParsedImportRow[];
}

export async function parseImportCsv(mode: ImportMode, csvText: string): Promise<ParsedImportResult> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/imports/parse-csv', {
    method: 'POST',
    headers,
    body: JSON.stringify({ mode, csvText }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'CSV parsing failed.' }));
    throw new Error(err.error || 'CSV parsing failed.');
  }
  return res.json() as Promise<ParsedImportResult>;
}
