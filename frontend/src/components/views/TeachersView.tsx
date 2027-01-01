import React, { useMemo, useState } from 'react';
import { Download, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import type { Teacher, TeacherStatus } from '../../types/school';
import { teacherFormSchema } from '../../lib/schemas';
import { createTeacher, deleteTeacher, updateTeacher } from '../../lib/schoolService';
import { downloadCsvExport } from '../../lib/api';
import { ConfirmDialog, Modal } from '../ui/Modal';

interface TeachersViewProps {
  teachers: Teacher[];
  uid: string;
  isAdmin: boolean;
  onRefresh: () => Promise<void>;
  onToast: (message: string, tone?: 'ok' | 'error') => void;
}

const EMPTY_FORM = {
  employeeCode: '',
  firstName: '',
  lastName: '',
  email: '',
  department: 'Maths',
  subjectSpecialty: '',
  phone: '',
  status: 'active' as TeacherStatus,
};

export function TeachersView({ teachers, uid, isAdmin, onRefresh, onToast }: TeachersViewProps) {
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Teacher | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Teacher | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [exporting, setExporting] = useState(false);

  const departments = useMemo(
    () => Array.from(new Set(teachers.map((t) => t.department))).sort(),
    [teachers],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return teachers.filter((t) => {
      if (deptFilter !== 'all' && t.department !== deptFilter) return false;
      if (!q) return true;
      return (
        t.employeeCode.toLowerCase().includes(q) ||
        `${t.firstName} ${t.lastName}`.toLowerCase().includes(q) ||
        t.email.toLowerCase().includes(q) ||
        t.subjectSpecialty.toLowerCase().includes(q)
      );
    });
  }, [teachers, search, deptFilter]);

  function openCreate() {
    setEditing(null);
    setForm({ ...EMPTY_FORM, employeeCode: `FAC-${101 + teachers.length}` });
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(teacher: Teacher) {
    setEditing(teacher);
    setForm({
      employeeCode: teacher.employeeCode,
      firstName: teacher.firstName,
      lastName: teacher.lastName,
      email: teacher.email,
      department: teacher.department,
      subjectSpecialty: teacher.subjectSpecialty,
      phone: teacher.phone,
      status: teacher.status,
    });
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const parsed = teacherFormSchema.safeParse(form);
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message || 'Check form fields.');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        const { employeeCode: _ignore, ...updatable } = parsed.data;
        await updateTeacher(editing.id, updatable);
        onToast('Teacher record updated.');
      } else {
        await createTeacher(parsed.data, uid);
        onToast('Teacher added to faculty.');
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save teacher.');
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteTeacher(deleteTarget.id);
      setDeleteTarget(null);
      onToast('Teacher removed.');
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not remove teacher.', 'error');
    } finally {
      setDeleting(false);
    }
  }

  async function handleExportCsv() {
    setExporting(true);
    try {
      await downloadCsvExport({
        entity: 'teachers',
        headers: ['Employee Code', 'First Name', 'Last Name', 'Email', 'Department', 'Specialty', 'Phone', 'Status'],
        rows: filtered.map((t) => [
          t.employeeCode,
          t.firstName,
          t.lastName,
          t.email,
          t.department,
          t.subjectSpecialty,
          t.phone,
          t.status,
        ]),
      });
      onToast('Exported teachers CSV.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Export failed.', 'error');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">Teachers</h1>
          <p className="text-sm text-[#64748B] mt-0.5 tabular-nums">
            {filtered.length} of {teachers.length} faculty members
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={exporting || filtered.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-[#334155] bg-white border border-[#E4E7EC] rounded-md hover:bg-[#F8FAFC] disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
          {isAdmin ? (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1B365D] rounded-md hover:bg-[#152B4A] whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add teacher
            </button>
          ) : null}
        </div>
      </div>

      <div className="bg-white border border-[#E4E7EC] rounded-lg p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search faculty by name, code, email, or subject..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-[#E4E7EC] rounded-md focus:outline-none focus:border-[#1B365D]"
          />
        </div>
        <select
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-[#E4E7EC] rounded-md bg-white"
        >
          <option value="all">All departments</option>
          {departments.map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </select>
      </div>

      <div className="bg-white border border-[#E4E7EC] rounded-lg overflow-hidden">
        {filtered.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E4E7EC] bg-[#F8FAFC] text-left text-xs font-medium text-[#64748B]">
                  <th className="px-5 py-3">Code</th>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Department · Specialty</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Status</th>
                  {isAdmin ? <th className="px-5 py-3 text-right">Actions</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E7EC]">
                {filtered.map((t) => {
                  const statusLabel = t.status === 'on_leave' ? 'On leave' : t.status === 'active' ? 'Active' : 'Inactive';
                  const statusColor =
                    t.status === 'active' ? 'text-[#15803D]' : t.status === 'on_leave' ? 'text-[#B45309]' : 'text-[#64748B]';
                  return (
                    <tr key={t.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-5 py-3 font-mono tabular-nums text-xs text-[#475569]">{t.employeeCode}</td>
                      <td className="px-4 py-3 font-medium text-[#0F172A] whitespace-nowrap">{t.firstName} {t.lastName}</td>
                      <td className="px-4 py-3 text-[#475569]">{t.department} · {t.subjectSpecialty}</td>
                      <td className="px-4 py-3 text-[#475569] whitespace-nowrap">
                        {t.email}{t.phone ? ` · ${t.phone}` : ''}
                      </td>
                      <td className={`px-4 py-3 text-xs font-semibold whitespace-nowrap ${statusColor}`}>{statusLabel}</td>
                      {isAdmin ? (
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button type="button" onClick={() => openEdit(t)} className="p-1.5 text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-md cursor-pointer">
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button type="button" onClick={() => setDeleteTarget(t)} className="p-1.5 text-[#475569] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md cursor-pointer">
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
          <div className="px-6 py-12 text-center text-sm text-[#64748B]">No teachers found.</div>
        )}
      </div>

      <Modal open={modalOpen} title={editing ? 'Edit teacher' : 'Add teacher'} onClose={() => setModalOpen(false)} size="lg">
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError ? <div className="p-3 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">{formError}</div> : null}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Employee code</span>
              <input type="text" required disabled={Boolean(editing)} value={form.employeeCode} onChange={(e) => setForm({ ...form, employeeCode: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#E4E7EC] rounded-md disabled:bg-[#F8FAFC]" />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Status</span>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as TeacherStatus })} className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md bg-white">
                <option value="active">Active</option>
                <option value="on_leave">On leave</option>
                <option value="inactive">Inactive</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">First name</span>
              <input type="text" required value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md" />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Last name</span>
              <input type="text" required value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md" />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Email</span>
              <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md" />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Phone</span>
              <input type="text" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md" />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Department</span>
              <input type="text" required value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md" />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Subject specialty</span>
              <input type="text" required value={form.subjectSpecialty} onChange={(e) => setForm({ ...form, subjectSpecialty: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md" />
            </label>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm font-medium text-[#334155] border border-[#E4E7EC] rounded-md">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-medium text-white bg-[#1B365D] rounded-md disabled:opacity-60">{saving ? 'Saving...' : 'Save teacher'}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove teacher?"
        description={`This removes ${deleteTarget?.firstName} ${deleteTarget?.lastName} from the faculty directory.`}
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
