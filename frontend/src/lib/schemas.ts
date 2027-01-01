import { z } from 'zod';

// Regex & size constraints mirrored directly from firebase-blueprint.json
export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const OPTIONAL_ID_PATTERN = /^(|[a-zA-Z0-9_-]+)$/;
export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const OPTIONAL_DATE_PATTERN = /^(|\d{4}-\d{2}-\d{2})$/;
export const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export const HIGH_SCHOOL_GRADES = ['Grade 9', 'Grade 10', 'Grade 11', 'Grade 12'] as const;
export type HighSchoolGrade = (typeof HIGH_SCHOOL_GRADES)[number];

export const CORE_SUBJECTS = ['English', 'Maths', 'IT', 'Physics', 'Chemistry', 'Biology'] as const;
export type CoreSubject = (typeof CORE_SUBJECTS)[number];

export const studentFormSchema = z.object({
  studentCode: z.string().trim().min(2, 'Code must be 2–32 characters').max(32).regex(ID_PATTERN, 'Use letters, numbers, hyphens, or underscores'),
  firstName: z.string().trim().min(1, 'First name is required').max(80),
  lastName: z.string().trim().min(1, 'Last name is required').max(80),
  gradeLevel: z.string().trim().min(1, 'Grade level is required').max(32),
  classId: z.string().trim().max(128).regex(OPTIONAL_ID_PATTERN),
  dateOfBirth: z.string().trim().max(10).regex(OPTIONAL_DATE_PATTERN, 'Use YYYY-MM-DD format'),
  gender: z.enum(['Female', 'Male', 'Other', 'Unspecified']),
  guardianName: z.string().trim().max(120),
  guardianPhone: z.string().trim().max(40),
  enrollmentStatus: z.enum(['active', 'inactive', 'graduated']),
  notes: z.string().trim().max(500),
});

export const teacherFormSchema = z.object({
  employeeCode: z.string().trim().min(2, 'Code must be 2–32 characters').max(32).regex(ID_PATTERN, 'Use letters, numbers, hyphens, or underscores'),
  firstName: z.string().trim().min(1, 'First name is required').max(80),
  lastName: z.string().trim().min(1, 'Last name is required').max(80),
  email: z.string().trim().min(3).max(160).regex(EMAIL_PATTERN, 'Enter a valid email address'),
  department: z.string().trim().min(1, 'Department is required').max(80),
  subjectSpecialty: z.string().trim().min(1, 'Subject specialty is required').max(100),
  phone: z.string().trim().max(40),
  status: z.enum(['active', 'on_leave', 'inactive']),
});

export const classFormSchema = z.object({
  classCode: z.string().trim().min(2, 'Code must be 2–32 characters').max(32).regex(ID_PATTERN, 'Use letters, numbers, hyphens, or underscores'),
  name: z.string().trim().min(1, 'Class name is required').max(100),
  gradeLevel: z.string().trim().min(1, 'Grade level is required').max(32),
  subject: z.string().trim().min(1, 'Subject is required').max(80),
  teacherId: z.string().trim().max(128).regex(OPTIONAL_ID_PATTERN),
  room: z.string().trim().max(40),
  schedule: z.string().trim().max(100),
  capacity: z.coerce.number().int().min(1, 'Capacity must be at least 1').max(500, 'Max capacity is 500'),
});

export const gradeFormSchema = z
  .object({
    studentId: z.string().trim().min(1, 'Select a student').max(128).regex(ID_PATTERN),
    classId: z.string().trim().min(1, 'Select a class').max(128).regex(ID_PATTERN),
    assessmentTitle: z.string().trim().min(1, 'Assessment title is required').max(120),
    category: z.enum(['exam', 'quiz', 'assignment', 'project']),
    score: z.coerce.number().min(0, 'Score cannot be negative'),
    maxScore: z.coerce.number().positive('Max score must be > 0').max(1000, 'Max score cannot exceed 1000'),
    term: z.string().trim().min(1, 'Term is required').max(40),
  })
  .refine((data) => data.score <= data.maxScore, {
    message: 'Score cannot exceed max score',
    path: ['score'],
  });

export const feeFormSchema = z
  .object({
    studentId: z.string().trim().min(1, 'Select a student').max(128).regex(ID_PATTERN),
    invoiceCode: z.string().trim().min(2, 'Code must be 2–32 characters').max(32).regex(ID_PATTERN, 'Use letters, numbers, hyphens, or underscores'),
    title: z.string().trim().min(1, 'Title is required').max(120),
    category: z.enum(['tuition', 'library', 'transport', 'lab', 'other']),
    amount: z.coerce.number().positive('Amount must be > 0').max(1000000),
    amountPaid: z.coerce.number().min(0, 'Paid amount cannot be negative'),
    dueDate: z.string().trim().regex(DATE_PATTERN, 'Use YYYY-MM-DD format'),
    status: z.enum(['paid', 'partial', 'unpaid', 'overdue']),
  })
  .refine((data) => data.amountPaid <= data.amount, {
    message: 'Amount paid cannot exceed invoice amount',
    path: ['amountPaid'],
  });

export const announcementFormSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(140),
  body: z.string().trim().min(1, 'Message body is required').max(2000),
  audience: z.enum(['all', 'teachers', 'students', 'parents']),
  priority: z.enum(['normal', 'important']),
});

export const settingsFormSchema = z.object({
  schoolName: z.string().trim().min(1, 'School name is required').max(120),
  academicYear: z.string().trim().min(4, 'Academic year is required').max(20),
  currentTerm: z.string().trim().min(1, 'Current term is required').max(40),
  address: z.string().trim().max(240),
  phone: z.string().trim().max(40),
  email: z.string().trim().max(160),
});

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.slice(0, 64);
}
