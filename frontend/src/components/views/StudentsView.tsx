import React, { useEffect, useMemo, useState } from 'react';
import { Download, FileText, Pencil, Plus, Search, Trash2, Upload } from 'lucide-react';
import type {
  AttendanceRecord,
  EnrollmentStatus,
  FeeInvoice,
  GradeRecord,
  SchoolClass,
  SchoolSettings,
  Student,
  StudentGender,
  StudentTranscript,
} from '../../types/school';
import { HIGH_SCHOOL_GRADES, studentFormSchema } from '../../lib/schemas';
import { createStudent, deleteStudent, updateStudent } from '../../lib/schoolService';
import { downloadCsvExport, generateStudentTranscript } from '../../lib/api';
import { ConfirmDialog, Modal } from '../ui/Modal';
import { StudentCsvImportModal } from '../StudentCsvImportModal';

interface StudentsViewProps {
  students: Student[];
  classes: SchoolClass[];
  grades: GradeRecord[];
  attendance: AttendanceRecord[];
  fees: FeeInvoice[];
  settings: SchoolSettings | null;
  uid: string;
  isAdmin: boolean;
  initialGradeFilter?: string;
  onRefresh: () => Promise<void>;
  onToast: (message: string, tone?: 'ok' | 'error') => void;
}

const EMPTY_FORM = {
  studentCode: '',
  firstName: '',
  lastName: '',
  gradeLevel: 'Grade 10',
  homeroomGrade: 'Grade 10',
  classId: '',
  dateOfBirth: '',
  gender: 'Unspecified' as StudentGender,
  guardianName: '',
  guardianPhone: '',
  enrollmentStatus: 'active' as EnrollmentStatus,
  notes: '',
};

const GRADE_LEVELS = HIGH_SCHOOL_GRADES;

export function StudentsView({
  students,
  classes,
  grades,
  attendance,
  fees,
  settings,
  uid,
  isAdmin,
  initialGradeFilter = 'all',
  onRefresh,
  onToast,
}: StudentsViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | EnrollmentStatus>('all');
  const [gradeFilter, setGradeFilter] = useState(initialGradeFilter);

  useEffect(() => {
    setGradeFilter(initialGradeFilter);
  }, [initialGradeFilter]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Student | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Student | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [transcript, setTranscript] = useState<StudentTranscript | null>(null);
  const [transcriptLoading, setTranscriptLoading] = useState(false);
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const classMap = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);

  const gradeCounts = useMemo(() => {
    const counts: Record<string, number> = { all: students.length };
    for (const g of GRADE_LEVELS) counts[g] = 0;
    for (const s of students) {
      if (counts[s.gradeLevel] !== undefined) counts[s.gradeLevel] += 1;
    }
    return counts;
  }, [students]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (statusFilter !== 'all' && s.enrollmentStatus !== statusFilter) return false;
      if (gradeFilter !== 'all' && s.gradeLevel !== gradeFilter) return false;
      if (!q) return true;
      return (
        s.studentCode.toLowerCase().includes(q) ||
        `${s.firstName} ${s.lastName}`.toLowerCase().includes(q) ||
        s.guardianName.toLowerCase().includes(q)
      );
    });
  }, [students, search, statusFilter, gradeFilter]);

  function findClassIdForGrade(gradeLevel: string): string {
    return classes.find((c) => c.gradeLevel === gradeLevel)?.id || '';
  }

  function openCreate() {
    setEditing(null);
    const nextNum = 2601 + students.length;
    const defaultGrade = gradeFilter !== 'all' ? gradeFilter : 'Grade 10';
    setForm({
      ...EMPTY_FORM,
      studentCode: `STU-${nextNum}`,
      gradeLevel: defaultGrade,
      homeroomGrade: defaultGrade,
      classId: findClassIdForGrade(defaultGrade),
    });
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(student: Student) {
    setEditing(student);
    const existingHomeroomGrade = student.classId
      ? classMap.get(student.classId)?.gradeLevel || student.gradeLevel
      : '';
    setForm({
      studentCode: student.studentCode,
      firstName: student.firstName,
      lastName: student.lastName,
      gradeLevel: student.gradeLevel,
      homeroomGrade: existingHomeroomGrade,
      classId: student.classId,
      dateOfBirth: student.dateOfBirth,
      gender: student.gender,
      guardianName: student.guardianName,
      guardianPhone: student.guardianPhone,
      enrollmentStatus: student.enrollmentStatus,
      notes: student.notes,
    });
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const parsed = studentFormSchema.safeParse(form);
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message || 'Check form fields.');
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        const { studentCode: _ignore, ...updatable } = parsed.data;
        await updateStudent(editing.id, updatable);
        onToast('Student record updated.');
      } else {
        await createStudent(parsed.data, uid);
        onToast('Student enrolled.');
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save student.');
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteStudent(deleteTarget.id);
      setDeleteTarget(null);
      onToast('Student deleted.');
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not delete student.', 'error');
    } finally {
      setDeleting(false);
    }
  }

  async function handleOpenTranscript(student: Student) {
    setTranscript(null);
    setTranscriptOpen(true);
    setTranscriptLoading(true);
    try {
      const result = await generateStudentTranscript({
        schoolName: settings?.schoolName || 'Alderbrook Academy',
        academicYear: settings?.academicYear || '2026-2027',
        currentTerm: settings?.currentTerm || 'Term 2',
        student,
        classes,
        grades,
        attendance,
        fees,
      });
      setTranscript(result);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not generate transcript.', 'error');
      setTranscriptOpen(false);
    } finally {
      setTranscriptLoading(false);
    }
  }

  async function handleExportCsv() {
    setExporting(true);
    try {
      await downloadCsvExport({
        entity: 'students',
        headers: ['Student Code', 'First Name', 'Last Name', 'Grade Level', 'Homeroom Grade', 'Guardian', 'Guardian Phone', 'Status'],
        rows: filtered.map((s) => [
          s.studentCode,
          s.firstName,
          s.lastName,
          s.gradeLevel,
          s.classId ? classMap.get(s.classId)?.gradeLevel || s.gradeLevel : 'Unassigned',
          s.guardianName,
          s.guardianPhone,
          s.enrollmentStatus,
        ]),
      });
      onToast('Exported students CSV.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'CSV export failed.', 'error');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">Students</h1>
          <p className="text-sm text-[#64748B] mt-0.5 tabular-nums">
            {filtered.length} of {students.length} enrolled records
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-[#334155] bg-white border border-[#E4E7EC] rounded-md hover:bg-[#F8FAFC] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            Upload CSV
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={exporting || filtered.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-[#334155] bg-white border border-[#E4E7EC] rounded-md hover:bg-[#F8FAFC] disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1B365D] rounded-md hover:bg-[#152B4A] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Enroll student
          </button>
        </div>
      </div>

      {/* Grade 9 / 10 / 11 / 12 Segmented Tabs */}
      <div className="flex items-center gap-1 p-1 bg-[#E4E7EC]/70 rounded-md w-fit overflow-x-auto max-w-full">
        {(['all', ...GRADE_LEVELS] as const).map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => setGradeFilter(g)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
              gradeFilter === g ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            {g === 'all' ? 'All Grades' : g} ({gradeCounts[g] ?? 0})
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-white border border-[#E4E7EC] rounded-lg p-4 flex flex-col md:flex-row md:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, code, or guardian..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-[#E4E7EC] rounded-md focus:outline-none focus:ring-2 focus:ring-[#1B365D]/20 focus:border-[#1B365D]"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-md shrink-0">
          {(['all', 'active', 'inactive', 'graduated'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`px-3 py-1.5 text-xs font-medium rounded-sm capitalize transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === status ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-[#E4E7EC] rounded-lg overflow-hidden">
        {filtered.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E4E7EC] bg-[#F8FAFC] text-left text-xs font-medium text-[#64748B]">
                  <th className="px-5 py-3">Code</th>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Grade</th>
                  <th className="px-4 py-3">Guardian</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E7EC]">
                {filtered.map((student) => {
                  const statusClass =
                    student.enrollmentStatus === 'active'
                      ? 'text-[#15803D]'
                      : student.enrollmentStatus === 'graduated'
                        ? 'text-[#1B365D]'
                        : 'text-[#64748B]';
                  return (
                    <tr key={student.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-5 py-3 font-mono tabular-nums text-xs text-[#475569] whitespace-nowrap">
                        {student.studentCode}
                      </td>
                      <td className="px-4 py-3 font-medium text-[#0F172A] whitespace-nowrap">
                        {student.firstName} {student.lastName}
                      </td>
                      <td className="px-4 py-3 text-[#475569] whitespace-nowrap">
                        {student.gradeLevel}
                      </td>
                      <td className="px-4 py-3 text-[#475569] whitespace-nowrap">
                        {student.guardianName || '—'}
                        {student.guardianPhone ? ` · ${student.guardianPhone}` : ''}
                      </td>
                      <td className={`px-4 py-3 text-xs font-semibold capitalize whitespace-nowrap ${statusClass}`}>
                        {student.enrollmentStatus}
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenTranscript(student)}
                            title="View report card transcript"
                            className="p-1.5 text-[#475569] hover:text-[#1B365D] hover:bg-[#F1F5F9] rounded-md transition-colors cursor-pointer"
                          >
                            <FileText className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(student)}
                            title="Edit student"
                            className="p-1.5 text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-md transition-colors cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          {isAdmin ? (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(student)}
                              title="Delete student"
                              className="p-1.5 text-[#475569] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-[#0F172A]">No matching students</p>
            <p className="text-xs text-[#64748B] mt-1 mb-4">
              {students.length === 0 ? 'Enroll your first student to build the roster.' : 'Try adjusting your search or filter.'}
            </p>
            {students.length === 0 ? (
              <button
                type="button"
                onClick={openCreate}
                className="px-4 py-2 text-sm font-medium text-white bg-[#1B365D] rounded-md hover:bg-[#152B4A] transition-colors cursor-pointer"
              >
                Enroll student
              </button>
            ) : null}
          </div>
        )}
      </div>

      {/* Enroll / Edit Modal */}
      <Modal
        open={modalOpen}
        title={editing ? 'Edit student' : 'Enroll student'}
        subtitle={editing ? `Code: ${editing.studentCode}` : 'Add a student record to the school roster'}
        onClose={() => setModalOpen(false)}
        size="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError ? (
            <div className="p-3 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
              {formError}
            </div>
          ) : null}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Student code</span>
              <input
                type="text"
                required
                disabled={Boolean(editing)}
                value={form.studentCode}
                onChange={(e) => setForm({ ...form, studentCode: e.target.value })}
                className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#E4E7EC] rounded-md disabled:bg-[#F8FAFC] disabled:text-[#64748B]"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Enrollment status</span>
              <select
                value={form.enrollmentStatus}
                onChange={(e) => setForm({ ...form, enrollmentStatus: e.target.value as EnrollmentStatus })}
                className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md bg-white"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="graduated">Graduated</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">First name</span>
              <input
                type="text"
                required
                value={form.firstName}
                onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Last name</span>
              <input
                type="text"
                required
                value={form.lastName}
                onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Grade level</span>
              <select
                value={form.gradeLevel}
                onChange={(e) => {
                  const nextGrade = e.target.value;
                  setForm({
                    ...form,
                    gradeLevel: nextGrade,
                    homeroomGrade: nextGrade,
                    classId: findClassIdForGrade(nextGrade),
                  });
                }}
                className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md bg-white"
              >
                {GRADE_LEVELS.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Homeroom class</span>
              <select
                value={form.homeroomGrade}
                onChange={(e) => {
                  const selectedGrade = e.target.value;
                  if (!selectedGrade) {
                    setForm({ ...form, homeroomGrade: '', classId: '' });
                    return;
                  }
                  setForm({
                    ...form,
                    gradeLevel: selectedGrade,
                    homeroomGrade: selectedGrade,
                    classId: findClassIdForGrade(selectedGrade),
                  });
                }}
                className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md bg-white"
              >
                <option value="">Unassigned</option>
                {GRADE_LEVELS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Date of birth</span>
              <input
                type="date"
                value={form.dateOfBirth}
                onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
                className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Gender</span>
              <select
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value as StudentGender })}
                className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md bg-white"
              >
                <option value="Unspecified">Unspecified</option>
                <option value="Female">Female</option>
                <option value="Male">Male</option>
                <option value="Other">Other</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Guardian name</span>
              <input
                type="text"
                value={form.guardianName}
                onChange={(e) => setForm({ ...form, guardianName: e.target.value })}
                className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Guardian phone</span>
              <input
                type="text"
                value={form.guardianPhone}
                onChange={(e) => setForm({ ...form, guardianPhone: e.target.value })}
                className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md"
              />
            </label>
          </div>
          <label className="block">
            <span className="text-xs font-medium text-[#334155]">Notes</span>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md"
            />
          </label>
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-[#334155] border border-[#E4E7EC] rounded-md hover:bg-[#F8FAFC]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-[#1B365D] rounded-md hover:bg-[#152B4A] disabled:opacity-60"
            >
              {saving ? 'Saving...' : editing ? 'Save changes' : 'Enroll student'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Report Card Transcript Modal */}
      <Modal
        open={transcriptOpen}
        title="Academic Report Card Transcript"
        subtitle={transcript ? `${transcript.schoolName} · ${transcript.academicYear} · ${transcript.currentTerm}` : 'Generated by server'}
        onClose={() => setTranscriptOpen(false)}
        size="xl"
      >
        {transcriptLoading ? (
          <p className="text-sm text-[#64748B] py-8 text-center">Generating official transcript...</p>
        ) : transcript ? (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-5 border-b border-[#E4E7EC]">
              <div>
                <p className="text-xs text-[#64748B]">Student</p>
                <p className="text-sm font-semibold text-[#0F172A] mt-0.5">{transcript.student.fullName}</p>
                <p className="text-xs font-mono text-[#64748B]">{transcript.student.studentCode}</p>
              </div>
              <div>
                <p className="text-xs text-[#64748B]">Grade Level</p>
                <p className="text-sm font-semibold text-[#0F172A] mt-0.5">{transcript.student.gradeLevel}</p>
                <p className="text-xs text-[#64748B] capitalize">{transcript.student.enrollmentStatus}</p>
              </div>
              <div>
                <p className="text-xs text-[#64748B]">Overall GPA</p>
                <p className="text-lg font-bold font-mono tabular-nums text-[#0F172A] mt-0.5">
                  {transcript.academics.overallGpa !== null ? transcript.academics.overallGpa.toFixed(2) : '—'}
                </p>
                <p className="text-xs text-[#64748B]">
                  {transcript.academics.overallLetter ? `Grade ${transcript.academics.overallLetter} (${transcript.academics.overallPct}%)` : 'No grades yet'}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#64748B]">Fee Balance</p>
                <p className="text-lg font-bold font-mono tabular-nums text-[#0F172A] mt-0.5">
                  ${transcript.fees.balance.toFixed(2)}
                </p>
                <p className="text-xs text-[#64748B] tabular-nums">Paid ${transcript.fees.paid.toFixed(2)}</p>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-[#0F172A] mb-3">Subject Performance</h3>
              {transcript.academics.subjects.length > 0 ? (
                <table className="w-full text-sm border border-[#E4E7EC]">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E4E7EC] text-left text-xs font-medium text-[#64748B]">
                      <th className="px-4 py-2.5">Subject</th>
                      <th className="px-4 py-2.5">Class</th>
                      <th className="px-4 py-2.5 text-right">Average</th>
                      <th className="px-4 py-2.5 text-right">Letter</th>
                      <th className="px-4 py-2.5 text-right">GPA</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4E7EC]">
                    {transcript.academics.subjects.map((sub) => (
                      <tr key={sub.classId}>
                        <td className="px-4 py-2.5 font-medium text-[#0F172A]">{sub.subject}</td>
                        <td className="px-4 py-2.5 text-[#475569]">{sub.className}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">{sub.averagePct}%</td>
                        <td className="px-4 py-2.5 text-right font-semibold">{sub.letterGrade}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">{sub.gpaPoints.toFixed(1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="text-xs text-[#64748B]">No graded assessments recorded for this student.</p>
              )}
            </div>

            <div>
              <h3 className="text-sm font-semibold text-[#0F172A] mb-2">Attendance Summary</h3>
              <p className="text-sm text-[#475569] tabular-nums">
                Present: <strong className="text-[#0F172A]">{transcript.attendance.present}</strong> · Late:{' '}
                <strong className="text-[#0F172A]">{transcript.attendance.late}</strong> · Absent:{' '}
                <strong className="text-[#0F172A]">{transcript.attendance.absent}</strong> · Excused:{' '}
                <strong className="text-[#0F172A]">{transcript.attendance.excused}</strong> (Total {transcript.attendance.total} days)
              </p>
            </div>

            <div className="flex justify-end pt-2 border-t border-[#E4E7EC]">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 text-sm font-medium text-white bg-[#1B365D] rounded-md hover:bg-[#152B4A] cursor-pointer"
              >
                Print transcript
              </button>
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete student record?"
        description={`This removes ${deleteTarget?.firstName} ${deleteTarget?.lastName} (${deleteTarget?.studentCode}) from the active student roster.`}
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <StudentCsvImportModal
        open={importOpen}
        mode="students"
        classes={classes}
        students={students}
        defaultGrade={gradeFilter !== 'all' ? gradeFilter : 'Grade 9'}
        uid={uid}
        onClose={() => setImportOpen(false)}
        onImported={async (ctx) => {
          if (HIGH_SCHOOL_GRADES.includes(ctx.gradeLevel as (typeof HIGH_SCHOOL_GRADES)[number])) {
            setGradeFilter(ctx.gradeLevel);
          }
          await onRefresh();
        }}
        onToast={onToast}
      />
    </div>
  );
}
