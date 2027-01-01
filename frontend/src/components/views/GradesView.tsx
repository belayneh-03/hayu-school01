import React, { useEffect, useMemo, useState } from 'react';
import { Download, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import type { AttendanceRecord, GradeCategory, GradeRecord, SchoolClass, Student } from '../../types/school';
import { gradeFormSchema, HIGH_SCHOOL_GRADES } from '../../lib/schemas';
import { createGrade, deleteGrade, updateGrade } from '../../lib/schoolService';
import { downloadCsvExport } from '../../lib/api';
import { ConfirmDialog, Modal } from '../ui/Modal';
import { StudentCsvImportModal } from '../StudentCsvImportModal';

interface GradesViewProps {
  grades: GradeRecord[];
  students: Student[];
  classes: SchoolClass[];
  attendance: AttendanceRecord[];
  currentTerm: string;
  uid: string;
  canEdit: boolean;
  initialGradeFilter?: string;
  initialClassFilter?: string;
  navigationToken?: number;
  onRefresh: () => Promise<void>;
  onToast: (message: string, tone?: 'ok' | 'error') => void;
}

function letterForPct(pct: number): string {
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

export function GradesView({
  grades,
  students,
  classes,
  attendance,
  currentTerm,
  uid,
  canEdit,
  initialGradeFilter,
  initialClassFilter,
  navigationToken,
  onRefresh,
  onToast,
}: GradesViewProps) {
  const [gradeFilter, setGradeFilter] = useState<'all' | string>(initialGradeFilter || 'all');
  const [classFilter, setClassFilter] = useState(initialClassFilter || 'all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<GradeRecord | null>(null);
  const [form, setForm] = useState({
    studentId: '',
    classId: '',
    assessmentTitle: '',
    category: 'exam' as GradeCategory,
    score: 0,
    maxScore: 100,
    term: currentTerm,
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<GradeRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  useEffect(() => {
    if (navigationToken === undefined) return;
    if (initialGradeFilter) setGradeFilter(initialGradeFilter);
    if (initialClassFilter) setClassFilter(initialClassFilter);
  }, [navigationToken, initialGradeFilter, initialClassFilter]);

  const studentMap = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);
  const classMap = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);

  const filtered = useMemo(
    () =>
      grades.filter((g) => {
        const cls = classMap.get(g.classId);
        const st = studentMap.get(g.studentId);
        const gradeLevel = st?.gradeLevel || cls?.gradeLevel || '';
        if (gradeFilter !== 'all' && gradeLevel !== gradeFilter) return false;
        if (classFilter !== 'all' && g.classId !== classFilter) return false;
        return true;
      }),
    [grades, gradeFilter, classFilter, classMap, studentMap],
  );

  const gradeCounts = useMemo(() => {
    const counts: Record<string, number> = { all: grades.length };
    for (const gl of HIGH_SCHOOL_GRADES) counts[gl] = 0;
    for (const g of grades) {
      const gl = studentMap.get(g.studentId)?.gradeLevel || classMap.get(g.classId)?.gradeLevel || '';
      if (counts[gl] !== undefined) counts[gl] += 1;
    }
    return counts;
  }, [grades, studentMap, classMap]);

  function openCreate(preselectStudent?: Student) {
    setEditing(null);
    const defaultStudent = preselectStudent || students[0];
    setForm({
      studentId: defaultStudent?.id || '',
      classId:
        classFilter !== 'all'
          ? classFilter
          : preselectStudent?.classId || defaultStudent?.classId || classes[0]?.id || '',
      assessmentTitle: '',
      category: 'exam',
      score: 85,
      maxScore: 100,
      term: currentTerm,
    });
    setFormError(null);
    setModalOpen(true);
  }

  // Include students enrolled in this class OR linked via uploaded attendance/grade records
  const attendanceStudentIdsByClass = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const a of attendance) {
      let set = map.get(a.classId);
      if (!set) {
        set = new Set<string>();
        map.set(a.classId, set);
      }
      set.add(a.studentId);
    }
    return map;
  }, [attendance]);

  const gradeStudentIdsByClass = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const g of grades) {
      let set = map.get(g.classId);
      if (!set) {
        set = new Set<string>();
        map.set(g.classId, set);
      }
      set.add(g.studentId);
    }
    return map;
  }, [grades]);

  const rosterStudents = useMemo(() => {
    return students
      .filter((s) => {
        const linkedInClass =
          classFilter === 'all'
            ? true
            : s.classId === classFilter ||
              Boolean(attendanceStudentIdsByClass.get(classFilter)?.has(s.id)) ||
              Boolean(gradeStudentIdsByClass.get(classFilter)?.has(s.id));
        if (!linkedInClass) return false;
        if (s.enrollmentStatus !== 'active') {
          const hasActivity =
            classFilter !== 'all'
              ? Boolean(attendanceStudentIdsByClass.get(classFilter)?.has(s.id)) ||
                Boolean(gradeStudentIdsByClass.get(classFilter)?.has(s.id))
              : false;
          if (!hasActivity) return false;
        }
        if (gradeFilter !== 'all') {
          if (classFilter !== 'all') {
            const cls = classMap.get(classFilter);
            if (s.gradeLevel !== gradeFilter && cls?.gradeLevel !== gradeFilter) return false;
          } else if (s.gradeLevel !== gradeFilter) {
            const inGradeClass = Array.from(attendanceStudentIdsByClass.entries()).some(
              ([cid, ids]) => classMap.get(cid)?.gradeLevel === gradeFilter && ids.has(s.id),
            );
            if (!inGradeClass) return false;
          }
        }
        return true;
      })
      .sort((a, b) => a.studentCode.localeCompare(b.studentCode, undefined, { numeric: true }));
  }, [students, classFilter, gradeFilter, attendanceStudentIdsByClass, gradeStudentIdsByClass, classMap]);

  function openEdit(g: GradeRecord) {
    setEditing(g);
    setForm({
      studentId: g.studentId,
      classId: g.classId,
      assessmentTitle: g.assessmentTitle,
      category: g.category,
      score: g.score,
      maxScore: g.maxScore,
      term: g.term,
    });
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const parsed = gradeFormSchema.safeParse(form);
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message || 'Check grade fields.');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await updateGrade(
          editing.id,
          {
            assessmentTitle: parsed.data.assessmentTitle,
            category: parsed.data.category,
            score: parsed.data.score,
            maxScore: parsed.data.maxScore,
            term: parsed.data.term,
          },
          uid,
        );
        onToast('Grade updated.');
      } else {
        await createGrade(parsed.data, uid);
        onToast('Grade recorded.');
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save grade.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteGrade(deleteTarget.id);
      setDeleteTarget(null);
      onToast('Grade entry deleted.');
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not delete grade.', 'error');
    } finally {
      setDeleting(false);
    }
  }

  async function handleExport() {
    try {
      await downloadCsvExport({
        entity: 'grades',
        headers: ['Student', 'Class', 'Assessment', 'Category', 'Score', 'Max Score', 'Percentage', 'Letter', 'Term'],
        rows: filtered.map((g) => {
          const st = studentMap.get(g.studentId);
          const pct = g.maxScore > 0 ? Number(((g.score / g.maxScore) * 100).toFixed(1)) : 0;
          return [
            st ? `${st.firstName} ${st.lastName}` : g.studentId,
            classMap.get(g.classId)?.name || g.classId,
            g.assessmentTitle,
            g.category,
            g.score,
            g.maxScore,
            `${pct}%`,
            letterForPct(pct),
            g.term,
          ];
        }),
      });
      onToast('Exported grades CSV.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Export failed.', 'error');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">Grades</h1>
          <p className="text-sm text-[#64748B] mt-0.5 tabular-nums">{filtered.length} recorded assessments</p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          {canEdit ? (
            <button type="button" onClick={() => setImportOpen(true)} className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-[#334155] bg-white border border-[#E4E7EC] rounded-md hover:bg-[#F8FAFC] whitespace-nowrap cursor-pointer">
              <Upload className="w-4 h-4" />
              Upload list
            </button>
          ) : null}
          <button type="button" onClick={handleExport} disabled={filtered.length === 0} className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-[#334155] bg-white border border-[#E4E7EC] rounded-md hover:bg-[#F8FAFC] disabled:opacity-50 whitespace-nowrap cursor-pointer">
            <Download className="w-4 h-4" />
            Export CSV
          </button>
          {canEdit ? (
            <button type="button" onClick={() => openCreate()} disabled={students.length === 0 || classes.length === 0} className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1B365D] rounded-md hover:bg-[#152B4A] disabled:opacity-50 whitespace-nowrap cursor-pointer">
              <Plus className="w-4 h-4" />
              Record grade
            </button>
          ) : null}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#E4E7EC]/70 rounded-md w-fit overflow-x-auto max-w-full">
          {(['all', ...HIGH_SCHOOL_GRADES] as const).map((gl) => (
            <button
              key={gl}
              type="button"
              onClick={() => {
                setGradeFilter(gl);
                setClassFilter('all');
              }}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                gradeFilter === gl ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              {gl === 'all' ? 'All Grades' : gl} ({gradeCounts[gl] ?? 0})
            </button>
          ))}
        </div>
        <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)} className="px-3 py-2 text-sm border border-[#E4E7EC] rounded-md bg-white w-fit">
          <option value="all">All classes</option>
          {classes
            .filter((c) => gradeFilter === 'all' || c.gradeLevel === gradeFilter)
            .map((c) => (
              <option key={c.id} value={c.id}>{c.name} ({c.gradeLevel})</option>
            ))}
        </select>
      </div>

      <div className="bg-white border border-[#E4E7EC] rounded-lg overflow-hidden">
        {filtered.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E4E7EC] bg-[#F8FAFC] text-left text-xs font-medium text-[#64748B]">
                  <th className="px-5 py-3">Student</th>
                  <th className="px-4 py-3">Class</th>
                  <th className="px-4 py-3">Assessment</th>
                  <th className="px-4 py-3">Term</th>
                  <th className="px-4 py-3 text-right">Score</th>
                  <th className="px-4 py-3 text-right">Grade</th>
                  {canEdit ? <th className="px-5 py-3 text-right">Actions</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E7EC]">
                {filtered.map((g) => {
                  const st = studentMap.get(g.studentId);
                  const cls = classMap.get(g.classId);
                  const pct = g.maxScore > 0 ? Number(((g.score / g.maxScore) * 100).toFixed(1)) : 0;
                  const letter = letterForPct(pct);
                  return (
                    <tr key={g.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-5 py-3 font-medium text-[#0F172A] whitespace-nowrap">
                        {st ? `${st.firstName} ${st.lastName}` : g.studentId}{' '}
                        <span className="text-xs font-normal text-[#64748B]">· {st?.gradeLevel || cls?.gradeLevel || '—'}</span>
                      </td>
                      <td className="px-4 py-3 text-[#475569] whitespace-nowrap">{cls?.name || 'Class'}</td>
                      <td className="px-4 py-3 text-[#0F172A]">
                        {g.assessmentTitle}{' '}
                        <span className="text-xs text-[#64748B] capitalize">· {g.category}</span>
                      </td>
                      <td className="px-4 py-3 text-[#475569] whitespace-nowrap">{g.term}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#0F172A] whitespace-nowrap">
                        {g.score} / {g.maxScore}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className="font-semibold text-[#0F172A]">{letter}</span>{' '}
                        <span className="text-xs text-[#64748B]">({pct}%)</span>
                      </td>
                      {canEdit ? (
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button type="button" onClick={() => openEdit(g)} className="p-1.5 text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-md cursor-pointer">
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button type="button" onClick={() => setDeleteTarget(g)} className="p-1.5 text-[#475569] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md cursor-pointer">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-6 py-12 text-center text-sm text-[#64748B]">No grade entries recorded yet.</div>
        )}
      </div>

      <Modal open={modalOpen} title={editing ? 'Edit grade' : 'Record grade'} onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError ? <div className="p-3 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">{formError}</div> : null}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block sm:col-span-2">
              <span className="text-xs font-medium text-[#334155]">Student</span>
              <select disabled={Boolean(editing)} value={form.studentId} onChange={(e) => setForm({ ...form, studentId: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md bg-white disabled:bg-[#F8FAFC]">
                {students.map((s) => (
                  <option key={s.id} value={s.id}>{s.firstName} {s.lastName} ({s.studentCode})</option>
                ))}
              </select>
            </label>
            <label className="block sm:col-span-2">
              <span className="text-xs font-medium text-[#334155]">Class</span>
              <select disabled={Boolean(editing)} value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md bg-white disabled:bg-[#F8FAFC]">
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} ({c.gradeLevel})</option>
                ))}
              </select>
            </label>
            <label className="block sm:col-span-2">
              <span className="text-xs font-medium text-[#334155]">Assessment title</span>
              <input type="text" required value={form.assessmentTitle} onChange={(e) => setForm({ ...form, assessmentTitle: e.target.value })} placeholder="Midterm Exam" className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md" />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Category</span>
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as GradeCategory })} className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md bg-white">
                <option value="exam">Exam</option>
                <option value="quiz">Quiz</option>
                <option value="assignment">Assignment</option>
                <option value="project">Project</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Term</span>
              <input type="text" required value={form.term} onChange={(e) => setForm({ ...form, term: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md" />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Score</span>
              <input type="number" step="0.5" min={0} required value={form.score} onChange={(e) => setForm({ ...form, score: Number(e.target.value) })} className="mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#E4E7EC] rounded-md" />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Max score</span>
              <input type="number" step="0.5" min={1} max={1000} required value={form.maxScore} onChange={(e) => setForm({ ...form, maxScore: Number(e.target.value) })} className="mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#E4E7EC] rounded-md" />
            </label>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm font-medium text-[#334155] border border-[#E4E7EC] rounded-md">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-medium text-white bg-[#1B365D] rounded-md disabled:opacity-60">{saving ? 'Saving...' : 'Save grade'}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete grade entry?"
        description={`This deletes "${deleteTarget?.assessmentTitle}".`}
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* Enrolled Student Roster for Active Grade / Class — shows uploaded Name & Roll No. even before scores are entered */}
      {rosterStudents.length > 0 ? (
        <div className="bg-white border border-[#E4E7EC] rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E4E7EC] flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Student Roster {gradeFilter !== 'all' ? `· ${gradeFilter}` : ''}
                {classFilter !== 'all' && classMap.get(classFilter) ? ` · ${classMap.get(classFilter)!.name}` : ''}
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Enrolled and uploaded students ready for grading
              </p>
            </div>
            <span className="text-xs text-[#64748B] tabular-nums">
              {rosterStudents.length} {rosterStudents.length === 1 ? 'student' : 'students'}
            </span>
          </div>
          <div className="overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-[#F8FAFC] border-b border-[#E4E7EC] text-left text-xs font-medium text-[#64748B]">
                <tr>
                  <th className="px-5 py-2.5">Roll No.</th>
                  <th className="px-4 py-2.5">Student Name</th>
                  <th className="px-4 py-2.5">Grade · Class</th>
                  <th className="px-4 py-2.5">Attendance</th>
                  <th className="px-4 py-2.5 text-right">Scores</th>
                  {canEdit ? <th className="px-5 py-2.5 text-right">Action</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E7EC]">
                {rosterStudents.map((st) => {
                  const stGrades = grades.filter(
                    (g) => g.studentId === st.id && (classFilter === 'all' || g.classId === classFilter),
                  );
                  const stAtt = attendance.filter(
                    (a) => a.studentId === st.id && (classFilter === 'all' || a.classId === classFilter),
                  );
                  const presentCount = stAtt.filter((a) => a.status === 'present').length;
                  const lateCount = stAtt.filter((a) => a.status === 'late').length;
                  const absentCount = stAtt.filter((a) => a.status === 'absent').length;
                  const latestAtt = stAtt.length > 0 ? stAtt.reduce((latest, cur) => (cur.date > latest.date ? cur : latest)) : null;
                  const avgPct =
                    stGrades.length > 0
                      ? Number(
                          (
                            stGrades.reduce((sum, g) => sum + (g.maxScore > 0 ? (g.score / g.maxScore) * 100 : 0), 0) /
                            stGrades.length
                          ).toFixed(1),
                        )
                      : null;
                  const displayClass =
                    classFilter !== 'all' ? classMap.get(classFilter) : classMap.get(st.classId);
                  return (
                    <tr key={st.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-5 py-2.5 font-mono tabular-nums text-xs text-[#475569] whitespace-nowrap">{st.studentCode}</td>
                      <td className="px-4 py-2.5 font-medium text-[#0F172A] whitespace-nowrap">{st.firstName} {st.lastName}</td>
                      <td className="px-4 py-2.5 text-[#475569] whitespace-nowrap">
                        {st.gradeLevel} · {displayClass?.name || 'Unassigned'}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-[#475569] whitespace-nowrap tabular-nums">
                        {stAtt.length > 0 ? (
                          <span>
                            <span className="text-[#15803D] font-medium">{presentCount}P</span>
                            {lateCount > 0 ? <span className="text-[#B45309]"> · {lateCount}L</span> : null}
                            {absentCount > 0 ? <span className="text-[#B91C1C]"> · {absentCount}A</span> : null}
                            {latestAtt ? <span className="text-[#64748B]"> ({latestAtt.date})</span> : null}
                          </span>
                        ) : (
                          <span className="text-[#94A3B8]">—</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-xs text-[#0F172A] whitespace-nowrap">
                        {avgPct !== null ? `${avgPct}% (${stGrades.length})` : 'No scores yet'}
                      </td>
                      {canEdit ? (
                        <td className="px-5 py-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openCreate(st)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#1B365D] hover:bg-[#F1F5F9] rounded-md cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Enter score
                          </button>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      <StudentCsvImportModal
        open={importOpen}
        mode="grades"
        classes={classes}
        students={students}
        defaultClassId={classFilter !== 'all' ? classFilter : classes[0]?.id || ''}
        defaultGrade={gradeFilter !== 'all' ? gradeFilter : 'Grade 9'}
        defaultTerm={currentTerm}
        uid={uid}
        onClose={() => setImportOpen(false)}
        onImported={async (ctx) => {
          if (HIGH_SCHOOL_GRADES.includes(ctx.gradeLevel as (typeof HIGH_SCHOOL_GRADES)[number])) {
            setGradeFilter(ctx.gradeLevel);
          }
          if (ctx.classId) setClassFilter(ctx.classId);
          await onRefresh();
        }}
        onToast={onToast}
      />
    </div>
  );
}
