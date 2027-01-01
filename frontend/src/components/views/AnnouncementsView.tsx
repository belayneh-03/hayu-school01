import React, { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { Announcement, AnnouncementAudience, AnnouncementPriority } from '../../types/school';
import { announcementFormSchema } from '../../lib/schemas';
import { createAnnouncement, deleteAnnouncement } from '../../lib/schoolService';
import { ConfirmDialog, Modal } from '../ui/Modal';

interface AnnouncementsViewProps {
  announcements: Announcement[];
  uid: string;
  authorName: string;
  canPost: boolean;
  isAdmin: boolean;
  isStudent?: boolean;
  onRefresh: () => Promise<void>;
  onToast: (message: string, tone?: 'ok' | 'error') => void;
}

export function AnnouncementsView({
  announcements,
  uid,
  authorName,
  canPost,
  isAdmin,
  isStudent = false,
  onRefresh,
  onToast,
}: AnnouncementsViewProps) {
  const [audienceFilter, setAudienceFilter] = useState<'all' | AnnouncementAudience>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    title: '',
    body: '',
    audience: 'all' as AnnouncementAudience,
    priority: 'normal' as AnnouncementPriority,
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Announcement | null>(null);

  const audienceTabs = isStudent
    ? (['all', 'students'] as const)
    : (['all', 'teachers', 'students', 'parents'] as const);

  const filtered = useMemo(
    () =>
      announcements.filter((a) => {
        if (isStudent && a.audience !== 'all' && a.audience !== 'students') return false;
        return audienceFilter === 'all' || a.audience === audienceFilter;
      }),
    [announcements, audienceFilter, isStudent],
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const parsed = announcementFormSchema.safeParse(form);
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message || 'Check fields.');
      return;
    }
    setSaving(true);
    try {
      await createAnnouncement(parsed.data, authorName, uid);
      setModalOpen(false);
      setForm({ title: '', body: '', audience: 'all', priority: 'normal' });
      onToast('Announcement published.');
      await onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not post announcement.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await deleteAnnouncement(deleteTarget.id);
      setDeleteTarget(null);
      onToast('Announcement removed.');
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not remove announcement.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">Announcements</h1>
          <p className="text-sm text-[#64748B] mt-0.5">School-wide notices for staff, students, and families</p>
        </div>
        {canPost ? (
          <button type="button" onClick={() => setModalOpen(true)} className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1B365D] rounded-md hover:bg-[#152B4A] whitespace-nowrap cursor-pointer">
            <Plus className="w-4 h-4" />
            Post notice
          </button>
        ) : null}
      </div>

      <div className="flex items-center gap-1 p-1 bg-[#E4E7EC]/60 rounded-md w-fit">
        {audienceTabs.map((aud) => (
          <button
            key={aud}
            type="button"
            onClick={() => setAudienceFilter(aud)}
            className={`px-3 py-1.5 text-xs font-medium rounded-sm capitalize transition-colors whitespace-nowrap cursor-pointer ${
              audienceFilter === aud ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            {aud}
          </button>
        ))}
      </div>

      <div className="bg-white border border-[#E4E7EC] rounded-lg divide-y divide-[#E4E7EC]">
        {filtered.length > 0 ? (
          filtered.map((ann) => {
            const canDelete = isAdmin || ann.authorId === uid;
            return (
              <article key={ann.id} className="p-6 flex items-start justify-between gap-6">
                <div className="max-w-3xl">
                  <div className="flex items-center gap-2 text-xs text-[#64748B] mb-1.5">
                    <span className={ann.priority === 'important' ? 'text-[#B91C1C] font-semibold' : ''}>
                      {ann.priority === 'important' ? 'Important' : 'Standard'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">Audience: {ann.audience}</span>
                    <span aria-hidden="true">·</span>
                    <span>By {ann.authorName}</span>
                  </div>
                  <h2 className="text-base font-semibold text-[#0F172A]">{ann.title}</h2>
                  <p className="text-sm text-[#475569] leading-relaxed mt-2 whitespace-pre-wrap">{ann.body}</p>
                </div>
                {canDelete ? (
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(ann)}
                    title="Delete announcement"
                    className="p-1.5 text-[#475569] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                ) : null}
              </article>
            );
          })
        ) : (
          <div className="px-6 py-12 text-center text-sm text-[#64748B]">No announcements posted for this audience.</div>
        )}
      </div>

      <Modal open={modalOpen} title="Post announcement" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError ? <div className="p-3 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">{formError}</div> : null}
          <label className="block">
            <span className="text-xs font-medium text-[#334155]">Title</span>
            <input type="text" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md" />
          </label>
          <div className="grid grid-cols-2 gap-4">
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Audience</span>
              <select value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value as AnnouncementAudience })} className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md bg-white">
                <option value="all">All</option>
                <option value="teachers">Teachers</option>
                <option value="students">Students</option>
                <option value="parents">Parents</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Priority</span>
              <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as AnnouncementPriority })} className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md bg-white">
                <option value="normal">Standard</option>
                <option value="important">Important</option>
              </select>
            </label>
          </div>
          <label className="block">
            <span className="text-xs font-medium text-[#334155]">Message</span>
            <textarea rows={4} required value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md" />
          </label>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm font-medium text-[#334155] border border-[#E4E7EC] rounded-md">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-medium text-white bg-[#1B365D] rounded-md disabled:opacity-60">{saving ? 'Posting...' : 'Publish'}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete announcement?"
        description={`This removes "${deleteTarget?.title}" from the noticeboard.`}
        busy={saving}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
