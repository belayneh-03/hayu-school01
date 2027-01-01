import React, { useEffect, useMemo, useState } from 'react';
import { CalendarCheck2, Download, GraduationCap, Pencil, Plus, Trash2, Users } from 'lucide-react';
import type { AttendanceRecord, GradeRecord, SchoolClass, Student, Teacher } from '../../types/school';
import { classFormSchema, CORE_SUBJECTS, HIGH_SCHOOL_GRADES } from '../../lib/schemas';
import { applyCoreSubjectClasses, createClass, deleteClass, updateClass } from '../../lib/schoolService';
import { downloadCsvExport } from '../../lib/api';
import { ConfirmDialog, Modal } from '../ui/Modal';

interface ClassesViewProps {
  classes: SchoolClass[];
  teachers: Teacher[];
  students: Student[];
  attendance: AttendanceRecord[];
  grades: GradeRecord[];
  uid: string;
  isAdmin: boolean;
  isStudent?: boolean;
  initialGradeFilter?: string;
  initialRosterClassId?: string;
  navigationToken?: number;
  onOpenAttendance: (gradeLevel: string, classId: string) => void;
  onOpenGrades: (gradeLevel: string, classId: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (message: string, tone?: 'ok' | 'error') => void;
}

const EMPTY_FORM = {
  classCode: '',
  name: 'English',
  gradeLevel: 'Grade 9',
  subject: 'English',
  teacherId: '',
  room: '',
  schedule: '',
  capacity: 35,
};

export function ClassesView({
  classes,
  teachers,
  students,
  attendance,
  grades,
  uid,
  isAdmin,
  isStudent = false,
  initialGradeFilter,
  initialRosterClassId,
  navigationToken,
  onOpenAttendance,
  onOpenGrades,
  onRefresh,
  onToast,
}: ClassesViewProps) {
  const [gradeFilter, setGradeFilter] = useState<'all' | string>(initialGradeFilter || 'all');
  const [subjectFilter, setSubjectFilter] = useState<'all' | string>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SchoolClass | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [syncingSubjects, setSyncingSubjects] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SchoolClass | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [rosterClassId, setRosterClassId] = useState<string | null>(initialRosterClassId || null);

  useEffect(() => {
    if (navigationToken === undefined) return;
    if (initialGradeFilter) setGradeFilter(initialGradeFilter);
    if (initialRosterClassId) setRosterClassId(initialRosterClassId);
  }, [navigationToken, initialGradeFilter, initialRosterClassId]);

  const visibleClasses = useMemo(
    () =>
      classes.filter((c) => {
        if (gradeFilter !== 'all' && c.gradeLevel !== gradeFilter) return false;
        if (subjectFilter !== 'all' && c.subject.toLowerCase() !== subjectFilter.toLowerCase()) return false;
        return true;
      }),
    [classes, gradeFilter, subjectFilter],
  );

  const teacherMap = useMemo(() => new Map(teachers.map((t) => [t.id, t])), [teachers]);
  const studentMap = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);

  // Combine students assigned to a class AND students with uploaded attendance or grade records in that class
  const classRosterMap = useMemo(() => {
    const map = new Map<string, Student[]>();
    const seenByClass = new Map<string, Set<string>>();

    function addToClass(classId: string, student: Student) {
      if (!classId) return;
      let seen = seenByClass.get(classId);
      let list = map.get(classId);
      if (!seen) {
        seen = new Set<string>();
        seenByClass.set(classId, seen);
      }
      if (!list) {
        list = [];
        map.set(classId, list);
      }
      if (!seen.has(student.id)) {
        seen.add(student.id);
        list.push(student);
      }
    }

    for (const s of students) {
      if (s.classId && s.enrollmentStatus === 'active') {
        addToClass(s.classId, s);
      }
    }
    for (const a of attendance) {
      const st = studentMap.get(a.studentId);
      if (st) addToClass(a.classId, st);
    }
    for (const g of grades) {
      const st = studentMap.get(g.studentId);
      if (st) addToClass(g.classId, st);
    }

    for (const list of map.values()) {
      list.sort((a, b) => a.studentCode.localeCompare(b.studentCode, undefined, { numeric: true }));
    }
    return map;
  }, [students, attendance, grades, studentMap]);

  const enrollmentCount = useMemo(() => {
    const map = new Map<string, number>();
    for (const [cid, list] of classRosterMap.entries()) {
      map.set(cid, list.length);
    }
    return map;
  }, [classRosterMap]);

  const rosterClass = useMemo(
    () => (rosterClassId ? classes.find((c) => c.id === rosterClassId) || null : null),
    [rosterClassId, classes],
  );
  const rosterStudents = useMemo(
    () => (rosterClassId ? classRosterMap.get(rosterClassId) || [] : []),
    [rosterClassId, classRosterMap],
  );

  function openCreate() {
    setEditing(null);
    setForm({ ...EMPTY_FORM, classCode: `CLS-${101 + classes.length}`, teacherId: teachers[0]?.id || '' });
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(cls: SchoolClass) {
    setEditing(cls);
    setForm({
      classCode: cls.classCode,
      name: cls.name,
      gradeLevel: cls.gradeLevel,
      subject: cls.subject,
      teacherId: cls.teacherId,
      room: cls.room,
      schedule: cls.schedule,
      capacity: cls.capacity,
    });
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const parsed = classFormSchema.safeParse(form);
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message || 'Check form fields.');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        const { classCode: _ignore, ...updatable } = parsed.data;
        await updateClass(editing.id, updatable);
        onToast('Class updated.');
      } else {
        await createClass(parsed.data, uid);
        onToast('Class created.');
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save class.');
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteClass(deleteTarget.id);
      setDeleteTarget(null);
      onToast('Class deleted.');
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not delete class.', 'error');
    } finally {
      setDeleting(false);
    }
  }

  async function handleExport() {
    try {
      await downloadCsvExport({
        entity: 'classes',
        headers: ['Code', 'Name', 'Grade', 'Subject', 'Teacher', 'Room', 'Schedule', 'Enrolled', 'Capacity'],
        rows: classes.map((c) => {
          const t = teacherMap.get(c.teacherId);
          return [
            c.classCode,
            c.name,
            c.gradeLevel,
            c.subject,
            t ? `${t.firstName} ${t.lastName}` : 'Unassigned',
            c.room,
            c.schedule,
            enrollmentCount.get(c.id) || 0,
            c.capacity,
          ];
        }),
      });
      onToast('Exported classes CSV.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Export failed.', 'error');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">Classes</h1>
          <p className="text-sm text-[#64748B] mt-0.5 tabular-nums">
            {isStudent
              ? `${visibleClasses.length} ${visibleClasses.length === 1 ? 'class section' : 'class sections'} · Read-only`
              : `${classes.length} active sections`}
          </p>
        </div>
        {!isStudent ? (
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {isAdmin ? (
              <button
                type="button"
                disabled={syncingSubjects}
                onClick={async () => {
                  setSyncingSubjects(true);
                  try {
                    await applyCoreSubjectClasses(
                      uid,
                      classes,
                      gradeFilter !== 'all' ? gradeFilter : 'Grade 10',
                    );
                    onToast('Classes updated to English, Maths, IT, Physics, Chemistry, and Biology.');
                    await onRefresh();
                  } catch (err) {
                    onToast(err instanceof Error ? err.message : 'Could not update classes.', 'error');
                  } finally {
                    setSyncingSubjects(false);
                  }
                }}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-[#1B365D] bg-white border border-[#CBD5E1] rounded-md hover:bg-[#F8FAFC] disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                {syncingSubjects ? 'Updating...' : 'Apply 6 core subjects'}
              </button>
            ) : null}
            <button type="button" onClick={handleExport} disabled={classes.length === 0} className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-[#334155] bg-white border border-[#E4E7EC] rounded-md hover:bg-[#F8FAFC] disabled:opacity-50 whitespace-nowrap cursor-pointer">
              <Download className="w-4 h-4" />
              Export CSV
            </button>
            {isAdmin ? (
              <button type="button" onClick={openCreate} className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1B365D] rounded-md hover:bg-[#152B4A] whitespace-nowrap cursor-pointer">
                <Plus className="w-4 h-4" />
                New class
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Grade 9 / 10 / 11 / 12 Tabs + Subject Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#E4E7EC]/70 rounded-md w-fit overflow-x-auto max-w-full">
          {(['all', ...HIGH_SCHOOL_GRADES] as const).map((g) => {
            const count = g === 'all' ? classes.length : classes.filter((c) => c.gradeLevel === g).length;
            return (
              <button
                key={g}
                type="button"
                onClick={() => setGradeFilter(g)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                  gradeFilter === g ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {g === 'all' ? 'All Grades' : g} ({count})
              </button>
            );
          })}
        </div>
        <select
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-[#E4E7EC] rounded-md bg-white w-fit"
        >
          <option value="all">All subjects</option>
          {CORE_SUBJECTS.map((sub) => (
            <option key={sub} value={sub}>{sub}</option>
          ))}
        </select>
      </div>

      {visibleClasses.length > 0 ? (
        <div className="space-y-6">
          {(gradeFilter === 'all' ? HIGH_SCHOOL_GRADES : [gradeFilter]).map((grade) => {
            const group = visibleClasses.filter((c) => c.gradeLevel === grade);
            if (group.length === 0) return null;
            return (
              <section key={grade} className="space-y-3">
                <div className="flex items-baseline justify-between border-b border-[#E4E7EC] pb-2">
                  <h2 className="text-sm font-semibold text-[#0F172A]">{grade}</h2>
                  <span className="text-xs text-[#64748B] tabular-nums">
                    {group.length} {group.length === 1 ? 'section' : 'sections'}
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {group.map((cls) => {
                    const teacher = teacherMap.get(cls.teacherId);
                    const enrolled = enrollmentCount.get(cls.id) || 0;
                    const fillPct = cls.capacity > 0 ? Math.min(100, Math.round((enrolled / cls.capacity) * 100)) : 0;
                    return (
                      <div key={cls.id} className="bg-white border border-[#E4E7EC] rounded-lg p-5 flex flex-col justify-between gap-4">
                        <div>
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className="text-xs text-[#64748B] font-mono tabular-nums">
                                {cls.classCode} · {cls.gradeLevel}
                              </p>
                              <h3 className="text-base font-semibold text-[#0F172A] mt-0.5">{cls.name}</h3>
                            </div>
                            {isAdmin && !isStudent ? (
                              <div className="flex items-center gap-1 shrink-0">
                                <button type="button" onClick={() => openEdit(cls)} className="p-1.5 text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-md cursor-pointer">
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button type="button" onClick={() => setDeleteTarget(cls)} className="p-1.5 text-[#475569] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md cursor-pointer">
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            ) : null}
                          </div>
                          <div className="mt-3 space-y-1 text-xs text-[#475569]">
                            <p>Subject: <span className="text-[#0F172A] font-medium">{cls.subject}</span></p>
                            {!isStudent ? (
                              <p>Instructor: <span className="text-[#0F172A] font-medium">{teacher ? `${teacher.firstName} ${teacher.lastName}` : 'Unassigned'}</span></p>
                            ) : null}
                            <p>{cls.room || 'Room TBD'} · {cls.schedule || 'Schedule TBD'}</p>
                            {isStudent ? (
                              <p>Capacity: <span className="text-[#0F172A] font-medium tabular-nums">{cls.capacity} seats</span></p>
                            ) : null}
                          </div>
                        </div>
                        {!isStudent ? (
                          <div className="space-y-3">
                            <div>
                              <div className="flex items-center justify-between text-xs text-[#64748B] mb-1.5 tabular-nums">
                                <span>Students</span>
                                <span>{enrolled} / {cls.capacity} seats ({fillPct}%)</span>
                              </div>
                              <div className="h-1.5 bg-[#E4E7EC] rounded-sm overflow-hidden">
                                <div className="h-full bg-[#1B365D]" style={{ width: `${fillPct}%` }} />
                              </div>
                            </div>
                            <div className="flex items-center gap-2 pt-1 border-t border-[#F1F5F9]">
                              <button
                                type="button"
                                onClick={() => setRosterClassId(cls.id)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#1B365D] hover:bg-[#F1F5F9] rounded-md whitespace-nowrap cursor-pointer"
                              >
                                <Users className="w-3.5 h-3.5" />
                                View students
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenAttendance(cls.gradeLevel, cls.id)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-md whitespace-nowrap cursor-pointer"
                              >
                                <CalendarCheck2 className="w-3.5 h-3.5" />
                                Attendance
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenGrades(cls.gradeLevel, cls.id)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-md whitespace-nowrap cursor-pointer"
                              >
                                <GraduationCap className="w-3.5 h-3.5" />
                                Grades
                              </button>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="bg-white border border-[#E4E7EC] rounded-lg px-6 py-12 text-center text-sm text-[#64748B]">
          No classes scheduled for {gradeFilter === 'all' ? 'this school' : gradeFilter} yet.
        </div>
      )}

      {!isStudent ? (
        <>
          <Modal open={modalOpen} title={editing ? 'Edit class' : 'Create class'} onClose={() => setModalOpen(false)} size="lg">
            <form onSubmit={handleSubmit} className="space-y-4">
              {formError ? <div className="p-3 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">{formError}</div> : null}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block">
                  <span className="text-xs font-medium text-[#334155]">Class code</span>
                  <input type="text" required disabled={Boolean(editing)} value={form.classCode} onChange={(e) => setForm({ ...form, classCode: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#E4E7EC] rounded-md disabled:bg-[#F8FAFC]" />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#334155]">Class name</span>
                  <input type="text" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md" />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#334155]">Subject</span>
                  <select
                    value={form.subject}
                    onChange={(e) => {
                      const nextSubject = e.target.value;
                      const wasMatchingOld = CORE_SUBJECTS.some((s) => s === form.name) || !form.name;
                      setForm({
                        ...form,
                        subject: nextSubject,
                        name: wasMatchingOld ? nextSubject : form.name,
                      });
                    }}
                    className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md bg-white"
                  >
                    {!CORE_SUBJECTS.some((s) => s === form.subject) && form.subject ? (
                      <option value={form.subject}>{form.subject} (current)</option>
                    ) : null}
                    {CORE_SUBJECTS.map((sub) => (
                      <option key={sub} value={sub}>{sub}</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#334155]">Grade level</span>
                  <select value={form.gradeLevel} onChange={(e) => setForm({ ...form, gradeLevel: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md bg-white">
                    {HIGH_SCHOOL_GRADES.map((g) => (
                      <option key={g} value={g}>{g}</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#334155]">Assigned teacher</span>
                  <select value={form.teacherId} onChange={(e) => setForm({ ...form, teacherId: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md bg-white">
                    <option value="">Unassigned</option>
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>{t.firstName} {t.lastName} ({t.department})</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#334155]">Capacity</span>
                  <input type="number" min={1} max={500} required value={form.capacity} onChange={(e) => setForm({ ...form, capacity: Number(e.target.value) })} className="mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#E4E7EC] rounded-md" />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#334155]">Room</span>
                  <input type="text" value={form.room} onChange={(e) => setForm({ ...form, room: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md" />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#334155]">Schedule</span>
                  <input type="text" value={form.schedule} onChange={(e) => setForm({ ...form, schedule: e.target.value })} placeholder="Mon / Wed · 09:00" className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md" />
                </label>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm font-medium text-[#334155] border border-[#E4E7EC] rounded-md">Cancel</button>
                <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-medium text-white bg-[#1B365D] rounded-md disabled:opacity-60">{saving ? 'Saving...' : 'Save class'}</button>
              </div>
            </form>
          </Modal>

          <Modal
            open={Boolean(rosterClass)}
            title={rosterClass ? `${rosterClass.name} (${rosterClass.gradeLevel})` : 'Class Roster'}
            subtitle={
              rosterClass
                ? `${rosterStudents.length} ${rosterStudents.length === 1 ? 'student' : 'students'} linked by enrollment, attendance, or grades`
                : undefined
            }
            onClose={() => setRosterClassId(null)}
            size="xl"
          >
            {rosterClass ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-[#64748B] font-mono tabular-nums">
                    {rosterClass.classCode} · Subject: {rosterClass.subject}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setRosterClassId(null);
                        onOpenAttendance(rosterClass.gradeLevel, rosterClass.id);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#334155] bg-white border border-[#E4E7EC] rounded-md hover:bg-[#F8FAFC] whitespace-nowrap cursor-pointer"
                    >
                      <CalendarCheck2 className="w-3.5 h-3.5" />
                      Open attendance
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRosterClassId(null);
                        onOpenGrades(rosterClass.gradeLevel, rosterClass.id);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#1B365D] rounded-md hover:bg-[#152B4A] whitespace-nowrap cursor-pointer"
                    >
                      <GraduationCap className="w-3.5 h-3.5" />
                      Open grades
                    </button>
                  </div>
                </div>

                {rosterStudents.length > 0 ? (
                  <div className="border border-[#E4E7EC] rounded-md overflow-x-auto max-h-96 overflow-y-auto">
                    <table className="w-full text-sm">
                      <thead className="sticky top-0 bg-[#F8FAFC] border-b border-[#E4E7EC] text-left text-xs font-medium text-[#64748B]">
                        <tr>
                          <th className="px-4 py-2.5">Roll No.</th>
                          <th className="px-4 py-2.5">Student Name</th>
                          <th className="px-4 py-2.5">Grade</th>
                          <th className="px-4 py-2.5">Attendance</th>
                          <th className="px-4 py-2.5 text-right">Grade Avg</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E4E7EC]">
                        {rosterStudents.map((st) => {
                          const stAtt = attendance.filter(
                            (a) => a.classId === rosterClass.id && a.studentId === st.id,
                          );
                          const presentCount = stAtt.filter((a) => a.status === 'present').length;
                          const lateCount = stAtt.filter((a) => a.status === 'late').length;
                          const absentCount = stAtt.filter((a) => a.status === 'absent').length;
                          const latestAtt =
                            stAtt.length > 0
                              ? stAtt.reduce((latest, cur) => (cur.date > latest.date ? cur : latest))
                              : null;

                          const stGrades = grades.filter(
                            (g) => g.classId === rosterClass.id && g.studentId === st.id,
                          );
                          const avgPct =
                            stGrades.length > 0
                              ? Number(
                                  (
                                    stGrades.reduce(
                                      (sum, g) => sum + (g.maxScore > 0 ? (g.score / g.maxScore) * 100 : 0),
                                      0,
                                    ) / stGrades.length
                                  ).toFixed(1),
                                )
                              : null;

                          return (
                            <tr key={st.id} className="hover:bg-[#F8FAFC]">
                              <td className="px-4 py-2.5 font-mono tabular-nums text-xs text-[#475569] whitespace-nowrap">
                                {st.studentCode}
                              </td>
                              <td className="px-4 py-2.5 font-medium text-[#0F172A] whitespace-nowrap">
                                {st.firstName} {st.lastName}
                              </td>
                              <td className="px-4 py-2.5 text-xs text-[#475569] whitespace-nowrap">
                                {st.gradeLevel}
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
                                  <span className="text-[#94A3B8]">No records</span>
                                )}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums text-xs text-[#0F172A] whitespace-nowrap">
                                {avgPct !== null ? `${avgPct}% (${stGrades.length})` : '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="border border-[#E4E7EC] rounded-md px-6 py-10 text-center text-sm text-[#64748B]">
                    No students in this class yet. Upload a student list in Attendance or enroll students in this class.
                  </div>
                )}
              </div>
            ) : null}
          </Modal>

          <ConfirmDialog
            open={Boolean(deleteTarget)}
            title="Delete class?"
            description={`This removes ${deleteTarget?.name} (${deleteTarget?.classCode}) from the schedule.`}
            busy={deleting}
            onConfirm={handleConfirmDelete}
            onCancel={() => setDeleteTarget(null)}
          />
        </>
      ) : null}
    </div>
  );
}
