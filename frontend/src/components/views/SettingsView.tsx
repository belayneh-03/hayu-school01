import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import type { SchoolSettings, UserProfile, UserRole } from '../../types/school';
import { settingsFormSchema } from '../../lib/schemas';
import { fetchUsersForAdmin, saveSchoolSettings, updateUserRole } from '../../lib/schoolService';

interface SettingsViewProps {
  settings: SchoolSettings | null;
  uid: string;
  isAdmin: boolean;
  onRefresh: () => Promise<void>;
  onToast: (message: string, tone?: 'ok' | 'error') => void;
}

export function SettingsView({ settings, uid, isAdmin, onRefresh, onToast }: SettingsViewProps) {
  const [form, setForm] = useState({
    schoolName: settings?.schoolName || 'Alderbrook Academy',
    academicYear: settings?.academicYear || '2026-2027',
    currentTerm: settings?.currentTerm || 'Term 2',
    address: settings?.address || '',
    phone: settings?.phone || '',
    email: settings?.email || '',
  });
  const [saving, setSaving] = useState(false);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);

  useEffect(() => {
    setForm({
      schoolName: settings?.schoolName || 'Alderbrook Academy',
      academicYear: settings?.academicYear || '2026-2027',
      currentTerm: settings?.currentTerm || 'Term 2',
      address: settings?.address || '',
      phone: settings?.phone || '',
      email: settings?.email || '',
    });
  }, [settings]);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    setLoadingUsers(true);
    fetchUsersForAdmin()
      .then((list) => {
        if (active) setUsers(list);
      })
      .catch((err) => {
        console.error(err);
      })
      .finally(() => {
        if (active) setLoadingUsers(false);
      });
    return () => {
      active = false;
    };
  }, [isAdmin]);

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    const parsed = settingsFormSchema.safeParse(form);
    if (!parsed.success) {
      onToast(parsed.error.issues[0]?.message || 'Check school settings.', 'error');
      return;
    }
    setSaving(true);
    try {
      await saveSchoolSettings(parsed.data, uid, Boolean(settings));
      onToast('School settings saved.');
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save settings.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleRoleChange(target: UserProfile, newRole: UserRole) {
    try {
      await updateUserRole(target, newRole, uid);
      setUsers((prev) => prev.map((u) => (u.uid === target.uid ? { ...u, role: newRole } : u)));
      onToast(`Updated ${target.displayName} to ${newRole}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update user role.', 'error');
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">Settings</h1>
        <p className="text-sm text-[#64748B] mt-0.5">School profile and staff access permissions</p>
      </div>

      {/* School Profile */}
      <form onSubmit={handleSaveSettings} className="bg-white border border-[#E4E7EC] rounded-lg p-6 space-y-5">
        <div className="border-b border-[#E4E7EC] pb-3">
          <h2 className="text-base font-semibold text-[#0F172A]">Institution Profile</h2>
          <p className="text-xs text-[#64748B] mt-0.5">Appears on the overview header and printed student transcripts</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block sm:col-span-2">
            <span className="text-xs font-medium text-[#334155]">School name</span>
            <input
              type="text"
              required
              disabled={!isAdmin}
              value={form.schoolName}
              onChange={(e) => setForm({ ...form, schoolName: e.target.value })}
              className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md disabled:bg-[#F8FAFC]"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-[#334155]">Academic year</span>
            <input
              type="text"
              required
              disabled={!isAdmin}
              value={form.academicYear}
              onChange={(e) => setForm({ ...form, academicYear: e.target.value })}
              className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#E4E7EC] rounded-md disabled:bg-[#F8FAFC]"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-[#334155]">Current term</span>
            <input
              type="text"
              required
              disabled={!isAdmin}
              value={form.currentTerm}
              onChange={(e) => setForm({ ...form, currentTerm: e.target.value })}
              className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md disabled:bg-[#F8FAFC]"
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="text-xs font-medium text-[#334155]">Address</span>
            <input
              type="text"
              disabled={!isAdmin}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md disabled:bg-[#F8FAFC]"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-[#334155]">Phone</span>
            <input
              type="text"
              disabled={!isAdmin}
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md disabled:bg-[#F8FAFC]"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-[#334155]">Contact email</span>
            <input
              type="email"
              disabled={!isAdmin}
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md disabled:bg-[#F8FAFC]"
            />
          </label>
        </div>

        {isAdmin ? (
          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1B365D] rounded-md hover:bg-[#152B4A] disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving...' : 'Save profile'}
            </button>
          </div>
        ) : (
          <p className="text-xs text-[#64748B]">Only administrators can edit institution settings.</p>
        )}
      </form>

      {/* Staff Role Access (Admin Only) */}
      {isAdmin ? (
        <div className="bg-white border border-[#E4E7EC] rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E4E7EC] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">
                Staff Access &amp; Approvals
                {users.filter((u) => u.role === 'pending').length > 0 ? (
                  <span className="ml-2 text-xs font-medium text-[#B45309]">
                    ({users.filter((u) => u.role === 'pending').length} pending)
                  </span>
                ) : null}
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Approve newly created accounts and assign Student, Staff, Teacher, or Administrator roles
              </p>
            </div>
            <button
              type="button"
              disabled={loadingUsers}
              onClick={() => {
                setLoadingUsers(true);
                fetchUsersForAdmin()
                  .then((list) => setUsers(list))
                  .catch((err) => {
                    onToast(err instanceof Error ? err.message : 'Could not refresh accounts.', 'error');
                  })
                  .finally(() => setLoadingUsers(false));
              }}
              className="px-3 py-1.5 text-xs font-medium text-[#334155] border border-[#E4E7EC] rounded-md hover:bg-[#F8FAFC] disabled:opacity-50 cursor-pointer"
            >
              {loadingUsers ? 'Refreshing...' : 'Refresh list'}
            </button>
          </div>
          {loadingUsers ? (
            <p className="px-6 py-8 text-sm text-[#64748B]">Loading accounts...</p>
          ) : users.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E4E7EC] bg-[#F8FAFC] text-left text-xs font-medium text-[#64748B]">
                    <th className="px-6 py-3">User</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-6 py-3 text-right">Role</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E7EC]">
                  {[...users]
                    .sort((a, b) => {
                      if (a.role === 'pending' && b.role !== 'pending') return -1;
                      if (a.role !== 'pending' && b.role === 'pending') return 1;
                      return a.email.localeCompare(b.email);
                    })
                    .map((u) => (
                    <tr
                      key={u.uid}
                      className={`hover:bg-[#F8FAFC] ${u.role === 'pending' ? 'bg-[#FFFBEB]/50' : ''}`}
                    >
                      <td className="px-6 py-3 font-medium text-[#0F172A]">{u.displayName}</td>
                      <td className="px-4 py-3 font-mono text-xs text-[#475569]">{u.email}</td>
                      <td className="px-6 py-3 text-right">
                        <select
                          disabled={u.uid === uid}
                          value={u.role}
                          onChange={(e) => handleRoleChange(u, e.target.value as UserRole)}
                          className="px-2.5 py-1.5 text-xs font-medium border border-[#E4E7EC] rounded-md bg-white disabled:bg-[#F8FAFC] disabled:text-[#64748B]"
                        >
                          <option value="pending">Pending</option>
                          <option value="student">Student</option>
                          <option value="staff">Staff</option>
                          <option value="teacher">Teacher</option>
                          <option value="admin">Admin</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="px-6 py-8 text-sm text-[#64748B]">No registered accounts yet.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}
