import React, { useMemo, useState } from 'react';
import { DollarSign, Download, Plus, Trash2 } from 'lucide-react';
import type { FeeCategory, FeeInvoice, FeeStatus, Student } from '../../types/school';
import { feeFormSchema } from '../../lib/schemas';
import { createFeeInvoice, deleteFeeInvoice, recordFeePayment } from '../../lib/schoolService';
import { downloadCsvExport } from '../../lib/api';
import { ConfirmDialog, Modal } from '../ui/Modal';

interface FeesViewProps {
  fees: FeeInvoice[];
  students: Student[];
  uid: string;
  isAdmin: boolean;
  onRefresh: () => Promise<void>;
  onToast: (message: string, tone?: 'ok' | 'error') => void;
}

function money(val: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(val);
}

export function FeesView({ fees, students, uid, isAdmin, onRefresh, onToast }: FeesViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | FeeStatus>('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [paymentTarget, setPaymentTarget] = useState<FeeInvoice | null>(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<FeeInvoice | null>(null);

  const [form, setForm] = useState({
    studentId: '',
    invoiceCode: '',
    title: 'Term 2 Tuition',
    category: 'tuition' as FeeCategory,
    amount: 1850,
    amountPaid: 0,
    dueDate: new Date().toISOString().slice(0, 10),
    status: 'unpaid' as FeeStatus,
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const studentMap = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);
  const filtered = useMemo(
    () => fees.filter((f) => statusFilter === 'all' || f.status === statusFilter),
    [fees, statusFilter],
  );

  const totals = useMemo(() => {
    const billed = fees.reduce((s, f) => s + f.amount, 0);
    const collected = fees.reduce((s, f) => s + Math.min(f.amount, f.amountPaid), 0);
    const overdue = fees.filter((f) => f.status === 'overdue').length;
    return { billed, collected, outstanding: Math.max(0, billed - collected), overdue };
  }, [fees]);

  function openCreate() {
    setForm({
      studentId: students[0]?.id || '',
      invoiceCode: `INV-${2601 + fees.length}`,
      title: 'Term 2 Tuition',
      category: 'tuition',
      amount: 1850,
      amountPaid: 0,
      dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
      status: 'unpaid',
    });
    setFormError(null);
    setCreateOpen(true);
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const parsed = feeFormSchema.safeParse(form);
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message || 'Check invoice details.');
      return;
    }
    setSaving(true);
    try {
      await createFeeInvoice(parsed.data, uid);
      setCreateOpen(false);
      onToast('Invoice issued.');
      await onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not create invoice.');
    } finally {
      setSaving(false);
    }
  }

  async function handlePaymentSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!paymentTarget) return;
    const add = Number(paymentAmount);
    if (!Number.isFinite(add) || add <= 0) {
      onToast('Enter a positive payment amount.', 'error');
      return;
    }
    const nextPaid = Math.min(paymentTarget.amount, Number((paymentTarget.amountPaid + add).toFixed(2)));
    const nextStatus: FeeStatus = nextPaid >= paymentTarget.amount ? 'paid' : 'partial';
    setSaving(true);
    try {
      await recordFeePayment(paymentTarget.id, nextPaid, nextStatus);
      setPaymentTarget(null);
      setPaymentAmount('');
      onToast(nextStatus === 'paid' ? 'Invoice marked paid.' : 'Partial payment recorded.');
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Payment failed.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await deleteFeeInvoice(deleteTarget.id);
      setDeleteTarget(null);
      onToast('Invoice deleted.');
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Delete failed.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleExport() {
    try {
      await downloadCsvExport({
        entity: 'fees',
        headers: ['Invoice', 'Student', 'Title', 'Category', 'Amount', 'Paid', 'Balance', 'Due Date', 'Status'],
        rows: filtered.map((f) => {
          const st = studentMap.get(f.studentId);
          return [
            f.invoiceCode,
            st ? `${st.firstName} ${st.lastName}` : f.studentId,
            f.title,
            f.category,
            f.amount.toFixed(2),
            f.amountPaid.toFixed(2),
            Math.max(0, f.amount - f.amountPaid).toFixed(2),
            f.dueDate,
            f.status,
          ];
        }),
      });
      onToast('Exported fees CSV.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Export failed.', 'error');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">Fees</h1>
          <p className="text-sm text-[#64748B] mt-0.5">Tuition invoices and payment ledger</p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button type="button" onClick={handleExport} disabled={filtered.length === 0} className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-[#334155] bg-white border border-[#E4E7EC] rounded-md hover:bg-[#F8FAFC] disabled:opacity-50 whitespace-nowrap cursor-pointer">
            <Download className="w-4 h-4" />
            Export CSV
          </button>
          {isAdmin ? (
            <button type="button" onClick={openCreate} disabled={students.length === 0} className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1B365D] rounded-md hover:bg-[#152B4A] disabled:opacity-50 whitespace-nowrap cursor-pointer">
              <Plus className="w-4 h-4" />
              Issue invoice
            </button>
          ) : null}
        </div>
      </div>

      {/* Ledger Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E4E7EC] rounded-lg p-4">
          <p className="text-xs text-[#64748B]">Total Billed</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[#0F172A] mt-1">{money(totals.billed)}</p>
        </div>
        <div className="bg-white border border-[#E4E7EC] rounded-lg p-4">
          <p className="text-xs text-[#64748B]">Collected</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[#15803D] mt-1">{money(totals.collected)}</p>
        </div>
        <div className="bg-white border border-[#E4E7EC] rounded-lg p-4">
          <p className="text-xs text-[#64748B]">Outstanding</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[#0F172A] mt-1">{money(totals.outstanding)}</p>
        </div>
        <div className="bg-white border border-[#E4E7EC] rounded-lg p-4">
          <p className="text-xs text-[#64748B]">Overdue Invoices</p>
          <p className="text-xl font-bold font-mono tabular-nums text-[#B91C1C] mt-1">{totals.overdue}</p>
        </div>
      </div>

      {/* Status Filter */}
      <div className="flex items-center gap-1 p-1 bg-[#E4E7EC]/60 rounded-md w-fit">
        {(['all', 'paid', 'partial', 'unpaid', 'overdue'] as const).map((status) => (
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

      {/* Table */}
      <div className="bg-white border border-[#E4E7EC] rounded-lg overflow-hidden">
        {filtered.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E4E7EC] bg-[#F8FAFC] text-left text-xs font-medium text-[#64748B]">
                  <th className="px-5 py-3">Invoice</th>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Title</th>
                  <th className="px-4 py-3">Due Date</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-right">Paid</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E7EC]">
                {filtered.map((f) => {
                  const st = studentMap.get(f.studentId);
                  const statusColor =
                    f.status === 'paid'
                      ? 'text-[#15803D]'
                      : f.status === 'overdue'
                        ? 'text-[#B91C1C]'
                        : f.status === 'partial'
                          ? 'text-[#B45309]'
                          : 'text-[#475569]';
                  return (
                    <tr key={f.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-5 py-3 font-mono tabular-nums text-xs text-[#475569] whitespace-nowrap">{f.invoiceCode}</td>
                      <td className="px-4 py-3 font-medium text-[#0F172A] whitespace-nowrap">
                        {st ? `${st.firstName} ${st.lastName}` : f.studentId}
                      </td>
                      <td className="px-4 py-3 text-[#0F172A]">
                        {f.title} <span className="text-xs text-[#64748B] capitalize">· {f.category}</span>
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-xs text-[#475569] whitespace-nowrap">{f.dueDate}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">{money(f.amount)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">{money(f.amountPaid)}</td>
                      <td className={`px-4 py-3 text-xs font-semibold capitalize whitespace-nowrap ${statusColor}`}>{f.status}</td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {f.status !== 'paid' ? (
                            <button
                              type="button"
                              onClick={() => {
                                setPaymentTarget(f);
                                setPaymentAmount(String((f.amount - f.amountPaid).toFixed(2)));
                              }}
                              title="Record payment"
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-[#1B365D] hover:bg-[#F1F5F9] rounded-md cursor-pointer"
                            >
                              <DollarSign className="w-3.5 h-3.5" />
                              Pay
                            </button>
                          ) : null}
                          {isAdmin ? (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(f)}
                              title="Delete invoice"
                              className="p-1.5 text-[#475569] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md cursor-pointer"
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
          <div className="px-6 py-12 text-center text-sm text-[#64748B]">No fee invoices found.</div>
        )}
      </div>

      {/* Create Invoice Modal */}
      <Modal open={createOpen} title="Issue fee invoice" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-4">
          {formError ? <div className="p-3 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">{formError}</div> : null}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block sm:col-span-2">
              <span className="text-xs font-medium text-[#334155]">Student</span>
              <select value={form.studentId} onChange={(e) => setForm({ ...form, studentId: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md bg-white">
                {students.map((s) => (
                  <option key={s.id} value={s.id}>{s.firstName} {s.lastName} ({s.studentCode})</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Invoice code</span>
              <input type="text" required value={form.invoiceCode} onChange={(e) => setForm({ ...form, invoiceCode: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#E4E7EC] rounded-md" />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Category</span>
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as FeeCategory })} className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md bg-white">
                <option value="tuition">Tuition</option>
                <option value="library">Library</option>
                <option value="transport">Transport</option>
                <option value="lab">Lab</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label className="block sm:col-span-2">
              <span className="text-xs font-medium text-[#334155]">Title</span>
              <input type="text" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-md" />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Amount ($)</span>
              <input type="number" step="0.01" min={0.01} required value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} className="mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#E4E7EC] rounded-md" />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#334155]">Due date</span>
              <input type="date" required value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className="mt-1 w-full px-3 py-2 text-sm font-mono border border-[#E4E7EC] rounded-md" />
            </label>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 text-sm font-medium text-[#334155] border border-[#E4E7EC] rounded-md">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-medium text-white bg-[#1B365D] rounded-md disabled:opacity-60">{saving ? 'Saving...' : 'Issue invoice'}</button>
          </div>
        </form>
      </Modal>

      {/* Record Payment Modal */}
      <Modal
        open={Boolean(paymentTarget)}
        title="Record payment"
        subtitle={paymentTarget ? `${paymentTarget.invoiceCode} · Remaining balance ${money(paymentTarget.amount - paymentTarget.amountPaid)}` : ''}
        onClose={() => setPaymentTarget(null)}
      >
        <form onSubmit={handlePaymentSubmit} className="space-y-4">
          <label className="block">
            <span className="text-xs font-medium text-[#334155]">Payment amount ($)</span>
            <input
              type="number"
              step="0.01"
              min={0.01}
              max={paymentTarget ? paymentTarget.amount - paymentTarget.amountPaid : undefined}
              required
              value={paymentAmount}
              onChange={(e) => setPaymentAmount(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#E4E7EC] rounded-md"
            />
          </label>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setPaymentTarget(null)} className="px-4 py-2 text-sm font-medium text-[#334155] border border-[#E4E7EC] rounded-md">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-medium text-white bg-[#15803D] rounded-md disabled:opacity-60">{saving ? 'Recording...' : 'Record payment'}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete invoice?"
        description={`This deletes invoice ${deleteTarget?.invoiceCode}.`}
        busy={saving}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
