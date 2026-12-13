import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Calculator, Eye, Plus, Share2, Trash2, Upload } from 'lucide-react';
import {
  createDailyExpense,
  deleteDailyExpense,
  fetchFileBlob,
  listDailyExpenses,
} from '../services/firestoreService';
import {
  DailyExpense,
  EffectiveRole,
  EXPENSE_CATEGORY_LABELS,
  ExpenseCategory,
} from '../types';
import {
  formatCurrency,
  formatFileSize,
  getTodayIsoDate,
  PreparedFilePayload,
  prepareFileForUpload,
} from '../utils/fileHelpers';
import { getCachedExpenses, setCachedExpenses } from '../utils/localCache';
import { SharePayload, tryNativeShare } from '../utils/shareHelpers';
import { FileViewerModal } from './FileViewerModal';
import { ShareSheetModal } from './ShareSheetModal';

interface ExpensesViewProps {
  projectId: string;
  effectiveRole: EffectiveRole;
  currentUser: { uid: string; displayName: string };
  onOpenChat?: () => void;
}

export const ExpensesView: React.FC<ExpensesViewProps> = ({
  projectId,
  effectiveRole,
  currentUser,
  onOpenChat,
}) => {
  const canAddExpense = ['admin', 'site_engineer', 'foreman', 'office_man'].includes(
    effectiveRole
  );

  const [expenses, setExpenses] = useState<DailyExpense[]>(
    () => getCachedExpenses(projectId) || []
  );
  const [loading, setLoading] = useState(() => !(getCachedExpenses(projectId)?.length));
  const [selectedDateFilter, setSelectedDateFilter] = useState('');
  const [showForm, setShowForm] = useState(false);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('material');
  const [amount, setAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(getTodayIsoDate());
  const [notes, setNotes] = useState('');
  const [receiptFile, setReceiptFile] = useState<PreparedFilePayload | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [viewerExpense, setViewerExpense] = useState<DailyExpense | null>(null);
  const [shareFallback, setShareFallback] = useState<SharePayload | null>(null);
  const [sharingId, setSharingId] = useState<string | null>(null);

  const handleShareExpense = async (exp: DailyExpense) => {
    setSharingId(exp.id);
    try {
      const blob = exp.receiptBlobId
        ? await fetchFileBlob(projectId, exp.receiptBlobId)
        : null;
      const payload: SharePayload = {
        title: `Site Expense: ${exp.title}`,
        text: [
          `Date: ${exp.expenseDate}`,
          `Category: ${EXPENSE_CATEGORY_LABELS[exp.category]}`,
          `Amount: ${formatCurrency(exp.amount)}`,
          `Logged By: ${exp.createdByName}`,
          exp.notes ? `Notes: ${exp.notes}` : '',
        ]
          .filter(Boolean)
          .join('\n'),
        url: typeof window !== 'undefined' ? window.location.href : undefined,
        blob,
      };
      const res = await tryNativeShare(payload);
      if (res === 'fallback') {
        setShareFallback(payload);
      }
    } finally {
      setSharingId(null);
    }
  };

  const loadExpenses = useCallback(async () => {
    const cached = getCachedExpenses(projectId);
    if (cached && cached.length > 0) {
      setExpenses(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    try {
      const list = await listDailyExpenses(projectId);
      setExpenses(list);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    loadExpenses();
  }, [loadExpenses]);

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setFileError(null);
    if (!file) {
      setReceiptFile(null);
      return;
    }
    try {
      setReceiptFile(await prepareFileForUpload(file));
    } catch (err) {
      setReceiptFile(null);
      setFileError(err instanceof Error ? err.message : 'Unable to process receipt.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || Number(amount) <= 0) return;
    setSubmitting(true);
    setFileError(null);
    try {
      const created = await createDailyExpense(
        projectId,
        {
          title,
          category,
          amount: Number(amount),
          expenseDate,
          notes,
          receiptFile,
        },
        {
          uid: currentUser.uid,
          displayName: currentUser.displayName,
          role: effectiveRole,
        }
      );
      setExpenses((prev) => [created, ...prev]);
      setTitle('');
      setAmount('');
      setNotes('');
      setReceiptFile(null);
      setShowForm(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (exp: DailyExpense) => {
    await deleteDailyExpense(projectId, exp.id, exp.receiptBlobId);
    setExpenses((prev) => {
      const next = prev.filter((item) => item.id !== exp.id);
      setCachedExpenses(projectId, next);
      return next;
    });
  };

  const todayStr = getTodayIsoDate();
  const currentMonthPrefix = todayStr.slice(0, 7);

  const totals = useMemo(() => {
    let todayTotal = 0;
    let monthTotal = 0;
    let grandTotal = 0;
    let receiptCount = 0;

    for (const exp of expenses) {
      grandTotal += exp.amount || 0;
      if (exp.expenseDate === todayStr) todayTotal += exp.amount || 0;
      if (exp.expenseDate.startsWith(currentMonthPrefix)) monthTotal += exp.amount || 0;
      if (exp.receiptBlobId) receiptCount += 1;
    }

    return { todayTotal, monthTotal, grandTotal, receiptCount };
  }, [expenses, todayStr, currentMonthPrefix]);

  const filteredExpenses = useMemo(() => {
    if (!selectedDateFilter) return expenses;
    return expenses.filter((e) => e.expenseDate === selectedDateFilter);
  }, [expenses, selectedDateFilter]);

  const filteredSubtotal = useMemo(
    () => filteredExpenses.reduce((sum, e) => sum + (e.amount || 0), 0),
    [filteredExpenses]
  );

  return (
    <div className="space-y-6">
      <div className="bg-white/95 border border-slate-200/90 rounded-2xl p-5 shadow-xs flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <Calculator className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              Daily Site Expenses &amp; Receipts
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Upload daily expense receipts and track running daily, monthly, and total project
              costs.
            </p>
          </div>
        </div>

        {canAddExpense && (
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#008069] text-white text-xs font-semibold rounded-xl hover:bg-[#006d59] transition-colors shrink-0 cursor-pointer shadow-xs"
          >
            <Plus className="w-5 h-5" />
            {showForm ? 'Close Expense Form' : 'Add Daily Expense + Receipt'}
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Today&apos;s Expenses ({todayStr})</p>
          <p className="text-xl font-bold text-amber-700 font-mono tabular-nums mt-1">
            {formatCurrency(totals.todayTotal)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">This Month Total</p>
          <p className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1">
            {formatCurrency(totals.monthTotal)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Running Project Total</p>
          <p className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1">
            {formatCurrency(totals.grandTotal)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Receipts Uploaded</p>
          <p className="text-xl font-bold text-emerald-700 font-mono tabular-nums mt-1">
            {totals.receiptCount} / {expenses.length}
          </p>
        </div>
      </div>

      {canAddExpense && showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <h3 className="text-sm font-semibold text-slate-900">Log Daily Site Expense</h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Expense Description *
              </label>
              <input
                type="text"
                required
                maxLength={200}
                placeholder="e.g., Daily labor wages, Diesel generator fuel, Site transport"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category *</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900"
              >
                {Object.entries(EXPENSE_CATEGORY_LABELS).map(([val, label]) => (
                  <option key={val} value={val}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Amount *</label>
              <input
                type="number"
                required
                min="0.01"
                step="any"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Expense Date *
              </label>
              <input
                type="date"
                required
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Receipt Photo / Scan (Raseed)
              </label>
              <label className="flex items-center gap-2 px-3 py-2 border border-slate-200 rounded-lg bg-slate-50 hover:bg-slate-100 cursor-pointer text-xs text-slate-700">
                <Upload className="w-4 h-4 text-slate-500 shrink-0" />
                <span className="truncate">
                  {receiptFile
                    ? `${receiptFile.fileName} (${formatFileSize(receiptFile.sizeBytes)})`
                    : 'Upload receipt photo or PDF'}
                </span>
                <input type="file" onChange={handleFilePick} className="hidden" />
              </label>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
              <input
                type="text"
                maxLength={1000}
                placeholder="Optional receipt number or remarks..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          {fileError && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {fileError}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Recording...' : 'Record Daily Expense'}
            </button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <label className="text-xs font-medium text-slate-600" htmlFor="expense-date-filter">
            Filter by Date:
          </label>
          <input
            id="expense-date-filter"
            type="date"
            value={selectedDateFilter}
            onChange={(e) => setSelectedDateFilter(e.target.value)}
            className="px-3 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-lg"
          />
          {selectedDateFilter && (
            <button
              type="button"
              onClick={() => setSelectedDateFilter('')}
              className="text-xs text-amber-700 hover:underline cursor-pointer"
            >
              Clear Filter
            </button>
          )}
        </div>

        <div className="text-xs text-slate-600 font-mono tabular-nums">
          Showing {filteredExpenses.length} entries · Subtotal: {formatCurrency(filteredSubtotal)}
        </div>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Loading daily expense ledger...
        </div>
      ) : filteredExpenses.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <Calculator className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-900">No expense entries found</p>
          <p className="text-xs text-slate-500 mt-1">
            Daily expenses and uploaded receipts will be counted and listed here automatically.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-5">Date</th>
                  <th className="py-3 px-4">Description &amp; Category</th>
                  <th className="py-3 px-4">Logged By</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-5 text-right">Receipt &amp; Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredExpenses.map((exp) => {
                  const canDelete =
                    effectiveRole === 'admin' || exp.createdBy === currentUser.uid;
                  return (
                    <tr key={exp.id} className="hover:bg-slate-50">
                      <td className="py-3.5 px-5 text-xs font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {exp.expenseDate}
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-medium text-slate-900">{exp.title}</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {EXPENSE_CATEGORY_LABELS[exp.category]}
                          {exp.notes ? ` · ${exp.notes}` : ''}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600">{exp.createdByName}</td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatCurrency(exp.amount)}
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <div className="inline-flex items-center gap-2">
                          {exp.receiptBlobId ? (
                            <button
                              type="button"
                              onClick={() => setViewerExpense(exp)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-900 rounded-lg transition-colors cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              View Receipt
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">No receipt</span>
                          )}
                          <button
                            type="button"
                            disabled={sharingId === exp.id}
                            onClick={() => handleShareExpense(exp)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-emerald-50 hover:bg-emerald-100 text-[#008069] border border-emerald-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                            title="Share expense or receipt to WhatsApp or other apps"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                            Share
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDelete(exp)}
                              className="p-1.5 text-slate-400 hover:text-rose-700 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
                              title="Delete expense"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {viewerExpense && viewerExpense.receiptBlobId && (
        <FileViewerModal
          projectId={projectId}
          blobId={viewerExpense.receiptBlobId}
          title={`Expense Receipt — ${viewerExpense.title}`}
          fileName={viewerExpense.receiptFileName}
          commentContext={{
            targetType: 'expense',
            targetId: viewerExpense.id,
            currentUser,
            effectiveRole,
          }}
          onOpenChat={onOpenChat}
          onClose={() => setViewerExpense(null)}
        />
      )}

      {shareFallback && (
        <ShareSheetModal payload={shareFallback} onClose={() => setShareFallback(null)} />
      )}
    </div>
  );
};
