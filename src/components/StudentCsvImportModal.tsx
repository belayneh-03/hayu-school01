import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import type {
  AttendanceRecord,
  AttendanceStatus,
  GradeCategory,
  SchoolClass,
  Student,
} from '../types/school';
import { parseImportCsv, type ImportMode, type ParsedImportResult, type ParsedImportRow } from '../lib/api';
import { HIGH_SCHOOL_GRADES } from '../lib/schemas';
import { bulkCreateStudents, saveAttendanceBatch, saveGradesBatch } from '../lib/schoolService';
import { Modal } from './ui/Modal';

export interface ImportResultContext {
  mode: ImportMode;
  gradeLevel: string;
  classId: string;
  date?: string;
  hasScores?: boolean;
  partial?: boolean;
}

interface StudentCsvImportModalProps {
  open: boolean;
  mode: ImportMode;
  classes: SchoolClass[];
  students: Student[];
  attendance?: AttendanceRecord[];
  defaultClassId?: string;
  defaultGrade?: string;
  defaultDate?: string;
  defaultTerm?: string;
  uid: string;
  onClose: () => void;
  onImported: (ctx: ImportResultContext) => Promise<void>;
  onToast: (message: string, tone?: 'ok' | 'error') => void;
}

const TEMPLATES: Record<ImportMode, { filename: string; content: string }> = {
  students: {
    filename: 'students-roll-list-template.csv',
    content: [
      'Roll Number,Student Name,Grade Level',
      '01,Abebe Kebede,Grade 9',
      '02,Sara Tesfaye,Grade 9',
      '03,Daniel Bekele,Grade 10',
    ].join('\r\n'),
  },
  attendance: {
    filename: 'attendance-roll-list-template.csv',
    content: [
      'Roll Number,Student Name,Status,Note',
      '01,Abebe Kebede,present,',
      '02,Sara Tesfaye,late,Arrived 5 min late',
    ].join('\r\n'),
  },
  grades: {
    filename: 'grades-roll-list-template.csv',
    content: [
      'Roll Number,Student Name,Score,Max Score',
      '01,Abebe Kebede,92,100',
      '02,Sara Tesfaye,84,100',
    ].join('\r\n'),
  },
};

function makeStudentCode(idx: number): string {
  const suffix = `${Date.now().toString(36).slice(-4)}${idx}`.toUpperCase();
  return `STU-${suffix}`.slice(0, 32);
}

export function StudentCsvImportModal({
  open,
  mode,
  classes,
  students,
  attendance = [],
  defaultClassId = '',
  defaultGrade = 'Grade 9',
  defaultDate,
  defaultTerm = 'Term 2',
  uid,
  onClose,
  onImported,
  onToast,
}: StudentCsvImportModalProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [selectedClassId, setSelectedClassId] = useState(defaultClassId || classes[0]?.id || '');
  const [selectedGrade, setSelectedGrade] = useState(
    HIGH_SCHOOL_GRADES.includes(defaultGrade as (typeof HIGH_SCHOOL_GRADES)[number])
      ? defaultGrade
      : 'Grade 9',
  );
  const [attendanceDate, setAttendanceDate] = useState(
    defaultDate || new Date().toISOString().slice(0, 10),
  );
  const [assessmentTitle, setAssessmentTitle] = useState('');
  const [gradeCategory, setGradeCategory] = useState<GradeCategory>('exam');
  const [defaultMaxScore, setDefaultMaxScore] = useState(100);
  const [term, setTerm] = useState(defaultTerm);
  const [autoEnroll, setAutoEnroll] = useState(true);

  const [fileName, setFileName] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ParsedImportResult | null>(null);

  const classMap = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);

  useEffect(() => {
    if (!open) return;
    setSelectedClassId(defaultClassId || classes[0]?.id || '');
    setSelectedGrade(
      HIGH_SCHOOL_GRADES.includes(defaultGrade as (typeof HIGH_SCHOOL_GRADES)[number])
        ? defaultGrade
        : 'Grade 9',
    );
    setAttendanceDate(defaultDate || new Date().toISOString().slice(0, 10));
    setTerm(defaultTerm);
    setError(null);
  }, [open, defaultClassId, defaultGrade, defaultDate, defaultTerm, classes]);

  function resetState() {
    setFileName('');
    setPasteText('');
    setPreview(null);
    setError(null);
    if (fileRef.current) fileRef.current.value = '';
  }

  function handleClose() {
    resetState();
    onClose();
  }

  function downloadTemplate() {
    const tpl = TEMPLATES[mode];
    const blob = new Blob([tpl.content], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = tpl.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setPreview(null);

    if (!file.name.toLowerCase().endsWith('.csv') && file.type && !file.type.includes('csv') && !file.type.includes('text')) {
      setError('Please upload a .csv file exported from Excel or Google Sheets.');
      return;
    }
    if (file.size > 512 * 1024) {
      setError('CSV file must be 500 KB or smaller.');
      return;
    }

    setFileName(file.name);
    setParsing(true);
    try {
      const text = await file.text();
      const result = await parseImportCsv(mode, text);
      setPreview(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not parse CSV file.');
    } finally {
      setParsing(false);
    }
  }

  async function handleParsePasted() {
    const raw = pasteText.trim();
    if (!raw) {
      setError('Paste rows with Roll Number and Student Name first.');
      return;
    }
    setError(null);
    setPreview(null);
    setParsing(true);
    try {
      const lines = raw.split(/\r?\n/).map((line) =>
        line.includes('\t') && !line.includes(',') ? line.replace(/\t+/g, ',') : line,
      );
      const firstLine = (lines[0] || '').toLowerCase();
      const hasHeader =
        firstLine.includes('name') || firstLine.includes('roll') || firstLine.includes('code');
      const normalized = hasHeader ? lines.join('\n') : `Roll Number,Student Name\n${lines.join('\n')}`;
      const result = await parseImportCsv(mode, normalized);
      setFileName('Pasted student list');
      setPreview(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not parse pasted student list.');
    } finally {
      setParsing(false);
    }
  }

  function matchExistingStudent(row: ParsedImportRow, pool: Array<{ id: string; studentCode: string; firstName: string; lastName: string }>) {
    const code = row.studentCode.toLowerCase();
    if (code) {
      const byCode = pool.find((s) => s.studentCode.toLowerCase() === code);
      if (byCode) return byCode;
    }
    const fullName = `${row.firstName} ${row.lastName}`.trim().toLowerCase();
    if (fullName) {
      const byName = pool.find((s) => `${s.firstName} ${s.lastName}`.trim().toLowerCase() === fullName);
      if (byName) return byName;
    }
    return null;
  }

  async function handleConfirmImport() {
    if (!preview) return;
    setError(null);

    const validRows = preview.rows.filter((r) => r.errors.length === 0);
    if (validRows.length === 0) {
      setError('No valid rows to import.');
      return;
    }

    if ((mode === 'attendance' || mode === 'grades') && !selectedClassId) {
      setError('Please select a class section first.');
      return;
    }
    const gradesIncludeScores = mode === 'grades' && preview.hasScoreColumn !== false;
    if (gradesIncludeScores) {
      const hasRowTitle = validRows.every((r) => Boolean(r.assessmentTitle));
      if (!assessmentTitle.trim() && !hasRowTitle) {
        setError('Enter an assessment title before importing scores.');
        return;
      }
      if (!Number.isFinite(defaultMaxScore) || defaultMaxScore <= 0 || defaultMaxScore > 1000) {
        setError('Max score must be between 1 and 1000.');
        return;
      }
    }

    const activeClass = classMap.get(selectedClassId);
    const fallbackGrade = activeClass?.gradeLevel || selectedGrade;

    setImporting(true);
    let newlyCreatedCount = 0;
    try {
      const existingPool: Array<{ id: string; studentCode: string; firstName: string; lastName: string }> =
        students.map((s) => ({
          id: s.id,
          studentCode: s.studentCode,
          firstName: s.firstName,
          lastName: s.lastName,
        }));

      if (mode === 'students') {
        const toCreate = validRows
          .filter((r) => !matchExistingStudent(r, existingPool))
          .map((r, idx) => ({
            studentCode: r.studentCode || makeStudentCode(idx),
            firstName: r.firstName || r.studentCode,
            lastName: r.lastName || 'Student',
            gradeLevel: r.gradeLevel || fallbackGrade,
            classId: selectedClassId || '',
            dateOfBirth: r.dateOfBirth,
            gender: r.gender,
            guardianName: r.guardianName,
            guardianPhone: r.guardianPhone,
            enrollmentStatus: 'active' as const,
            notes: '',
          }));

        if (toCreate.length === 0) {
          onToast('All uploaded students already exist in the roster.');
          await onImported({ mode, gradeLevel: fallbackGrade, classId: selectedClassId });
          handleClose();
          return;
        }
        await bulkCreateStudents(toCreate, uid);
        onToast(`Imported ${toCreate.length} new student${toCreate.length === 1 ? '' : 's'}.`);
        await onImported({ mode, gradeLevel: toCreate[0].gradeLevel || fallbackGrade, classId: selectedClassId });
        handleClose();
        return;
      }

      // For attendance / grades: auto-enroll missing students FIRST so rules exists() passes
      const seenMissingKeys = new Set<string>();
      const missingStudents = autoEnroll
        ? validRows.filter((r) => {
            if (matchExistingStudent(r, existingPool)) return false;
            const key = (r.studentCode || `${r.firstName} ${r.lastName}`).trim().toLowerCase();
            if (!key || seenMissingKeys.has(key)) return false;
            seenMissingKeys.add(key);
            return true;
          })
        : [];

      if (missingStudents.length > 0) {
        const newStudentPayloads = missingStudents.map((r, idx) => ({
          studentCode: r.studentCode || makeStudentCode(idx),
          firstName: r.firstName || r.studentCode,
          lastName: r.lastName || 'Student',
          gradeLevel: r.gradeLevel || fallbackGrade,
          classId: selectedClassId,
          dateOfBirth: r.dateOfBirth,
          gender: r.gender,
          guardianName: r.guardianName,
          guardianPhone: r.guardianPhone,
          enrollmentStatus: 'active' as const,
          notes: '',
        }));
        const created = await bulkCreateStudents(newStudentPayloads, uid);
        newlyCreatedCount = created.length;
        for (const c of created) existingPool.push(c);
      }

      if (mode === 'attendance') {
        const existingIds = new Set(attendance.map((a) => `${a.classId}_${a.date}_${a.studentId}`));
        const entries: Array<{ studentId: string; status: AttendanceStatus; note: string }> = [];
        const seenStudentIds = new Set<string>();

        for (const r of validRows) {
          const matched = matchExistingStudent(r, existingPool);
          if (!matched || seenStudentIds.has(matched.id)) continue;
          seenStudentIds.add(matched.id);
          entries.push({ studentId: matched.id, status: r.status, note: r.note });
        }

        if (entries.length === 0) {
          setError('No uploaded rows matched existing students. Enable automatic enrollment or check student codes.');
          return;
        }

        await saveAttendanceBatch(selectedClassId, attendanceDate, entries, existingIds, uid);
        const enrollNote = newlyCreatedCount > 0 ? ` (${newlyCreatedCount} new students enrolled)` : '';
        onToast(`Saved attendance for ${entries.length} student${entries.length === 1 ? '' : 's'}${enrollNote}.`);
        await onImported({
          mode,
          gradeLevel: fallbackGrade,
          classId: selectedClassId,
          date: attendanceDate,
        });
        handleClose();
        return;
      }

      // mode === 'grades'
      if (!gradesIncludeScores) {
        onToast(
          newlyCreatedCount > 0
            ? `Uploaded ${newlyCreatedCount} student${newlyCreatedCount === 1 ? '' : 's'} (name & roll number) into ${activeClass?.name || 'class'}.`
            : 'All students from this list are already enrolled.',
        );
        await onImported({
          mode,
          gradeLevel: fallbackGrade,
          classId: selectedClassId,
          hasScores: false,
        });
        handleClose();
        return;
      }

      const gradeEntries: Array<{
        studentId: string;
        classId: string;
        assessmentTitle: string;
        category: GradeCategory;
        score: number;
        maxScore: number;
        term: string;
      }> = [];

      for (const r of validRows) {
        const matched = matchExistingStudent(r, existingPool);
        if (!matched || r.score === null) continue;
        const maxScore = r.maxScore ?? defaultMaxScore;
        if (r.score > maxScore) {
          setError(`Row ${r.rowNumber}: Score (${r.score}) exceeds max score (${maxScore}).`);
          return;
        }
        gradeEntries.push({
          studentId: matched.id,
          classId: selectedClassId,
          assessmentTitle: (r.assessmentTitle || assessmentTitle.trim()).slice(0, 120),
          category: (r.category || gradeCategory) as GradeCategory,
          score: r.score,
          maxScore,
          term: (r.term || term.trim() || 'Term 2').slice(0, 40),
        });
      }

      if (gradeEntries.length === 0) {
        setError('No uploaded rows matched existing students. Enable automatic enrollment or check student codes.');
        return;
      }

      await saveGradesBatch(gradeEntries, uid);
      const enrollNote = newlyCreatedCount > 0 ? ` (${newlyCreatedCount} new students enrolled)` : '';
      onToast(`Uploaded ${gradeEntries.length} grade record${gradeEntries.length === 1 ? '' : 's'}${enrollNote}.`);
      await onImported({
        mode,
        gradeLevel: fallbackGrade,
        classId: selectedClassId,
        hasScores: true,
      });
      handleClose();
    } catch (err) {
      if (newlyCreatedCount > 0) {
        await onImported({
          mode,
          gradeLevel: fallbackGrade,
          classId: selectedClassId,
          date: mode === 'attendance' ? attendanceDate : undefined,
          partial: true,
        }).catch(() => undefined);
      }
      let message = 'Import failed.';
      if (err instanceof Error && err.message) {
        try {
          const parsed = JSON.parse(err.message) as { error?: string; path?: string };
          message = parsed.error
            ? `${parsed.error}${parsed.path ? ` (${parsed.path})` : ''}`
            : err.message;
        } catch {
          message = err.message;
        }
      }
      setError(message);
    } finally {
      setImporting(false);
    }
  }

  const title =
    mode === 'attendance'
      ? 'Upload Student List for Attendance'
      : mode === 'grades'
        ? 'Upload Student List for Grades'
        : 'Upload Student Roster CSV';

  const subtitle =
    mode === 'attendance'
      ? 'Import daily attendance from a CSV spreadsheet and optionally enroll missing students'
      : mode === 'grades'
        ? 'Import assessment scores from a CSV spreadsheet and optionally enroll missing students'
        : 'Bulk enroll Grade 9–12 students from Excel or Google Sheets CSV';

  return (
    <Modal open={open} title={title} subtitle={subtitle} onClose={handleClose} size="xl">
      <div className="space-y-5">
        {error ? (
          <div className="p-3 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] break-words">
            {error}
          </div>
        ) : null}

        {/* Target Selection */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="text-xs font-medium text-[#334155]">
              {mode === 'students' ? 'Default class section (optional)' : 'Class section'}
            </span>
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md bg-white"
            >
              {mode === 'students' ? <option value="">Unassigned</option> : null}
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.gradeLevel})
                </option>
              ))}
            </select>
          </label>

          {mode === 'students' ? (
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Default grade level</span>
              <select
                value={selectedGrade}
                onChange={(e) => setSelectedGrade(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md bg-white"
              >
                {HIGH_SCHOOL_GRADES.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </label>
          ) : mode === 'attendance' ? (
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Attendance date</span>
              <input
                type="date"
                value={attendanceDate}
                onChange={(e) => setAttendanceDate(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#E4E7EC] rounded-md"
              />
            </label>
          ) : (
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Assessment title</span>
              <input
                type="text"
                value={assessmentTitle}
                onChange={(e) => setAssessmentTitle(e.target.value)}
                placeholder="e.g. Midterm Exam"
                className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md"
              />
            </label>
          )}
        </div>

        {mode === 'grades' ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Category</span>
              <select
                value={gradeCategory}
                onChange={(e) => setGradeCategory(e.target.value as GradeCategory)}
                className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md bg-white"
              >
                <option value="exam">Exam</option>
                <option value="quiz">Quiz</option>
                <option value="assignment">Assignment</option>
                <option value="project">Project</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Default max score</span>
              <input
                type="number"
                min={1}
                max={1000}
                value={defaultMaxScore}
                onChange={(e) => setDefaultMaxScore(Number(e.target.value))}
                className="mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#E4E7EC] rounded-md"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Term</span>
              <input
                type="text"
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md"
              />
            </label>
          </div>
        ) : null}

        {mode === 'attendance' || mode === 'grades' ? (
          <label className="flex items-center gap-2.5 text-sm text-[#334155] cursor-pointer">
            <input
              type="checkbox"
              checked={autoEnroll}
              onChange={(e) => setAutoEnroll(e.target.checked)}
              className="rounded border-[#CBD5E1] text-[#1B365D]"
            />
            <span>Automatically enroll students from the CSV who are not in the roster yet</span>
          </label>
        ) : null}

        {/* File Picker & Template Download */}
        <div className="border border-dashed border-[#CBD5E1] rounded-lg p-5 bg-[#F8FAFC] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-medium text-[#0F172A]">
                {parsing ? 'Parsing list...' : fileName || 'Upload CSV with Roll Number and Student Name'}
              </p>
              <p className="text-xs text-[#64748B]">
                Minimal columns: <span className="font-mono text-[#334155]">Roll Number, Student Name</span>
                {mode === 'attendance' ? ' (optional: Status, Note)' : mode === 'grades' ? ' (optional: Score, Max Score)' : ' (optional: Grade Level, Guardian)'}
              </p>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={downloadTemplate}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#334155] bg-white border border-[#E4E7EC] rounded-md hover:bg-[#F1F5F9] whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Template
              </button>
              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1B365D] rounded-md hover:bg-[#152B4A] whitespace-nowrap cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Choose CSV
                <input
                  ref={fileRef}
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          <div className="pt-3 border-t border-[#E4E7EC] space-y-2">
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Or paste Roll Number, Student Name (one per line)</span>
              <textarea
                rows={3}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={'1, Abebe Kebede\n2, Sara Tesfaye\n3, Daniel Bekele'}
                className="mt-1 w-full px-3 py-2 text-xs font-mono bg-white border border-[#E4E7EC] rounded-md"
              />
            </label>
            <div className="flex justify-end">
              <button
                type="button"
                disabled={parsing || !pasteText.trim()}
                onClick={handleParsePasted}
                className="px-3 py-1.5 text-xs font-medium text-[#1B365D] bg-white border border-[#CBD5E1] rounded-md hover:bg-[#F1F5F9] disabled:opacity-50 cursor-pointer"
              >
                Preview pasted list
              </button>
            </div>
          </div>
        </div>

        {/* Preview Table */}
        {preview ? (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs text-[#475569] tabular-nums">
              <span>
                Parsed <strong>{preview.totalRows}</strong> rows ·{' '}
                <strong className="text-[#15803D]">{preview.validCount} valid</strong>
                {preview.errorCount > 0 ? (
                  <>
                    {' '}· <strong className="text-[#B91C1C]">{preview.errorCount} with issues</strong>
                  </>
                ) : null}
              </span>
              <button type="button" onClick={resetState} className="text-[#1B365D] hover:underline cursor-pointer">
                Clear file
              </button>
            </div>
            <div className="border border-[#E4E7EC] rounded-md overflow-x-auto max-h-60 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-[#F8FAFC] border-b border-[#E4E7EC] text-left text-[#64748B]">
                  <tr>
                    <th className="px-3 py-2">Row</th>
                    <th className="px-3 py-2">Roll No.</th>
                    <th className="px-3 py-2">Student Name</th>
                    {mode === 'students' ? <th className="px-3 py-2">Grade</th> : null}
                    {mode === 'attendance' ? <th className="px-3 py-2">Status</th> : null}
                    {mode === 'grades' && preview.hasScoreColumn !== false ? <th className="px-3 py-2 text-right">Score</th> : null}
                    <th className="px-3 py-2">Validation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E7EC]">
                  {preview.rows.slice(0, 100).map((r) => (
                    <tr key={r.rowNumber} className={r.errors.length > 0 ? 'bg-[#FEF2F2]/60' : ''}>
                      <td className="px-3 py-2 font-mono tabular-nums text-[#64748B]">{r.rowNumber}</td>
                      <td className="px-3 py-2 font-mono text-[#0F172A]">{r.studentCode || 'Auto'}</td>
                      <td className="px-3 py-2 text-[#0F172A]">{`${r.firstName} ${r.lastName}`.trim() || '—'}</td>
                      {mode === 'students' ? <td className="px-3 py-2 text-[#475569]">{r.gradeLevel || selectedGrade}</td> : null}
                      {mode === 'attendance' ? <td className="px-3 py-2 capitalize text-[#475569]">{r.status}</td> : null}
                      {mode === 'grades' && preview.hasScoreColumn !== false ? (
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-[#0F172A]">
                          {r.score !== null ? `${r.score} / ${r.maxScore ?? defaultMaxScore}` : '—'}
                        </td>
                      ) : null}
                      <td className="px-3 py-2">
                        {r.errors.length > 0 ? (
                          <span className="text-[#B91C1C]">{r.errors.join(' ')}</span>
                        ) : (
                          <span className="text-[#15803D] font-medium">Ready</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        <div className="flex justify-end gap-3 pt-2 border-t border-[#E4E7EC]">
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-2 text-sm font-medium text-[#334155] border border-[#E4E7EC] rounded-md hover:bg-[#F8FAFC] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={importing || !preview || preview.validCount === 0}
            onClick={handleConfirmImport}
            className="px-4 py-2 text-sm font-medium text-white bg-[#1B365D] rounded-md hover:bg-[#152B4A] disabled:opacity-50 cursor-pointer"
          >
            {importing ? 'Importing...' : `Import ${preview?.validCount ?? 0} row${preview?.validCount === 1 ? '' : 's'}`}
          </button>
        </div>
      </div>
    </Modal>
  );
}
