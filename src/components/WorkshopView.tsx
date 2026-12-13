import React, { useCallback, useEffect, useState } from 'react';
import { Camera, CheckCircle2, Eye, FileText, Plus, Share2, Upload, Wrench } from 'lucide-react';
import {
  createWorkshopItem,
  fetchFileBlob,
  listWorkshopItems,
  uploadWorkshopItemPhoto,
} from '../services/firestoreService';
import { EffectiveRole, WorkshopItem } from '../types';
import {
  formatFileSize,
  PreparedFilePayload,
  prepareFileForUpload,
} from '../utils/fileHelpers';
import { getCachedWorkshopItems } from '../utils/localCache';
import { SharePayload, tryNativeShare } from '../utils/shareHelpers';
import { FileViewerModal } from './FileViewerModal';
import { ShareSheetModal } from './ShareSheetModal';

interface WorkshopViewProps {
  projectId: string;
  effectiveRole: EffectiveRole;
  currentUser: { uid: string; displayName: string };
  onOpenChat?: () => void;
}

interface ViewerTarget {
  itemId: string;
  blobId?: string;
  title: string;
  fileName?: string;
  externalUrl?: string;
}

export const WorkshopView: React.FC<WorkshopViewProps> = ({
  projectId,
  effectiveRole,
  currentUser,
  onOpenChat,
}) => {
  const canCreateList = effectiveRole === 'site_engineer' || effectiveRole === 'admin';
  const canUploadWorkshopPhoto =
    effectiveRole === 'workshop_staff' || effectiveRole === 'admin';

  const [items, setItems] = useState<WorkshopItem[]>(
    () => getCachedWorkshopItems(projectId) || []
  );
  const [loading, setLoading] = useState(
    () => !(getCachedWorkshopItems(projectId)?.length)
  );
  const [showCreateForm, setShowCreateForm] = useState(false);

  // Engineer create workshop item form
  const [itemName, setItemName] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState('pcs');
  const [specifications, setSpecifications] = useState('');
  const [referenceFile, setReferenceFile] = useState<PreparedFilePayload | null>(null);
  const [refExternalUrl, setRefExternalUrl] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [submittingCreate, setSubmittingCreate] = useState(false);

  // Workshop staff upload pic modal
  const [editingItem, setEditingItem] = useState<WorkshopItem | null>(null);
  const [status, setStatus] = useState<'pending' | 'in_progress' | 'completed'>('in_progress');
  const [photoCaption, setPhotoCaption] = useState('');
  const [photoFile, setPhotoFile] = useState<PreparedFilePayload | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [submittingPhoto, setSubmittingPhoto] = useState(false);

  const [viewerTarget, setViewerTarget] = useState<ViewerTarget | null>(null);
  const [shareFallback, setShareFallback] = useState<SharePayload | null>(null);
  const [sharingId, setSharingId] = useState<string | null>(null);

  const handleShareWorkshopItem = async (item: WorkshopItem) => {
    setSharingId(item.id);
    try {
      const targetBlobId = item.photoBlobId || item.refBlobId;
      const blob = targetBlobId ? await fetchFileBlob(projectId, targetBlobId) : null;
      const payload: SharePayload = {
        title: `Workshop Item: ${item.itemName}`,
        text: [
          `Quantity: ${item.quantity} ${item.unit}`,
          `Status: ${statusLabel(item.status)}`,
          item.specifications ? `Specs: ${item.specifications}` : '',
          item.photoCaption ? `Note: ${item.photoCaption}` : '',
        ]
          .filter(Boolean)
          .join('\n'),
        url: item.refExternalUrl || (typeof window !== 'undefined' ? window.location.href : undefined),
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

  const loadWorkshop = useCallback(async () => {
    const cached = getCachedWorkshopItems(projectId);
    if (cached && cached.length > 0) {
      setItems(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    try {
      const list = await listWorkshopItems(projectId);
      setItems(list);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    loadWorkshop();
  }, [loadWorkshop]);

  const handlePickReferenceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setCreateError(null);
    if (!file) {
      setReferenceFile(null);
      return;
    }
    try {
      setReferenceFile(await prepareFileForUpload(file));
    } catch (err) {
      setReferenceFile(null);
      setCreateError(
        err instanceof Error ? err.message : 'Unable to process reference file or drawing.'
      );
    }
  };

  const handleCreateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemName.trim() || Number(quantity) <= 0) return;
    setSubmittingCreate(true);
    setCreateError(null);
    try {
      const created = await createWorkshopItem(
        projectId,
        {
          itemName,
          quantity: Number(quantity),
          unit,
          specifications,
          referenceFile,
          refExternalUrl,
        },
        currentUser
      );
      setItems((prev) => [created, ...prev]);
      setItemName('');
      setQuantity('1');
      setUnit('pcs');
      setSpecifications('');
      setReferenceFile(null);
      setRefExternalUrl('');
      setShowCreateForm(false);
    } finally {
      setSubmittingCreate(false);
    }
  };

  const openUploadModal = (item: WorkshopItem) => {
    setEditingItem(item);
    setStatus(item.status === 'pending' ? 'in_progress' : item.status);
    setPhotoCaption(item.photoCaption || '');
    setPhotoFile(null);
    setPhotoError(null);
  };

  const handlePickPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setPhotoError(null);
    if (!file) {
      setPhotoFile(null);
      return;
    }
    try {
      setPhotoFile(await prepareFileForUpload(file));
    } catch (err) {
      setPhotoFile(null);
      setPhotoError(err instanceof Error ? err.message : 'Unable to process workshop photo.');
    }
  };

  const handleSaveWorkshopUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    setSubmittingPhoto(true);
    setPhotoError(null);
    try {
      await uploadWorkshopItemPhoto(
        projectId,
        editingItem.id,
        {
          status,
          photoFile,
          existingPhotoBlobId: editingItem.photoBlobId,
          existingPhotoFileName: editingItem.photoFileName,
          photoCaption,
        },
        currentUser
      );
      await loadWorkshop();
      setEditingItem(null);
    } finally {
      setSubmittingPhoto(false);
    }
  };

  const statusLabel = (s: WorkshopItem['status']) => {
    if (s === 'completed') return 'Fabrication Completed';
    if (s === 'in_progress') return 'In Fabrication';
    return 'Queued';
  };

  return (
    <div className="space-y-6">
      <div className="bg-white/95 border border-slate-200/90 rounded-2xl p-5 shadow-xs flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-orange-500 to-amber-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <Wrench className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900">Workshop Fabrication Folder</h2>
            <p className="text-sm text-slate-600 mt-1">
              Company Site Engineer adds items to fabricate along with reference pictures or
              drawings, and Workshop Staff upload fabrication progress photos.
            </p>
          </div>
        </div>

        {canCreateList && (
          <button
            type="button"
            onClick={() => setShowCreateForm((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#008069] text-white text-xs font-semibold rounded-xl hover:bg-[#006d59] transition-colors shrink-0 cursor-pointer shadow-xs"
          >
            <Plus className="w-5 h-5" />
            {showCreateForm ? 'Close Form' : 'Add Workshop Item'}
          </button>
        )}
      </div>

      {canCreateList && showCreateForm && (
        <form
          onSubmit={handleCreateItem}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <h3 className="text-sm font-semibold text-slate-900">
            Site Engineer — Add Item, Reference Photo, or Drawing for Workshop
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Item Name *</label>
              <input
                type="text"
                required
                maxLength={200}
                placeholder="e.g., Steel Staircase Handrail, MS Window Grill"
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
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
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Unit *</label>
              <input
                type="text"
                required
                maxLength={40}
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Upload Reference Picture or Drawing (Image / PDF)
              </label>
              <label className="flex items-center gap-2 px-3 py-2 border border-slate-200 rounded-lg bg-slate-50 hover:bg-slate-100 cursor-pointer text-xs text-slate-700">
                <Upload className="w-4 h-4 text-slate-500 shrink-0" />
                <span className="truncate">
                  {referenceFile
                    ? `${referenceFile.fileName} (${formatFileSize(referenceFile.sizeBytes)})`
                    : 'Attach reference photo or drawing'}
                </span>
                <input
                  type="file"
                  accept="image/*,.pdf,.dwg,.dxf"
                  onChange={handlePickReferenceFile}
                  className="hidden"
                />
              </label>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                External CAD / Drawing Link (Optional)
              </label>
              <input
                type="url"
                maxLength={500}
                placeholder="https://..."
                value={refExternalUrl}
                onChange={(e) => setRefExternalUrl(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Dimensions &amp; Fabrication Specifications
            </label>
            <textarea
              rows={2}
              maxLength={1500}
              placeholder="Dimensions, steel gauge, finish, drawing reference..."
              value={specifications}
              onChange={(e) => setSpecifications(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          {createError && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {createError}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingCreate}
              className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              {submittingCreate ? 'Adding...' : 'Add to Workshop List'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Loading workshop items...
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <Wrench className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-900">No workshop items listed yet</p>
          <p className="text-xs text-slate-500 mt-1">
            {canCreateList
              ? 'Add items, reference photos, or drawings for the workshop above.'
              : 'Items added by the Company Site Engineer will appear here for photo upload.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {items.map((item) => {
            const hasReference = Boolean(item.refBlobId || item.refExternalUrl);
            return (
              <div
                key={item.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-base font-bold text-slate-900">{item.itemName}</h3>
                      <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                        {item.quantity} {item.unit} · Requested by {item.createdByName}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-medium shrink-0 ${
                        item.status === 'completed'
                          ? 'text-emerald-700'
                          : item.status === 'in_progress'
                            ? 'text-amber-700'
                            : 'text-slate-500'
                      }`}
                    >
                      {statusLabel(item.status)}
                    </span>
                  </div>

                  {item.specifications && (
                    <p className="text-xs text-slate-600 mt-3 leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-3">
                      {item.specifications}
                    </p>
                  )}

                  {item.photoBlobId && (
                    <div className="mt-3 text-xs text-slate-600 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                      <span>
                        Fabricated pic by {item.photoUploadedByName || 'Workshop'}
                        {item.photoCaption ? ` · ${item.photoCaption}` : ''}
                      </span>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {hasReference && (
                      <button
                        type="button"
                        onClick={() =>
                          setViewerTarget({
                            itemId: item.id,
                            blobId: item.refBlobId,
                            title: `Reference Drawing / Pic — ${item.itemName}`,
                            fileName: item.refFileName,
                            externalUrl: item.refExternalUrl,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 rounded-lg transition-colors cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5 text-amber-600" />
                        Reference Pic / Drawing
                      </button>
                    )}

                    {item.photoBlobId ? (
                      <button
                        type="button"
                        onClick={() =>
                          setViewerTarget({
                            itemId: item.id,
                            blobId: item.photoBlobId,
                            title: `Workshop Photo — ${item.itemName}`,
                            fileName: item.photoFileName,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-900 rounded-lg transition-colors cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        View Workshop Pic
                      </button>
                    ) : (
                      !hasReference && (
                        <span className="text-xs text-slate-400">No workshop pic uploaded yet</span>
                      )
                    )}
                    <button
                      type="button"
                      disabled={sharingId === item.id}
                      onClick={() => handleShareWorkshopItem(item)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-emerald-50 hover:bg-emerald-100 text-[#008069] border border-emerald-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                      title="Share workshop item to WhatsApp or other apps"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      Share
                    </button>
                  </div>

                  {canUploadWorkshopPhoto &&
                    (item.status !== 'completed' || effectiveRole === 'admin') && (
                      <button
                        type="button"
                        onClick={() => openUploadModal(item)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white rounded-lg transition-colors cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        {item.photoBlobId ? 'Update Pic / Status' : 'Upload Item Pic'}
                      </button>
                    )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {editingItem && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveWorkshopUpdate}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <div>
              <h3 className="text-base font-bold text-slate-900">Upload Workshop Item Photo</h3>
              <p className="text-xs text-slate-600 mt-1">
                {editingItem.itemName} ({editingItem.quantity} {editingItem.unit})
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Fabrication Status
              </label>
              <select
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as 'pending' | 'in_progress' | 'completed')
                }
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="pending">Queued</option>
                <option value="in_progress">In Fabrication</option>
                <option value="completed">Fabrication Completed</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Workshop Item Picture
              </label>
              <label className="flex items-center gap-2 px-3 py-2.5 border border-slate-200 rounded-lg bg-slate-50 hover:bg-slate-100 cursor-pointer text-xs text-slate-700">
                <Upload className="w-4 h-4 text-slate-500 shrink-0" />
                <span className="truncate">
                  {photoFile
                    ? `${photoFile.fileName} (${formatFileSize(photoFile.sizeBytes)})`
                    : 'Choose workshop photo (JPG / PNG)'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePickPhoto}
                  className="hidden"
                />
              </label>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Photo Caption / Progress Note
              </label>
              <input
                type="text"
                maxLength={500}
                placeholder="e.g., Welding complete, ready for primer coat"
                value={photoCaption}
                onChange={(e) => setPhotoCaption(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            {photoError && (
              <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {photoError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingPhoto}
                className="px-4 py-2 bg-amber-600 text-white text-xs font-semibold rounded-lg hover:bg-amber-700 disabled:opacity-60 cursor-pointer"
              >
                {submittingPhoto ? 'Uploading...' : 'Save Workshop Update'}
              </button>
            </div>
          </form>
        </div>
      )}

      {viewerTarget && (
        <FileViewerModal
          projectId={projectId}
          blobId={viewerTarget.blobId}
          title={viewerTarget.title}
          fileName={viewerTarget.fileName}
          externalUrl={viewerTarget.externalUrl}
          commentContext={{
            targetType: 'workshop',
            targetId: viewerTarget.itemId,
            currentUser,
            effectiveRole,
          }}
          onOpenChat={onOpenChat}
          onClose={() => setViewerTarget(null)}
        />
      )}

      {shareFallback && (
        <ShareSheetModal payload={shareFallback} onClose={() => setShareFallback(null)} />
      )}
    </div>
  );
};
