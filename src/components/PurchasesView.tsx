import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Eye, Plus, Receipt, Share2, ShoppingBag, Upload } from 'lucide-react';
import {
  attachPurchaseReceiptByForeman,
  createEngineerPurchaseRequest,
  createForemanManualPurchase,
  fetchFileBlob,
  listPurchases,
  markPurchaseOkByForeman,
} from '../services/firestoreService';
import { EffectiveRole, PurchaseItem } from '../types';
import {
  formatCurrency,
  formatFileSize,
  PreparedFilePayload,
  prepareFileForUpload,
} from '../utils/fileHelpers';
import { getCachedPurchases } from '../utils/localCache';
import { SharePayload, tryNativeShare } from '../utils/shareHelpers';
import { FileViewerModal } from './FileViewerModal';
import { ShareSheetModal } from './ShareSheetModal';

interface PurchasesViewProps {
  projectId: string;
  effectiveRole: EffectiveRole;
  currentUser: { uid: string; displayName: string };
  onOpenChat?: () => void;
}

export const PurchasesView: React.FC<PurchasesViewProps> = ({
  projectId,
  effectiveRole,
  currentUser,
  onOpenChat,
}) => {
  const canRequestItems = effectiveRole === 'site_engineer' || effectiveRole === 'admin';
  const isForeman = effectiveRole === 'foreman';

  const [items, setItems] = useState<PurchaseItem[]>(() => getCachedPurchases(projectId) || []);
  const [loading, setLoading] = useState(() => !(getCachedPurchases(projectId)?.length));
  const [filter, setFilter] = useState<'all' | 'pending' | 'ok'>('all');

  // Engineer purchase request form
  const [showRequestForm, setShowRequestForm] = useState(false);
  const [reqName, setReqName] = useState('');
  const [reqQty, setReqQty] = useState('1');
  const [reqUnit, setReqUnit] = useState('pcs');
  const [reqNotes, setReqNotes] = useState('');
  const [submittingReq, setSubmittingReq] = useState(false);

  // Foreman manual purchase form
  const [showManualForm, setShowManualForm] = useState(false);
  const [manName, setManName] = useState('');
  const [manQty, setManQty] = useState('1');
  const [manUnit, setManUnit] = useState('pcs');
  const [manAmount, setManAmount] = useState('');
  const [manVendor, setManVendor] = useState('');
  const [manNotes, setManNotes] = useState('');
  const [manFile, setManFile] = useState<PreparedFilePayload | null>(null);
  const [manError, setManError] = useState<string | null>(null);
  const [submittingManual, setSubmittingManual] = useState(false);

  // Foreman "Mark OK / Upload Receipt" modal
  const [actionItem, setActionItem] = useState<PurchaseItem | null>(null);
  const [actionAmount, setActionAmount] = useState('');
  const [actionVendor, setActionVendor] = useState('');
  const [actionFile, setActionFile] = useState<PreparedFilePayload | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [submittingAction, setSubmittingAction] = useState(false);

  // Receipt viewer & external share
  const [viewerItem, setViewerItem] = useState<PurchaseItem | null>(null);
  const [shareFallback, setShareFallback] = useState<SharePayload | null>(null);
  const [sharingId, setSharingId] = useState<string | null>(null);

  const handleSharePurchase = async (item: PurchaseItem) => {
    setSharingId(item.id);
    try {
      const blob = item.receiptBlobId
        ? await fetchFileBlob(projectId, item.receiptBlobId)
        : null;
      const payload: SharePayload = {
        title: `Material Purchase: ${item.itemName}`,
        text: [
          `Qty: ${item.quantity} ${item.unit}`,
          `Status: ${item.status === 'ok' ? `Purchased OK (${item.purchasedByName || 'Foreman'})` : 'Pending Purchase'}`,
          item.amount > 0 ? `Amount: ${formatCurrency(item.amount)}` : '',
          item.vendorName ? `Vendor: ${item.vendorName}` : '',
          item.notes ? `Notes: ${item.notes}` : '',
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

  const loadItems = useCallback(async () => {
    const cached = getCachedPurchases(projectId);
    if (cached && cached.length > 0) {
      setItems(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    try {
      const list = await listPurchases(projectId);
      setItems(list);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  const handleCreateRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqName.trim() || Number(reqQty) <= 0) return;
    setSubmittingReq(true);
    try {
      const created = await createEngineerPurchaseRequest(
        projectId,
        {
          itemName: reqName,
          quantity: Number(reqQty),
          unit: reqUnit,
          notes: reqNotes,
        },
        currentUser
      );
      setItems((prev) => [created, ...prev]);
      setReqName('');
      setReqQty('1');
      setReqUnit('pcs');
      setReqNotes('');
      setShowRequestForm(false);
    } finally {
      setSubmittingReq(false);
    }
  };

  const handleManualFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setManError(null);
    if (!file) {
      setManFile(null);
      return;
    }
    try {
      setManFile(await prepareFileForUpload(file));
    } catch (err) {
      setManFile(null);
      setManError(err instanceof Error ? err.message : 'Unable to process receipt.');
    }
  };

  const handleCreateManualPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manName.trim() || Number(manQty) <= 0) return;
    setSubmittingManual(true);
    setManError(null);
    try {
      const created = await createForemanManualPurchase(
        projectId,
        {
          itemName: manName,
          quantity: Number(manQty),
          unit: manUnit,
          amount: Number(manAmount) || 0,
          vendorName: manVendor,
          notes: manNotes,
          receiptFile: manFile,
        },
        currentUser
      );
      setItems((prev) => [created, ...prev]);
      setManName('');
      setManQty('1');
      setManUnit('pcs');
      setManAmount('');
      setManVendor('');
      setManNotes('');
      setManFile(null);
      setShowManualForm(false);
    } finally {
      setSubmittingManual(false);
    }
  };

  const openForemanActionModal = (item: PurchaseItem) => {
    setActionItem(item);
    setActionAmount(item.amount ? String(item.amount) : '');
    setActionVendor(item.vendorName || '');
    setActionFile(null);
    setActionError(null);
  };

  const handleActionFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setActionError(null);
    if (!file) {
      setActionFile(null);
      return;
    }
    try {
      setActionFile(await prepareFileForUpload(file));
    } catch (err) {
      setActionFile(null);
      setActionError(err instanceof Error ? err.message : 'Unable to process receipt file.');
    }
  };

  const handleForemanConfirmOk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionItem) return;
    setSubmittingAction(true);
    setActionError(null);
    try {
      if (actionItem.status === 'pending') {
        await markPurchaseOkByForeman(
          projectId,
          actionItem.id,
          {
            amount: Number(actionAmount) || 0,
            vendorName: actionVendor,
            receiptFile: actionFile,
            existingReceiptBlobId: actionItem.receiptBlobId,
            existingReceiptFileName: actionItem.receiptFileName,
          },
          currentUser
        );
      } else if (actionFile) {
        await attachPurchaseReceiptByForeman(
          projectId,
          actionItem.id,
          {
            amount: Number(actionAmount) || actionItem.amount,
            vendorName: actionVendor || actionItem.vendorName,
            receiptFile: actionFile,
          },
          currentUser.uid
        );
      }
      await loadItems();
      setActionItem(null);
    } finally {
      setSubmittingAction(false);
    }
  };

  const summary = useMemo(() => {
    const pendingCount = items.filter((i) => i.status === 'pending').length;
    const okCount = items.filter((i) => i.status === 'ok').length;
    const totalSpend = items.reduce((acc, i) => acc + (i.amount || 0), 0);
    return { pendingCount, okCount, totalSpend };
  }, [items]);

  const filteredItems = useMemo(() => {
    if (filter === 'all') return items;
    return items.filter((i) => i.status === filter);
  }, [items, filter]);

  return (
    <div className="space-y-6">
      <div className="bg-white/95 border border-slate-200/90 rounded-2xl p-5 shadow-xs flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-rose-500 to-pink-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <ShoppingBag className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900">Purchase Materials &amp; Receipts</h2>
            <p className="text-sm text-slate-600 mt-1">
              Site Engineer creates material purchase lists; Site Foreman purchases items, uploads
              receipts, logs manual purchases, and holds exclusive OK approval.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canRequestItems && (
            <button
              type="button"
              onClick={() => setShowRequestForm((v) => !v)}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#008069] text-white text-xs font-semibold rounded-xl hover:bg-[#006d59] transition-colors cursor-pointer shadow-xs"
            >
              <Plus className="w-5 h-5" />
              {showRequestForm ? 'Close Request Form' : 'Add Material Request'}
            </button>
          )}
          {isForeman && (
            <button
              type="button"
              onClick={() => setShowManualForm((v) => !v)}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-amber-600 text-white text-xs font-semibold rounded-xl hover:bg-amber-700 transition-colors cursor-pointer shadow-xs"
            >
              <Plus className="w-5 h-5" />
              {showManualForm ? 'Close Manual Entry' : 'Manual Purchase + Receipt'}
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Total Items</p>
          <p className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1">
            {items.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Pending Purchase</p>
          <p className="text-xl font-bold text-amber-700 font-mono tabular-nums mt-1">
            {summary.pendingCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Purchased (Foreman OK)</p>
          <p className="text-xl font-bold text-emerald-700 font-mono tabular-nums mt-1">
            {summary.okCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Recorded Purchase Spend</p>
          <p className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1">
            {formatCurrency(summary.totalSpend)}
          </p>
        </div>
      </div>

      {canRequestItems && showRequestForm && (
        <form
          onSubmit={handleCreateRequest}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <h3 className="text-sm font-semibold text-slate-900">
            Site Engineer — Request Material for Purchase
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Material / Item Name *
              </label>
              <input
                type="text"
                required
                maxLength={200}
                placeholder="e.g., OPC Cement 50kg, 16mm Deformed Steel Bar"
                value={reqName}
                onChange={(e) => setReqName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Quantity *</label>
              <input
                type="number"
                required
                min="0.01"
                step="any"
                value={reqQty}
                onChange={(e) => setReqQty(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Unit *</label>
              <input
                type="text"
                required
                maxLength={40}
                placeholder="bags, tons, pcs, m"
                value={reqUnit}
                onChange={(e) => setReqUnit(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Specification / Delivery Notes
            </label>
            <input
              type="text"
              maxLength={1000}
              placeholder="Optional brand, grade, or site delivery location..."
              value={reqNotes}
              onChange={(e) => setReqNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowRequestForm(false)}
              className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingReq}
              className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              {submittingReq ? 'Adding...' : 'Add to Purchase List'}
            </button>
          </div>
        </form>
      )}

      {isForeman && showManualForm && (
        <form
          onSubmit={handleCreateManualPurchase}
          className="bg-white border border-amber-300 rounded-xl p-6 space-y-4"
        >
          <h3 className="text-sm font-semibold text-slate-900">
            Site Foreman — Log Manual Site Purchase &amp; Receipt
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Purchased Item Name *
              </label>
              <input
                type="text"
                required
                maxLength={200}
                placeholder="e.g., Binding Wire, PVC Elbow 4-inch"
                value={manName}
                onChange={(e) => setManName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Quantity *</label>
              <input
                type="number"
                required
                min="0.01"
                step="any"
                value={manQty}
                onChange={(e) => setManQty(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Unit *</label>
              <input
                type="text"
                required
                maxLength={40}
                value={manUnit}
                onChange={(e) => setManUnit(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Receipt Amount
              </label>
              <input
                type="number"
                min="0"
                step="any"
                placeholder="0"
                value={manAmount}
                onChange={(e) => setManAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Vendor / Shop Name
              </label>
              <input
                type="text"
                maxLength={160}
                placeholder="Supplier name"
                value={manVendor}
                onChange={(e) => setManVendor(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Upload Purchase Receipt (Raseed)
              </label>
              <label className="flex items-center gap-2 px-3 py-2 border border-slate-200 rounded-lg bg-slate-50 hover:bg-slate-100 cursor-pointer text-xs text-slate-700">
                <Upload className="w-4 h-4 text-slate-500 shrink-0" />
                <span className="truncate">
                  {manFile
                    ? `${manFile.fileName} (${formatFileSize(manFile.sizeBytes)})`
                    : 'Attach receipt photo/PDF'}
                </span>
                <input type="file" onChange={handleManualFile} className="hidden" />
              </label>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
            <input
              type="text"
              maxLength={1000}
              placeholder="Optional purchase notes..."
              value={manNotes}
              onChange={(e) => setManNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          {manError && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {manError}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowManualForm(false)}
              className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingManual}
              className="px-4 py-2 bg-amber-600 text-white text-xs font-semibold rounded-lg hover:bg-amber-700 disabled:opacity-60 cursor-pointer"
            >
              {submittingManual ? 'Saving...' : 'Save Manual Purchase & Mark OK'}
            </button>
          </div>
        </form>
      )}

      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(['all', 'pending', 'ok'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                filter === tab
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab === 'all' ? 'All Items' : tab === 'pending' ? 'Pending' : 'Purchased (OK)'}
            </button>
          ))}
        </div>
        {!isForeman && (
          <span className="text-xs text-slate-500">
            Note: Only Site Foreman can mark purchase items OK.
          </span>
        )}
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Loading purchase list...
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <ShoppingBag className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-900">No purchase items in this view</p>
          <p className="text-xs text-slate-500 mt-1">
            Material requests from the Site Engineer and manual purchases by the Foreman appear
            here.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-5">Material &amp; Notes</th>
                  <th className="py-3 px-4 text-right">Qty</th>
                  <th className="py-3 px-4">Source / Requested By</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Foreman Status</th>
                  <th className="py-3 px-5 text-right">Receipt &amp; Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredItems.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="py-3.5 px-5">
                      <p className="font-medium text-slate-900">{item.itemName}</p>
                      <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap gap-2">
                        {item.vendorName && <span>Vendor: {item.vendorName}</span>}
                        {item.notes && (
                          <>
                            {item.vendorName && <span aria-hidden="true">·</span>}
                            <span>{item.notes}</span>
                          </>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-900">
                      {item.quantity} {item.unit}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600">
                      <div>{item.requestedByName}</div>
                      <div className="text-slate-400">
                        {item.source === 'foreman_manual' ? 'Foreman Manual' : 'Engineer List'}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-900">
                      {item.amount > 0 ? formatCurrency(item.amount) : '—'}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-medium">
                      {item.status === 'ok' ? (
                        <span className="inline-flex items-center gap-1.5 text-emerald-700">
                          <CheckCircle2 className="w-4 h-4" />
                          OK · {item.purchasedByName || 'Foreman'}
                        </span>
                      ) : (
                        <span className="text-amber-700">Pending Purchase</span>
                      )}
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <div className="inline-flex items-center gap-2">
                        {item.receiptBlobId && (
                          <button
                            type="button"
                            onClick={() => setViewerItem(item)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-900 rounded-lg transition-colors cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Receipt
                          </button>
                        )}
                        {isForeman && item.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => openForemanActionModal(item)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg transition-colors cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Mark OK + Receipt
                          </button>
                        )}
                        {isForeman && item.status === 'ok' && !item.receiptBlobId && (
                          <button
                            type="button"
                            onClick={() => openForemanActionModal(item)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg transition-colors cursor-pointer"
                          >
                            <Receipt className="w-3.5 h-3.5" />
                            Upload Receipt
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={sharingId === item.id}
                          onClick={() => handleSharePurchase(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-emerald-50 hover:bg-emerald-100 text-[#008069] border border-emerald-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                          title="Share purchase item or receipt to WhatsApp or other apps"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          Share
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {actionItem && isForeman && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleForemanConfirmOk}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {actionItem.status === 'pending'
                  ? 'Confirm Purchase OK & Upload Receipt'
                  : 'Attach Purchase Receipt'}
              </h3>
              <p className="text-xs text-slate-600 mt-1">
                {actionItem.itemName} ({actionItem.quantity} {actionItem.unit})
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Total Amount
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  required
                  value={actionAmount}
                  onChange={(e) => setActionAmount(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Vendor Name
                </label>
                <input
                  type="text"
                  maxLength={160}
                  placeholder="Supplier"
                  value={actionVendor}
                  onChange={(e) => setActionVendor(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Upload Receipt (Raseed) {actionItem.status === 'ok' ? '*' : ''}
              </label>
              <label className="flex items-center gap-2 px-3 py-2.5 border border-slate-200 rounded-lg bg-slate-50 hover:bg-slate-100 cursor-pointer text-xs text-slate-700">
                <Upload className="w-4 h-4 text-slate-500 shrink-0" />
                <span className="truncate">
                  {actionFile
                    ? `${actionFile.fileName} (${formatFileSize(actionFile.sizeBytes)})`
                    : 'Choose receipt image or PDF'}
                </span>
                <input type="file" onChange={handleActionFile} className="hidden" />
              </label>
            </div>

            {actionError && (
              <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {actionError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setActionItem(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingAction || (actionItem.status === 'ok' && !actionFile)}
                className="px-4 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-lg hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
              >
                {submittingAction
                  ? 'Saving...'
                  : actionItem.status === 'pending'
                    ? 'Confirm OK'
                    : 'Save Receipt'}
              </button>
            </div>
          </form>
        </div>
      )}

      {viewerItem && viewerItem.receiptBlobId && (
        <FileViewerModal
          projectId={projectId}
          blobId={viewerItem.receiptBlobId}
          title={`Purchase Receipt — ${viewerItem.itemName}`}
          fileName={viewerItem.receiptFileName}
          commentContext={{
            targetType: 'purchase',
            targetId: viewerItem.id,
            currentUser,
            effectiveRole,
          }}
          onOpenChat={onOpenChat}
          onClose={() => setViewerItem(null)}
        />
      )}

      {shareFallback && (
        <ShareSheetModal payload={shareFallback} onClose={() => setShareFallback(null)} />
      )}
    </div>
  );
};
