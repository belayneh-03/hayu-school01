import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

// Read Firebase project config safely for IAM-free ID token verification
interface FirebaseAppletConfig {
  projectId?: string;
}

function loadProjectId(): string {
  const configPath = path.resolve(rootDir, 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    const raw = fs.readFileSync(configPath, 'utf-8');
    const parsed = JSON.parse(raw) as FirebaseAppletConfig;
    if (parsed.projectId && parsed.projectId !== 'remixed-project-id') {
      return parsed.projectId;
    }
  }
  return process.env.GOOGLE_CLOUD_PROJECT || '';
}

const projectId = loadProjectId();
const adminApp = getApps().length
  ? getApp()
  : projectId
    ? initializeApp({ projectId })
    : null;

interface AuthenticatedRequest extends Request {
  user?: DecodedIdToken;
}

async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  if (!adminApp) {
    res.status(503).json({ error: 'Authentication service is not configured.' });
    return;
  }

  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Authorization Bearer token.' });
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token || token.length > 8192) {
    res.status(401).json({ error: 'Invalid Bearer token format.' });
    return;
  }

  try {
    const decoded = await getAuth(adminApp).verifyIdToken(token);
    if (!decoded.uid) {
      res.status(401).json({ error: 'Invalid authentication token.' });
      return;
    }
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

function percentageToLetter(pct: number): string {
  if (pct >= 93) return 'A';
  if (pct >= 90) return 'A-';
  if (pct >= 87) return 'B+';
  if (pct >= 83) return 'B';
  if (pct >= 80) return 'B-';
  if (pct >= 77) return 'C+';
  if (pct >= 73) return 'C';
  if (pct >= 70) return 'C-';
  if (pct >= 67) return 'D+';
  if (pct >= 60) return 'D';
  return 'F';
}

function percentageToGpa(pct: number): number {
  if (pct >= 93) return 4.0;
  if (pct >= 90) return 3.7;
  if (pct >= 87) return 3.3;
  if (pct >= 83) return 3.0;
  if (pct >= 80) return 2.7;
  if (pct >= 77) return 2.3;
  if (pct >= 73) return 2.0;
  if (pct >= 70) return 1.7;
  if (pct >= 67) return 1.3;
  if (pct >= 60) return 1.0;
  return 0.0;
}

// Neutralize spreadsheet formula injection and format RFC-4180 CSV cell
function escapeCsvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  const escaped = text.replace(/"/g, '""');
  return `"${escaped}"`;
}

// --- Zod Request Validation Schemas ---
const StudentInput = z.object({
  id: z.string().max(128),
  studentCode: z.string().max(32),
  firstName: z.string().max(80),
  lastName: z.string().max(80),
  gradeLevel: z.string().max(32),
  classId: z.string().max(128),
  enrollmentStatus: z.enum(['active', 'inactive', 'graduated']),
});

const TeacherInput = z.object({
  id: z.string().max(128),
  status: z.enum(['active', 'on_leave', 'inactive']),
});

const ClassInput = z.object({
  id: z.string().max(128),
  name: z.string().max(100),
  subject: z.string().max(80),
  gradeLevel: z.string().max(32),
  capacity: z.number().int().min(1).max(500),
});

const AttendanceInput = z.object({
  studentId: z.string().max(128),
  classId: z.string().max(128),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(['present', 'absent', 'late', 'excused']),
});

const GradeInput = z.object({
  studentId: z.string().max(128),
  classId: z.string().max(128),
  assessmentTitle: z.string().max(120),
  category: z.enum(['exam', 'quiz', 'assignment', 'project']),
  score: z.number().min(0),
  maxScore: z.number().positive().max(1000),
  term: z.string().max(40),
});

const FeeInput = z.object({
  studentId: z.string().max(128),
  invoiceCode: z.string().max(32),
  title: z.string().max(120),
  category: z.enum(['tuition', 'library', 'transport', 'lab', 'other']),
  amount: z.number().positive().max(1000000),
  amountPaid: z.number().min(0).max(1000000),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(['paid', 'partial', 'unpaid', 'overdue']),
});

const OverviewPayloadSchema = z.object({
  students: z.array(StudentInput).max(2000),
  teachers: z.array(TeacherInput).max(500),
  classes: z.array(ClassInput).max(500),
  attendance: z.array(AttendanceInput).max(5000),
  grades: z.array(GradeInput).max(5000),
  fees: z.array(FeeInput).max(5000),
});

const TranscriptPayloadSchema = z.object({
  schoolName: z.string().max(120),
  academicYear: z.string().max(20),
  currentTerm: z.string().max(40),
  student: StudentInput,
  classes: z.array(ClassInput).max(500),
  grades: z.array(GradeInput).max(1000),
  attendance: z.array(AttendanceInput).max(2000),
  fees: z.array(FeeInput).max(500),
});

const CsvExportSchema = z.object({
  entity: z.enum(['students', 'teachers', 'classes', 'attendance', 'grades', 'fees']),
  headers: z.array(z.string().min(1).max(60)).min(1).max(30),
  rows: z.array(z.array(z.union([z.string(), z.number(), z.boolean(), z.null()])).max(30)).max(5000),
});

async function startServer() {
  const app = express();

  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(express.json({ limit: '2mb' }));

  // Public health check (no internal config or secrets exposed)
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'scholarsledger-api' });
  });

  // Verify Firebase ID token
  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const u = req.user!;
    res.json({
      uid: u.uid,
      email: u.email ?? null,
      emailVerified: Boolean(u.email_verified),
      name: typeof u.name === 'string' ? u.name : null,
    });
  });

  // Compute server-side school analytics & chart series
  app.post('/api/analytics/overview', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const parsed = OverviewPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid analytics payload.' });
      return;
    }

    const { students, teachers, classes, attendance, grades, fees } = parsed.data;

    const activeStudents = students.filter((s) => s.enrollmentStatus === 'active').length;
    const activeTeachers = teachers.filter((t) => t.status === 'active').length;
    const totalCapacity = classes.reduce((sum, c) => sum + c.capacity, 0);

    // Attendance rate & daily trend (last 14 dates)
    const attendanceByDate = new Map<string, { present: number; late: number; absent: number; excused: number }>();
    let totalPresentWeighted = 0;
    let totalAttRecords = 0;

    for (const rec of attendance) {
      totalAttRecords += 1;
      if (rec.status === 'present' || rec.status === 'excused') totalPresentWeighted += 1;
      else if (rec.status === 'late') totalPresentWeighted += 0.75;

      const bucket = attendanceByDate.get(rec.date) || { present: 0, late: 0, absent: 0, excused: 0 };
      bucket[rec.status] += 1;
      attendanceByDate.set(rec.date, bucket);
    }

    const attendanceRate = totalAttRecords > 0
      ? Number(((totalPresentWeighted / totalAttRecords) * 100).toFixed(1))
      : 0;

    const attendanceTrend = Array.from(attendanceByDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-14)
      .map(([date, counts]) => {
        const total = counts.present + counts.late + counts.absent + counts.excused;
        const rate = total > 0
          ? Number((((counts.present + counts.excused + counts.late * 0.75) / total) * 100).toFixed(1))
          : 0;
        return { date, ...counts, total, rate };
      });

    // Grade average & distribution
    const gradeBuckets: Record<'A' | 'B' | 'C' | 'D' | 'F', number> = { A: 0, B: 0, C: 0, D: 0, F: 0 };
    let pctSum = 0;
    let gpaSum = 0;
    let validGradeCount = 0;

    for (const g of grades) {
      if (g.maxScore <= 0) continue;
      const pct = Math.min(100, (g.score / g.maxScore) * 100);
      pctSum += pct;
      gpaSum += percentageToGpa(pct);
      validGradeCount += 1;

      if (pct >= 90) gradeBuckets.A += 1;
      else if (pct >= 80) gradeBuckets.B += 1;
      else if (pct >= 70) gradeBuckets.C += 1;
      else if (pct >= 60) gradeBuckets.D += 1;
      else gradeBuckets.F += 1;
    }

    const averageScorePct = validGradeCount > 0 ? Number((pctSum / validGradeCount).toFixed(1)) : 0;
    const averageGpa = validGradeCount > 0 ? Number((gpaSum / validGradeCount).toFixed(2)) : 0;

    // Fee ledger summary
    let totalBilled = 0;
    let totalCollected = 0;
    let overdueCount = 0;
    let paidCount = 0;

    for (const f of fees) {
      totalBilled += f.amount;
      totalCollected += Math.min(f.amount, f.amountPaid);
      if (f.status === 'overdue') overdueCount += 1;
      if (f.status === 'paid') paidCount += 1;
    }

    const totalOutstanding = Math.max(0, Number((totalBilled - totalCollected).toFixed(2)));
    const collectionRate = totalBilled > 0 ? Number(((totalCollected / totalBilled) * 100).toFixed(1)) : 0;

    // Class enrollment breakdown
    const classCounts = new Map<string, number>();
    for (const s of students) {
      if (s.classId && s.enrollmentStatus === 'active') {
        classCounts.set(s.classId, (classCounts.get(s.classId) || 0) + 1);
      }
    }

    const classBreakdown = classes.slice(0, 12).map((c) => {
      const enrolled = classCounts.get(c.id) || 0;
      return {
        id: c.id,
        name: c.name,
        gradeLevel: c.gradeLevel,
        enrolled,
        capacity: c.capacity,
        fillRate: c.capacity > 0 ? Math.min(100, Math.round((enrolled / c.capacity) * 100)) : 0,
      };
    });

    // Breakdown explicitly classified by Grade 9, Grade 10, Grade 11, and Grade 12
    const targetGrades = ['Grade 9', 'Grade 10', 'Grade 11', 'Grade 12'];
    const studentGradeMap = new Map(students.map((s) => [s.id, s.gradeLevel]));
    const gradeLevelBreakdown = targetGrades.map((gradeLevel) => {
      const gStudents = students.filter((s) => s.gradeLevel === gradeLevel);
      const gActive = gStudents.filter((s) => s.enrollmentStatus === 'active').length;
      const gClasses = classes.filter((c) => c.gradeLevel === gradeLevel).length;

      let gAttWeighted = 0;
      let gAttTotal = 0;
      for (const a of attendance) {
        if (studentGradeMap.get(a.studentId) !== gradeLevel) continue;
        gAttTotal += 1;
        if (a.status === 'present' || a.status === 'excused') gAttWeighted += 1;
        else if (a.status === 'late') gAttWeighted += 0.75;
      }

      let gPctSum = 0;
      let gGpaSum = 0;
      let gGradeCount = 0;
      for (const g of grades) {
        if (studentGradeMap.get(g.studentId) !== gradeLevel || g.maxScore <= 0) continue;
        const pct = Math.min(100, (g.score / g.maxScore) * 100);
        gPctSum += pct;
        gGpaSum += percentageToGpa(pct);
        gGradeCount += 1;
      }

      return {
        gradeLevel,
        students: gStudents.length,
        activeStudents: gActive,
        classes: gClasses,
        attendanceRate: gAttTotal > 0 ? Number(((gAttWeighted / gAttTotal) * 100).toFixed(1)) : 0,
        averageScorePct: gGradeCount > 0 ? Number((gPctSum / gGradeCount).toFixed(1)) : 0,
        averageGpa: gGradeCount > 0 ? Number((gGpaSum / gGradeCount).toFixed(2)) : 0,
      };
    });

    res.json({
      computedAt: new Date().toISOString(),
      totals: {
        totalStudents: students.length,
        activeStudents,
        totalTeachers: teachers.length,
        activeTeachers,
        totalClasses: classes.length,
        totalCapacity,
        capacityFillRate: totalCapacity > 0 ? Math.min(100, Math.round((activeStudents / totalCapacity) * 100)) : 0,
        attendanceRate,
        averageScorePct,
        averageGpa,
      },
      fees: {
        totalBilled: Number(totalBilled.toFixed(2)),
        totalCollected: Number(totalCollected.toFixed(2)),
        totalOutstanding,
        overdueCount,
        paidCount,
        collectionRate,
      },
      attendanceTrend,
      gradeDistribution: [
        { band: 'A (90-100)', count: gradeBuckets.A },
        { band: 'B (80-89)', count: gradeBuckets.B },
        { band: 'C (70-79)', count: gradeBuckets.C },
        { band: 'D (60-69)', count: gradeBuckets.D },
        { band: 'F (<60)', count: gradeBuckets.F },
      ],
      classBreakdown,
      gradeLevelBreakdown,
    });
  });

  // Generate structured student report card transcript
  app.post('/api/reports/transcript', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const parsed = TranscriptPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid transcript payload.' });
      return;
    }

    const { schoolName, academicYear, currentTerm, student, classes, grades, attendance, fees } = parsed.data;
    const classMap = new Map(classes.map((c) => [c.id, c]));

    const studentGrades = grades.filter((g) => g.studentId === student.id);
    const byClass = new Map<string, { scoreSum: number; maxSum: number; count: number }>();

    for (const g of studentGrades) {
      const current = byClass.get(g.classId) || { scoreSum: 0, maxSum: 0, count: 0 };
      current.scoreSum += g.score;
      current.maxSum += g.maxScore;
      current.count += 1;
      byClass.set(g.classId, current);
    }

    const subjects = Array.from(byClass.entries()).map(([classId, agg]) => {
      const cls = classMap.get(classId);
      const pct = agg.maxSum > 0 ? Number(((agg.scoreSum / agg.maxSum) * 100).toFixed(1)) : 0;
      return {
        classId,
        className: cls?.name || 'Class',
        subject: cls?.subject || 'General',
        assessments: agg.count,
        averagePct: pct,
        letterGrade: percentageToLetter(pct),
        gpaPoints: percentageToGpa(pct),
      };
    });

    const overallPct = subjects.length > 0
      ? Number((subjects.reduce((s, x) => s + x.averagePct, 0) / subjects.length).toFixed(1))
      : null;
    const overallGpa = subjects.length > 0
      ? Number((subjects.reduce((s, x) => s + x.gpaPoints, 0) / subjects.length).toFixed(2))
      : null;

    const studentAtt = attendance.filter((a) => a.studentId === student.id);
    const attSummary = { present: 0, late: 0, absent: 0, excused: 0, total: studentAtt.length };
    for (const a of studentAtt) {
      attSummary[a.status] += 1;
    }

    const studentFees = fees.filter((f) => f.studentId === student.id);
    const billed = Number(studentFees.reduce((s, f) => s + f.amount, 0).toFixed(2));
    const paid = Number(studentFees.reduce((s, f) => s + Math.min(f.amount, f.amountPaid), 0).toFixed(2));

    res.json({
      generatedAt: new Date().toISOString(),
      schoolName,
      academicYear,
      currentTerm,
      student: {
        id: student.id,
        studentCode: student.studentCode,
        fullName: `${student.firstName} ${student.lastName}`,
        gradeLevel: student.gradeLevel,
        enrollmentStatus: student.enrollmentStatus,
      },
      academics: {
        overallPct,
        overallGpa,
        overallLetter: overallPct !== null ? percentageToLetter(overallPct) : null,
        subjects,
      },
      attendance: attSummary,
      fees: {
        billed,
        paid,
        balance: Math.max(0, Number((billed - paid).toFixed(2))),
      },
    });
  });

  // Safe RFC-4180 CSV export endpoint
  app.post('/api/reports/export-csv', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const parsed = CsvExportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid CSV export payload.' });
      return;
    }

    const { entity, headers, rows } = parsed.data;
    const headerLine = headers.map(escapeCsvCell).join(',');
    const bodyLines = rows.map((row) =>
      headers.map((_, idx) => escapeCsvCell(row[idx] ?? '')).join(',')
    );
    const csvContent = [headerLine, ...bodyLines].join('\r\n');
    const safeDate = new Date().toISOString().slice(0, 10);

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="scholarsledger-${entity}-${safeDate}.csv"`);
    res.send(csvContent);
  });

  // Parse and validate teacher-uploaded CSV student list for roster, attendance, or grades
  const ImportCsvSchema = z.object({
    mode: z.enum(['students', 'attendance', 'grades']),
    csvText: z.string().min(1).max(512000),
  });

  function parseCsvMatrix(raw: string): string[][] {
    const text = raw.replace(/^\uFEFF/, '');
    const rows: string[][] = [];
    let row: string[] = [];
    let cell = '';
    let inQuotes = false;

    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') {
            cell += '"';
            i += 1;
          } else {
            inQuotes = false;
          }
        } else {
          cell += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(cell.trim());
        cell = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i += 1;
        row.push(cell.trim());
        if (row.some((c) => c.length > 0)) {
          rows.push(row);
        }
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
    row.push(cell.trim());
    if (row.some((c) => c.length > 0)) {
      rows.push(row);
    }
    return rows;
  }

  function normalizeHeader(h: string): string {
    return h.toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  function stripFormulaQuote(v: string): string {
    return v.startsWith("'") && /^[=+\-@]/.test(v.slice(1)) ? v.slice(1) : v;
  }

  function normalizeGradeLabel(raw: string): string {
    const cleaned = raw.trim().toLowerCase();
    if (cleaned === '9' || cleaned === 'grade 9' || cleaned === 'grade9' || cleaned === 'g9') return 'Grade 9';
    if (cleaned === '10' || cleaned === 'grade 10' || cleaned === 'grade10' || cleaned === 'g10') return 'Grade 10';
    if (cleaned === '11' || cleaned === 'grade 11' || cleaned === 'grade11' || cleaned === 'g11') return 'Grade 11';
    if (cleaned === '12' || cleaned === 'grade 12' || cleaned === 'grade12' || cleaned === 'g12') return 'Grade 12';
    return '';
  }

  app.post('/api/imports/parse-csv', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const parsed = ImportCsvSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid CSV upload payload. Max size is 500 KB.' });
      return;
    }

    const matrix = parseCsvMatrix(parsed.data.csvText);
    if (matrix.length < 2) {
      res.status(400).json({ error: 'CSV must include a header row and at least one student row.' });
      return;
    }
    if (matrix.length > 501) {
      res.status(400).json({ error: 'Maximum 500 rows per upload.' });
      return;
    }

    const headers = matrix[0].map(normalizeHeader);
    const dataRows = matrix.slice(1);
    const findIdx = (...candidates: string[]) =>
      headers.findIndex((h) => candidates.includes(h));

    const idxCode = findIdx(
      'studentcode',
      'code',
      'studentid',
      'id',
      'rollno',
      'rollnumber',
      'rollnum',
      'roll',
      'rn',
      'no',
      'number',
      'sn',
      'srno',
      'serialno',
    );
    const idxFirst = findIdx('firstname', 'first', 'givenname');
    const idxLast = findIdx('lastname', 'last', 'surname', 'familyname');
    const idxFull = findIdx('fullname', 'studentname', 'student', 'name', 'names');
    const idxGrade = findIdx('gradelevel', 'grade', 'level', 'year');
    const idxGender = findIdx('gender', 'sex');
    const idxDob = findIdx('dateofbirth', 'dob', 'birthdate', 'birthday');
    const idxGuardian = findIdx('guardianname', 'guardian', 'parent', 'parentname');
    const idxGuardianPhone = findIdx('guardianphone', 'parentphone', 'phone', 'contactphone');
    const idxStatus = findIdx('status', 'attendance', 'attendancestatus');
    const idxNote = findIdx('note', 'notes', 'comment', 'remark', 'remarks');
    const idxScore = findIdx('score', 'mark', 'marks', 'gradevalue', 'points');
    const idxMaxScore = findIdx('maxscore', 'max', 'outof', 'total', 'maxpoints');
    const idxTitle = findIdx('assessmenttitle', 'assessment', 'title', 'exam');
    const idxCategory = findIdx('category', 'type');
    const idxTerm = findIdx('term', 'semester');

    if (idxCode === -1 && idxFirst === -1 && idxFull === -1) {
      res.status(400).json({
        error: 'Include columns for Student Name and Roll Number (for example: Roll Number, Student Name).',
      });
      return;
    }

    const hasScoreColumn = idxScore >= 0;

    const rows: Array<{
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
    }> = [];

    for (let i = 0; i < dataRows.length; i += 1) {
      const cols = dataRows[i];
      const getVal = (idx: number) => (idx >= 0 && idx < cols.length ? stripFormulaQuote(cols[idx].trim()) : '');
      const errors: string[] = [];

      let rawCode = getVal(idxCode).replace(/\s+/g, '-');
      // Pad single-digit roll numbers (e.g. "1" -> "01") or prefix 1-char codes to meet 2-char ID rule
      if (/^\d$/.test(rawCode)) {
        rawCode = rawCode.padStart(2, '0');
      } else if (/^[a-zA-Z]$/.test(rawCode)) {
        rawCode = `RN-${rawCode.toUpperCase()}`;
      }

      let firstName = getVal(idxFirst);
      let lastName = getVal(idxLast);
      if (!firstName && idxFull >= 0) {
        const parts = getVal(idxFull).split(/\s+/).filter(Boolean);
        firstName = parts[0] || '';
        lastName = parts.slice(1).join(' ') || '';
      }

      if (rawCode && !/^[a-zA-Z0-9_-]{2,32}$/.test(rawCode)) {
        errors.push('Roll number / code must use letters, numbers, hyphens, or underscores (max 32 chars).');
      }
      if (!rawCode && !firstName) {
        errors.push('Provide a student name or roll number.');
      }
      if (firstName.length > 80 || lastName.length > 80) {
        errors.push('Student name exceeds maximum length (80 chars).');
      }

      const rawGrade = getVal(idxGrade);
      const gradeLevel = rawGrade ? normalizeGradeLabel(rawGrade) : '';
      if (rawGrade && !gradeLevel) {
        errors.push(`Grade "${rawGrade}" is not Grade 9, 10, 11, or 12.`);
      }

      const rawGender = getVal(idxGender).toLowerCase();
      const gender: 'Female' | 'Male' | 'Other' | 'Unspecified' =
        rawGender === 'female' || rawGender === 'f'
          ? 'Female'
          : rawGender === 'male' || rawGender === 'm'
            ? 'Male'
            : rawGender === 'other'
              ? 'Other'
              : 'Unspecified';

      const rawDob = getVal(idxDob);
      const dateOfBirth = /^\d{4}-\d{2}-\d{2}$/.test(rawDob) ? rawDob : '';

      const rawStatus = getVal(idxStatus).toLowerCase();
      let status: 'present' | 'absent' | 'late' | 'excused' = 'present';
      if (parsed.data.mode === 'attendance' && rawStatus) {
        if (rawStatus === 'p' || rawStatus === 'present') status = 'present';
        else if (rawStatus === 'a' || rawStatus === 'absent') status = 'absent';
        else if (rawStatus === 'l' || rawStatus === 'late' || rawStatus === 'tardy') status = 'late';
        else if (rawStatus === 'e' || rawStatus === 'excused') status = 'excused';
        else errors.push(`Unknown attendance status "${rawStatus}". Use present, late, absent, or excused.`);
      }

      const rawScore = getVal(idxScore);
      const rawMax = getVal(idxMaxScore);
      let score: number | null = null;
      let maxScore: number | null = null;
      if (parsed.data.mode === 'grades' && hasScoreColumn) {
        if (rawScore === '') {
          errors.push('Missing score value.');
        } else {
          const num = Number(rawScore);
          if (!Number.isFinite(num) || num < 0) errors.push(`Invalid score "${rawScore}".`);
          else score = num;
        }
        if (rawMax !== '') {
          const m = Number(rawMax);
          if (!Number.isFinite(m) || m <= 0 || m > 1000) errors.push(`Invalid max score "${rawMax}".`);
          else maxScore = m;
        }
        if (score !== null && maxScore !== null && score > maxScore) {
          errors.push(`Score (${score}) exceeds max score (${maxScore}).`);
        }
      }

      const rawCat = getVal(idxCategory).toLowerCase();
      const category: 'exam' | 'quiz' | 'assignment' | 'project' | '' =
        rawCat === 'exam' || rawCat === 'quiz' || rawCat === 'assignment' || rawCat === 'project'
          ? rawCat
          : '';

      rows.push({
        rowNumber: i + 2,
        studentCode: rawCode.slice(0, 32),
        firstName: firstName.slice(0, 80),
        lastName: lastName.slice(0, 80),
        gradeLevel,
        gender,
        dateOfBirth,
        guardianName: getVal(idxGuardian).slice(0, 120),
        guardianPhone: getVal(idxGuardianPhone).slice(0, 40),
        status,
        note: getVal(idxNote).slice(0, 240),
        score,
        maxScore,
        assessmentTitle: getVal(idxTitle).slice(0, 120),
        category,
        term: getVal(idxTerm).slice(0, 40),
        errors,
      });
    }

    res.json({
      mode: parsed.data.mode,
      hasScoreColumn,
      totalRows: rows.length,
      validCount: rows.filter((r) => r.errors.length === 0).length,
      errorCount: rows.filter((r) => r.errors.length > 0).length,
      rows,
    });
  });

  // Unknown API route handler
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  // Mount Vite middleware in dev or serve built assets in production
  const isProduction = process.env.NODE_ENV === 'production';
  if (!isProduction) {
    const vite = await createViteServer({
      configFile: path.resolve(rootDir, 'vite.config.ts'),
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(rootDir, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`ScholarsLedger server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
