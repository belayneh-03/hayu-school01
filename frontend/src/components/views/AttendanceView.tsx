import React, { useEffect, useMemo, useState } from 'react';
import { Download, Save, Upload } from 'lucide-react';
import type { AttendanceRecord, AttendanceStatus, SchoolClass, Student } from '../../types/school';
import { saveAttendanceBatch } from '../../lib/schoolService';
import { downloadCsvExport } from '../../lib/api';
import { HIGH_SCHOOL_GRADES } from '../../lib/schemas';
import { StudentCsvImportModal } from '../StudentCsvImportModal';

interface AttendanceViewProps {
  classes: SchoolClass[];
  students: Student[];
  attendance: AttendanceRecord[];
  uid: string;
  canEdit: boolean;
  initialGradeFilter?: string;
  initialClassId?: string;
  navigationToken?: number;
  onOpenClassRoster: (gradeLevel: string, classId: string) => void;
  onOpenGrades: (gradeLevel: string, classId: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (message: string, tone?: 'ok' | 'error') => void;
}

const STATUS_OPTIONS: AttendanceStatus[] = ['present', 'late', 'absent', 'excused'];

export function AttendanceView({
  classes,
  students,
  attendance,
  uid,
  canEdit,
  initialGradeFilter,
  initialClassId,
  navigationToken,
  onOpenClassRoster,
  onOpenGrades,
  onRefresh,
  onToast,
}: AttendanceViewProps) {
  const defaultGrade = useMemo(() => {
    if (initialGradeFilter && HIGH_SCHOOL_GRADES.includes(initialGradeFilter as (typeof HIGH_SCHOOL_GRADES)[number])) {
      return initialGradeFilter;
    }
    if (initialClassId) {
      const cls = classes.find((c) => c.id === initialClassId);
      if (cls) return cls.gradeLevel;
    }
    const gradeWithStudents = HIGH_SCHOOL_GRADES.find((gl) =>
      students.some((s) => s.gradeLevel === gl && s.enrollmentStatus === 'active'),
    );
    return gradeWithStudents || 'Grade 9';
  }, [initialGradeFilter, initialClassId, classes, students]);

  const [selectedGrade, setSelectedGrade] = useState<string>(defaultGrade);
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [draft, setDraft] = useState<Record<string, { status: AttendanceStatus; note: string }>>({});
  const [saving, setSaving] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [lastImportTarget, setLastImportTarget] = useState<{ gradeLevel: string; classId: string; date: string } | null>(null);

  useEffect(() => {
    if (navigationToken === undefined) return;
    if (initialGradeFilter && initialGradeFilter !== 'all') {
      setSelectedGrade(initialGradeFilter);
    } else if (initialClassId) {
      const cls = classes.find((c) => c.id === initialClassId);
      if (cls) setSelectedGrade(cls.gradeLevel);
    }
  }, [navigationToken, initialGradeFilter, initialClassId, classes]);

  const classMap = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const studentMap = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);

  // Resolve a backing class ID for the selected grade so Firestore relational rules stay satisfied
  const targetClassId = useMemo(() => {
    if (initialClassId) {
      const match = classMap.get(initialClassId);
      if (match && match.gradeLevel === selectedGrade) return match.id;
    }
    const byGradeClass = classes.find((c) => c.gradeLevel === selectedGrade);
    if (byGradeClass) return byGradeClass.id;
    const fromGradeStudent = students.find(
      (s) => s.gradeLevel === selectedGrade && s.classId && classMap.has(s.classId),
    );
    if (fromGradeStudent) return fromGradeStudent.classId;
    return classes[0]?.id || '';
  }, [classes, classMap, students, selectedGrade, initialClassId]);

  const existingRecordByStudent = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    for (const r of attendance) {
      if (r.date !== date) continue;
      const st = studentMap.get(r.studentId);
      const cls = classMap.get(r.classId);
      const recordGrade = st?.gradeLevel || cls?.gradeLevel || '';
      if (recordGrade === selectedGrade) {
        map.set(r.studentId, r);
      }
    }
    return map;
  }, [attendance, date, selectedGrade, studentMap, classMap]);

  // Include all active students in the selected grade plus anyone with an attendance record on this date
  const gradeStudents = useMemo(() => {
    const seen = new Set<string>();
    const list: Student[] = [];
    for (const s of students) {
      const hasRecord = existingRecordByStudent.has(s.id);
      if ((s.gradeLevel === selectedGrade && s.enrollmentStatus === 'active') || hasRecord) {
        if (!seen.has(s.id)) {
          seen.add(s.id);
          list.push(s);
        }
      }
    }
    return list.sort((a, b) => a.studentCode.localeCompare(b.studentCode, undefined, { numeric: true }));
  }, [students, selectedGrade, existingRecordByStudent]);

  useEffect(() => {
    const next: Record<string, { status: AttendanceStatus; note: string }> = {};
    for (const s of gradeStudents) {
      const existing = existingRecordByStudent.get(s.id);
      next[s.id] = {
        status: existing?.status || 'present',
        note: existing?.note || '',
      };
    }
    setDraft(next);
  }, [gradeStudents, existingRecordByStudent]);

  function markAllPresent() {
    const next: Record<string, { status: AttendanceStatus; note: string }> = {};
    for (const s of gradeStudents) {
      next[s.id] = { status: 'present', note: draft[s.id]?.note || '' };
    }
    setDraft(next);
  }

  async function handleSave() {
    if (gradeStudents.length === 0) return;
    if (!targetClassId) {
      onToast('Create at least one class in Classes before saving attendance.', 'error');
      return;
    }
    setSaving(true);
    try {
      const existingIds = new Set<string>();
      const entries = gradeStudents.map((s) => {
        const recId = `${targetClassId}_${date}_${s.id}`;
        if (existingRecordByStudent.get(s.id)?.id === recId) existingIds.add(recId);
        return {
          studentId: s.id,
          status: draft[s.id]?.status || 'present',
          note: draft[s.id]?.note || '',
        };
      });
      await saveAttendanceBatch(targetClassId, date, entries, existingIds, uid);
      onToast(`Attendance saved for ${selectedGrade} on ${date}.`);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save attendance.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleExport() {
    try {
      await downloadCsvExport({
        entity: 'attendance',
        headers: ['Date', 'Grade', 'Student Code', 'Student Name', 'Status', 'Note'],
        rows: attendance.map((a) => {
          const st = studentMap.get(a.studentId);
          const cls = classMap.get(a.classId);
          return [
            a.date,
            st?.gradeLevel || cls?.gradeLevel || '',
            st?.studentCode || '',
            st ? `${st.firstName} ${st.lastName}` : a.studentId,
            a.status,
            a.note,
          ];
        }),
      });
      onToast('Exported attendance CSV.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Export failed.', 'error');
    }
  }

  const summary = useMemo(() => {
    const counts = { present: 0, late: 0, absent: 0, excused: 0 };
    for (const s of gradeStudents) {
      const st = draft[s.id]?.status || 'present';
      counts[st] += 1;
    }
    return counts;
  }, [gradeStudents, draft]);

  const gradeCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const gl of HIGH_SCHOOL_GRADES) {
      counts[gl] = students.filter((s) => s.gradeLevel === gl && s.enrollmentStatus === 'active').length;
    }
    return counts;
  }, [students]);

  const recentRecords = useMemo(() => {
    return attendance.filter((a) => {
      const st = studentMap.get(a.studentId);
      const cls = classMap.get(a.classId);
      const gl = st?.gradeLevel || cls?.gradeLevel || '';
      return gl === selectedGrade;
    });
  }, [attendance, selectedGrade, studentMap, classMap]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">Attendance</h1>
          <p className="text-sm text-[#64748B] mt-0.5">Daily roll call and history by grade</p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          {canEdit ? (
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-[#334155] bg-white border border-[#E4E7EC] rounded-md hover:bg-[#F8FAFC] whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              Upload list
            </button>
          ) : null}
          <button
            type="button"
            onClick={handleExport}
            disabled={attendance.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-[#334155] bg-white border border-[#E4E7EC] rounded-md hover:bg-[#F8FAFC] disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
          {canEdit ? (
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || gradeStudents.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1B365D] rounded-md hover:bg-[#152B4A] disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving...' : 'Save attendance'}
            </button>
          ) : null}
        </div>
      </div>

      {/* Grade 9 / 10 / 11 / 12 Tabs */}
      <div className="flex items-center gap-1 p-1 bg-[#E4E7EC]/70 rounded-md w-fit overflow-x-auto max-w-full">
        {HIGH_SCHOOL_GRADES.map((gl) => (
          <button
            key={gl}
            type="button"
            onClick={() => setSelectedGrade(gl)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
              selectedGrade === gl ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            {gl} ({gradeCounts[gl] ?? 0})
          </button>
        ))}
      </div>

      {/* Controls */}
      <div className="bg-white border border-[#E4E7EC] rounded-lg p-4 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <label className="block">
            <span className="text-xs font-medium text-[#64748B]">Homeroom grade</span>
            <select
              value={selectedGrade}
              onChange={(e) => setSelectedGrade(e.target.value)}
              className="mt-1 block min-w-[200px] px-3 py-2 text-sm border border-[#E4E7EC] rounded-md bg-white"
            >
              {HIGH_SCHOOL_GRADES.map((gl) => (
                <option key={gl} value={gl}>
                  {gl}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-[#64748B]">Date</span>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="mt-1 block px-3 py-2 text-sm border border-[#E4E7EC] rounded-md font-mono"
            />
          </label>
        </div>

        <div className="flex items-center gap-4 text-xs text-[#475569] tabular-nums">
          <span>Present: <strong className="text-[#15803D]">{summary.present}</strong></span>
          <span>Late: <strong className="text-[#B45309]">{summary.late}</strong></span>
          <span>Absent: <strong className="text-[#B91C1C]">{summary.absent}</strong></span>
          <span>Excused: <strong className="text-[#1B365D]">{summary.excused}</strong></span>
          {canEdit && gradeStudents.length > 0 ? (
            <button
              type="button"
              onClick={markAllPresent}
              className="text-xs font-medium text-[#1B365D] hover:underline whitespace-nowrap cursor-pointer"
            >
              Mark all present
            </button>
          ) : null}
        </div>
      </div>

      {lastImportTarget ? (
        <div className="bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-[#334155]">
            Synced uploaded students to{' '}
            <strong className="text-[#0F172A]">{lastImportTarget.gradeLevel}</strong>{' '}
            for <span className="font-mono">{lastImportTarget.date}</span>. View these records in Classes or Grades.
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onOpenClassRoster(lastImportTarget.gradeLevel, lastImportTarget.classId)}
              className="px-3 py-1.5 text-xs font-medium text-[#1B365D] bg-white border border-[#CBD5E1] rounded-md hover:bg-[#F1F5F9] whitespace-nowrap cursor-pointer"
            >
              View in Classes
            </button>
            <button
              type="button"
              onClick={() => onOpenGrades(lastImportTarget.gradeLevel, lastImportTarget.classId)}
              className="px-3 py-1.5 text-xs font-medium text-white bg-[#1B365D] rounded-md hover:bg-[#152B4A] whitespace-nowrap cursor-pointer"
            >
              View in Grades
            </button>
          </div>
        </div>
      ) : null}

      {/* Roll Call Table */}
      <div className="bg-white border border-[#E4E7EC] rounded-lg overflow-hidden">
        {gradeStudents.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E4E7EC] bg-[#F8FAFC] text-left text-xs font-medium text-[#64748B]">
                  <th className="px-5 py-3">Code</th>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E7EC]">
                {gradeStudents.map((s) => {
                  const row = draft[s.id] || { status: 'present', note: '' };
                  return (
                    <tr key={s.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-5 py-3 font-mono tabular-nums text-xs text-[#475569]">{s.studentCode}</td>
                      <td className="px-4 py-3 font-medium text-[#0F172A] whitespace-nowrap">
                        {s.firstName} {s.lastName}
                      </td>
                      <td className="px-4 py-3">
                        <div className="inline-flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-md">
                          {STATUS_OPTIONS.map((opt) => {
                            const active = row.status === opt;
                            const activeStyle =
                              opt === 'present'
                                ? 'bg-[#15803D] text-white'
                                : opt === 'late'
                                  ? 'bg-[#B45309] text-white'
                                  : opt === 'absent'
                                    ? 'bg-[#B91C1C] text-white'
                                    : 'bg-[#1B365D] text-white';
                            return (
                              <button
                                key={opt}
                                type="button"
                                disabled={!canEdit}
                                onClick={() => setDraft({ ...draft, [s.id]: { ...row, status: opt } })}
                                className={`px-2.5 py-1 text-xs font-medium rounded-sm capitalize transition-colors whitespace-nowrap cursor-pointer disabled:cursor-default ${
                                  active ? activeStyle : 'text-[#475569] hover:text-[#0F172A]'
                                }`}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                      </td>
                      <td className="px-5 py-3">
                        <input
                          type="text"
                          disabled={!canEdit}
                          value={row.note}
                          onChange={(e) => setDraft({ ...draft, [s.id]: { ...row, note: e.target.value } })}
                          placeholder="Optional note"
                          maxLength={240}
                          className="w-full min-w-[180px] px-2.5 py-1.5 text-xs border border-[#E4E7EC] rounded-md disabled:bg-[#F8FAFC]"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-6 py-12 text-center text-sm text-[#64748B]">
            No active students are enrolled in {selectedGrade} yet.
          </div>
        )}
      </div>

      {/* Saved Attendance History for Active Grade */}
      <div className="bg-white border border-[#E4E7EC] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E4E7EC] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#0F172A]">
            Saved Attendance Records · {selectedGrade}
          </h2>
          <span className="text-xs text-[#64748B] tabular-nums">
            {recentRecords.length} {recentRecords.length === 1 ? 'record' : 'records'}
          </span>
        </div>
        {recentRecords.length > 0 ? (
          <div className="overflow-x-auto max-h-72 overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-[#F8FAFC] border-b border-[#E4E7EC] text-left text-xs font-medium text-[#64748B]">
                <tr>
                  <th className="px-5 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Grade</th>
                  <th className="px-4 py-2.5">Roll No.</th>
                  <th className="px-4 py-2.5">Student Name</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-5 py-2.5">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E7EC]">
                {recentRecords.slice(0, 100).map((rec) => {
                  const st = studentMap.get(rec.studentId);
                  const cls = classMap.get(rec.classId);
                  const statusColor =
                    rec.status === 'present'
                      ? 'text-[#15803D]'
                      : rec.status === 'late'
                        ? 'text-[#B45309]'
                        : rec.status === 'absent'
                          ? 'text-[#B91C1C]'
                          : 'text-[#1B365D]';
                  return (
                    <tr key={rec.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-5 py-2.5 font-mono tabular-nums text-xs text-[#475569] whitespace-nowrap">{rec.date}</td>
                      <td className="px-4 py-2.5 text-xs text-[#475569] whitespace-nowrap">{st?.gradeLevel || cls?.gradeLevel || selectedGrade}</td>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-xs text-[#475569] whitespace-nowrap">{st?.studentCode || '—'}</td>
                      <td className="px-4 py-2.5 font-medium text-[#0F172A] whitespace-nowrap">
                        {st ? `${st.firstName} ${st.lastName}` : rec.studentId}
                      </td>
                      <td className={`px-4 py-2.5 text-xs font-semibold capitalize whitespace-nowrap ${statusColor}`}>
                        {rec.status}
                      </td>
                      <td className="px-5 py-2.5 text-xs text-[#64748B]">{rec.note || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-6 py-8 text-center text-xs text-[#64748B]">
            No saved attendance records for {selectedGrade} yet.
          </div>
        )}
      </div>

      <StudentCsvImportModal
        open={importOpen}
        mode="attendance"
        classes={classes}
        students={students}
        attendance={attendance}
        defaultClassId={targetClassId}
        defaultGrade={selectedGrade}
        defaultDate={date}
        uid={uid}
        onClose={() => setImportOpen(false)}
        onImported={async (ctx) => {
          if (HIGH_SCHOOL_GRADES.includes(ctx.gradeLevel as (typeof HIGH_SCHOOL_GRADES)[number])) {
            setSelectedGrade(ctx.gradeLevel);
          }
          if (ctx.date) setDate(ctx.date);
          if (ctx.classId && !ctx.partial) {
            setLastImportTarget({
              gradeLevel: ctx.gradeLevel,
              classId: ctx.classId,
              date: ctx.date || date,
            });
          }
          await onRefresh();
        }}
        onToast={onToast}
      />
    </div>
  );
}
