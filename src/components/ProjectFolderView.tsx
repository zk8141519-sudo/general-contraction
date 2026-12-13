import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronRight,
  Eye,
  FileText,
  Image as ImageIcon,
  MessageSquare,
  Plus,
  Search,
  Send,
  Share2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  createProjectDocument,
  deleteProjectDocument,
  fetchFileBlob,
  listDocumentsByFolder,
} from '../services/firestoreService';
import {
  DOC_FOLDER_CONFIG,
  DocFolder,
  EffectiveRole,
  ProjectDocument,
  ROLE_LABELS,
} from '../types';
import {
  formatFileSize,
  getTodayIsoDate,
  PreparedFilePayload,
  prepareFileForUpload,
} from '../utils/fileHelpers';
import { getCachedFolderDocs, setCachedFolderDocs } from '../utils/localCache';
import { SharePayload, tryNativeShare } from '../utils/shareHelpers';
import { FileViewerModal } from './FileViewerModal';
import { ShareSheetModal } from './ShareSheetModal';

interface ProjectFolderViewProps {
  projectId: string;
  folder: DocFolder;
  effectiveRole: EffectiveRole;
  currentUser: { uid: string; displayName: string };
  onOpenChat?: () => void;
}

const SitePhotoThumbnail: React.FC<{
  projectId: string;
  item: ProjectDocument;
  onOpen: () => void;
}> = ({ projectId, item, onOpen }) => {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!item.blobId) return;
    fetchFileBlob(projectId, item.blobId)
      .then((blob) => {
        if (active && blob?.mimeType.startsWith('image/')) {
          setSrc(blob.dataUrl);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [projectId, item.blobId]);

  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full aspect-[4/3] bg-slate-100 border-b border-slate-200 overflow-hidden flex items-center justify-center cursor-pointer group"
    >
      {src ? (
        <img
          src={src}
          alt={item.title}
          className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
        />
      ) : (
        <div className="flex flex-col items-center gap-1 text-slate-400">
          <ImageIcon className="w-6 h-6" />
          <span className="text-[11px]">Loading photo</span>
        </div>
      )}
    </button>
  );
};

export const ProjectFolderView: React.FC<ProjectFolderViewProps> = ({
  projectId,
  folder,
  effectiveRole,
  currentUser,
  onOpenChat,
}) => {
  const config = DOC_FOLDER_CONFIG[folder];
  const isSitePictures = folder === 'site_pictures';
  const canUpload = effectiveRole === 'admin' || effectiveRole === 'site_engineer';

  const [docs, setDocs] = useState<ProjectDocument[]>(
    () => getCachedFolderDocs(projectId, folder) || []
  );
  const [loading, setLoading] = useState(
    () => !(getCachedFolderDocs(projectId, folder)?.length)
  );
  const [searchTerm, setSearchTerm] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [expandedDates, setExpandedDates] = useState<Record<string, boolean>>(() => {
    const cached = getCachedFolderDocs(projectId, folder);
    if (folder === 'site_pictures' && cached && cached.length > 0) {
      return { [cached[0].entryDate || 'Undated']: true };
    }
    return {};
  });
  const [showUploadForm, setShowUploadForm] = useState(false);

  // Upload form fields
  const [title, setTitle] = useState('');
  const [referenceCode, setReferenceCode] = useState('');
  const [entryDate, setEntryDate] = useState(getTodayIsoDate());
  const [notes, setNotes] = useState('');
  const [letterBody, setLetterBody] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  const [preparedFiles, setPreparedFiles] = useState<PreparedFilePayload[]>([]);
  const [preparingCount, setPreparingCount] = useState(0);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [viewerDoc, setViewerDoc] = useState<ProjectDocument | null>(null);
  const [viewerSidebarTab, setViewerSidebarTab] = useState<'comments' | 'chat'>('comments');
  const [shareFallback, setShareFallback] = useState<SharePayload | null>(null);
  const [sharingDocId, setSharingDocId] = useState<string | null>(null);

  const openViewer = (item: ProjectDocument, tab: 'comments' | 'chat' = 'comments') => {
    setViewerSidebarTab(tab);
    setViewerDoc(item);
  };

  const handleShareDoc = async (item: ProjectDocument) => {
    setSharingDocId(item.id);
    try {
      const blob = item.blobId ? await fetchFileBlob(projectId, item.blobId) : null;
      const payload: SharePayload = {
        title: `${config.shortLabel}: ${item.title}`,
        text: [
          item.referenceCode ? `Ref: ${item.referenceCode}` : '',
          item.entryDate ? `Date: ${item.entryDate}` : '',
          item.notes || '',
          item.letterBody ? item.letterBody.slice(0, 400) : '',
          `Uploaded by: ${item.uploadedByName}`,
        ]
          .filter(Boolean)
          .join('\n'),
        url: item.externalUrl || (typeof window !== 'undefined' ? window.location.href : undefined),
        blob,
      };
      const res = await tryNativeShare(payload);
      if (res === 'fallback') {
        setShareFallback(payload);
      }
    } finally {
      setSharingDocId(null);
    }
  };

  const loadFolder = useCallback(async () => {
    const cached = getCachedFolderDocs(projectId, folder);
    if (cached && cached.length > 0) {
      setDocs(cached);
      setLoading(false);
      if (folder === 'site_pictures') {
        const latestDate = cached[0].entryDate || 'Undated';
        setExpandedDates((prev) => (Object.keys(prev).length > 0 ? prev : { [latestDate]: true }));
      }
    } else {
      setLoading(true);
    }

    try {
      const list = await listDocumentsByFolder(projectId, folder);
      setDocs(list);
      if (folder === 'site_pictures' && list.length > 0) {
        const latestDate = list[0].entryDate || 'Undated';
        setExpandedDates((prev) => (Object.keys(prev).length > 0 ? prev : { [latestDate]: true }));
      }
    } finally {
      setLoading(false);
    }
  }, [projectId, folder]);

  useEffect(() => {
    setShowUploadForm(false);
    setSearchTerm('');
    setDateFilter('');
    setPreparedFiles([]);
    setFileError(null);
    loadFolder();
  }, [loadFolder]);

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    setFileError(null);
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    if (!isSitePictures) {
      try {
        const prepared = await prepareFileForUpload(files[0]);
        setPreparedFiles([prepared]);
        if (!title.trim()) {
          setTitle(files[0].name.replace(/\.[^.]+$/, ''));
        }
      } catch (err) {
        setPreparedFiles([]);
        setFileError(err instanceof Error ? err.message : 'Unable to process selected file.');
      }
      return;
    }

    setPreparingCount(files.length);
    const nextPrepared: PreparedFilePayload[] = [];
    const errors: string[] = [];

    for (const f of files) {
      try {
        const p = await prepareFileForUpload(f);
        nextPrepared.push(p);
      } catch (err) {
        errors.push(`${f.name}: ${err instanceof Error ? err.message : 'Failed'}`);
      }
    }

    setPreparedFiles((prev) => [...prev, ...nextPrepared]);
    setPreparingCount(0);
    if (errors.length > 0) {
      setFileError(errors.join(' | '));
    }
    e.target.value = '';
  };

  const removeQueuedFile = (index: number) => {
    setPreparedFiles((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (isSitePictures) {
      if (preparedFiles.length === 0 && !externalUrl.trim()) {
        setFileError('Please select one or more site pictures to upload.');
        return;
      }

      setSubmitting(true);
      setFileError(null);
      try {
        const targetDate = entryDate || getTodayIsoDate();
        const createdBatch: ProjectDocument[] = [];
        const total = preparedFiles.length;

        if (total > 0) {
          for (let i = 0; i < total; i++) {
            setUploadProgress(`Uploading photo ${i + 1} of ${total}...`);
            const file = preparedFiles[i];
            const baseTitle = title.trim()
              ? total > 1
                ? `${title.trim()} (${i + 1}/${total})`
                : title.trim()
              : file.fileName.replace(/\.[^.]+$/, '');

            const created = await createProjectDocument(
              projectId,
              folder,
              {
                title: baseTitle,
                referenceCode,
                notes,
                entryDate: targetDate,
                externalUrl: i === 0 ? externalUrl : undefined,
                file,
              },
              {
                uid: currentUser.uid,
                displayName: currentUser.displayName,
                role: effectiveRole,
              }
            );
            createdBatch.push(created);
          }
        } else {
          const created = await createProjectDocument(
            projectId,
            folder,
            {
              title: title.trim() || `Site Pictures (${targetDate})`,
              referenceCode,
              notes,
              entryDate: targetDate,
              externalUrl,
            },
            {
              uid: currentUser.uid,
              displayName: currentUser.displayName,
              role: effectiveRole,
            }
          );
          createdBatch.push(created);
        }

        setDocs((prev) => [...createdBatch.reverse(), ...prev]);
        setExpandedDates((prev) => ({ ...prev, [targetDate]: true }));
        setTitle('');
        setReferenceCode('');
        setNotes('');
        setExternalUrl('');
        setPreparedFiles([]);
        setShowUploadForm(false);
      } finally {
        setUploadProgress(null);
        setSubmitting(false);
      }
      return;
    }

    if (!title.trim()) return;
    if (preparedFiles.length === 0 && !externalUrl.trim() && !letterBody.trim()) {
      setFileError('Please attach a file, enter an external file link, or compose letter text.');
      return;
    }

    setSubmitting(true);
    setFileError(null);
    try {
      const created = await createProjectDocument(
        projectId,
        folder,
        {
          title,
          referenceCode,
          notes,
          letterBody: config.supportsLetterComposer ? letterBody : undefined,
          entryDate,
          externalUrl,
          file: preparedFiles[0] || null,
        },
        {
          uid: currentUser.uid,
          displayName: currentUser.displayName,
          role: effectiveRole,
        }
      );
      setDocs((prev) => [created, ...prev]);
      setTitle('');
      setReferenceCode('');
      setNotes('');
      setLetterBody('');
      setExternalUrl('');
      setPreparedFiles([]);
      setShowUploadForm(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (docItem: ProjectDocument) => {
    await deleteProjectDocument(projectId, docItem.id, docItem.blobId);
    setDocs((prev) => {
      const next = prev.filter((d) => d.id !== docItem.id);
      setCachedFolderDocs(projectId, folder, next);
      return next;
    });
  };

  const filteredDocs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return docs.filter((d) => {
      if (dateFilter && d.entryDate !== dateFilter) return false;
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        (d.referenceCode && d.referenceCode.toLowerCase().includes(q)) ||
        (d.notes && d.notes.toLowerCase().includes(q)) ||
        d.uploadedByName.toLowerCase().includes(q)
      );
    });
  }, [docs, searchTerm, dateFilter]);

  const dateGroups = useMemo(() => {
    const map = new Map<string, ProjectDocument[]>();
    for (const item of filteredDocs) {
      const dateKey = item.entryDate || 'Undated';
      const existing = map.get(dateKey) || [];
      existing.push(item);
      map.set(dateKey, existing);
    }
    return Array.from(map.entries()).sort(([a], [b]) => {
      if (a === 'Undated') return 1;
      if (b === 'Undated') return -1;
      return b.localeCompare(a);
    });
  }, [filteredDocs]);

  const orderedDocs = useMemo(
    () => (isSitePictures ? dateGroups.flatMap(([, items]) => items) : filteredDocs),
    [isSitePictures, dateGroups, filteredDocs]
  );

  const viewerIndex = viewerDoc
    ? orderedDocs.findIndex((d) => d.id === viewerDoc.id)
    : -1;

  const toggleDateFolder = (dateKey: string) => {
    setExpandedDates((prev) => ({ ...prev, [dateKey]: !prev[dateKey] }));
  };

  return (
    <div className="space-y-6">
      <div className="bg-white/95 border border-slate-200/90 rounded-2xl p-5 shadow-xs flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#00a884] to-[#008069] text-white flex items-center justify-center shrink-0 shadow-xs">
            {isSitePictures ? <ImageIcon className="w-6 h-6" /> : <FileText className="w-6 h-6" />}
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900">{config.title}</h2>
            <p className="text-sm text-slate-600 mt-1">
              {isSitePictures
                ? 'Upload multiple daily site pictures at once, automatically saved and organized by date.'
                : config.description}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {!canUpload && (
            <span className="text-xs text-slate-500">
              Read-only access ({ROLE_LABELS[effectiveRole]})
            </span>
          )}
          {canUpload && (
            <button
              type="button"
              onClick={() => setShowUploadForm((v) => !v)}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#008069] text-white text-xs font-semibold rounded-xl hover:bg-[#006d59] transition-colors whitespace-nowrap cursor-pointer shadow-xs"
            >
              <Plus className="w-5 h-5" />
              {showUploadForm
                ? 'Close Upload Section'
                : config.supportsLetterComposer
                  ? 'Make / Upload Handover Letter'
                  : isSitePictures
                    ? 'Upload Daily Site Photos'
                    : `Upload to ${config.shortLabel}`}
            </button>
          )}
        </div>
      </div>

      {canUpload && showUploadForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              {isSitePictures ? 'Upload Multiple Daily Site Pictures' : `New Entry — ${config.title}`}
            </h3>
            <span className="text-xs text-slate-500">{config.acceptHint}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {isSitePictures
                  ? 'Batch Title / Work Zone (Optional — defaults to photo filename)'
                  : 'Document / Picture Title *'}
              </label>
              <input
                type="text"
                required={!isSitePictures}
                maxLength={200}
                placeholder={
                  isSitePictures
                    ? 'e.g., First Floor Slab Steel Fixing (optional)'
                    : `Enter ${config.shortLabel.toLowerCase()} title...`
                }
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {isSitePictures ? 'Photo Date (Saves Date-Wise) *' : 'Date'}
              </label>
              <input
                type="date"
                required={isSitePictures}
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Reference / Zone Code
              </label>
              <input
                type="text"
                maxLength={80}
                placeholder={isSitePictures ? 'e.g., ZONE-A, LEVEL-2' : 'e.g., REV-02, NTG-14'}
                value={referenceCode}
                onChange={(e) => setReferenceCode(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {isSitePictures ? 'Select Multiple Site Photos' : 'Attach File or Photo'}
              </label>
              <label className="flex items-center gap-2 px-3 py-2 border border-slate-200 rounded-lg bg-slate-50 hover:bg-slate-100 cursor-pointer text-xs text-slate-700">
                <Upload className="w-4 h-4 text-slate-500 shrink-0" />
                <span className="truncate">
                  {preparingCount > 0
                    ? `Compressing ${preparingCount} photos...`
                    : isSitePictures
                      ? preparedFiles.length > 0
                        ? `${preparedFiles.length} photo(s) queued — click to add more`
                        : 'Select multiple photos at once (JPG / PNG / WebP)'
                      : preparedFiles[0]
                        ? `${preparedFiles[0].fileName} (${formatFileSize(preparedFiles[0].sizeBytes)})`
                        : 'Choose file (auto-compresses site photos)'}
                </span>
                <input
                  type="file"
                  multiple={isSitePictures}
                  accept={isSitePictures ? 'image/*' : undefined}
                  onChange={handleFilePick}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {isSitePictures && preparedFiles.length > 0 && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
              <p className="text-xs font-medium text-slate-700 mb-2">
                Queued Photos for {entryDate} ({preparedFiles.length})
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
                {preparedFiles.map((file, idx) => (
                  <div
                    key={`${file.fileName}-${idx}`}
                    className="relative bg-white border border-slate-200 rounded-lg overflow-hidden"
                  >
                    <img
                      src={file.dataUrl}
                      alt={file.fileName}
                      className="w-full aspect-square object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => removeQueuedFile(idx)}
                      className="absolute top-1 right-1 p-1 bg-slate-900/80 text-white rounded hover:bg-rose-700 cursor-pointer"
                      aria-label={`Remove ${file.fileName}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                    <p className="px-1.5 py-1 text-[10px] font-mono text-slate-600 truncate">
                      {file.fileName}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {config.supportsLetterComposer && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Compose Handover Letter Text
              </label>
              <textarea
                rows={5}
                maxLength={8000}
                placeholder="Write formal handover letter details (recipient, handed-over areas, date, remarks) or attach a signed scan above..."
                value={letterBody}
                onChange={(e) => setLetterBody(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Notes / Remarks
              </label>
              <input
                type="text"
                maxLength={2000}
                placeholder="Optional site remarks or zone details..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                External Link (Optional)
              </label>
              <input
                type="url"
                maxLength={500}
                placeholder="https://..."
                value={externalUrl}
                onChange={(e) => setExternalUrl(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
          </div>

          {fileError && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3.5 py-2.5">
              {fileError}
            </p>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-xs text-amber-700 font-medium">{uploadProgress || ''}</span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowUploadForm(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || preparingCount > 0}
                className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
              >
                {submitting
                  ? uploadProgress || 'Uploading...'
                  : isSitePictures && preparedFiles.length > 1
                    ? `Upload ${preparedFiles.length} Photos for ${entryDate}`
                    : 'Save & Upload'}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder={`Search ${config.shortLabel.toLowerCase()}...`}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          {isSitePictures && (
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg"
                aria-label="Filter site photos by date"
              />
              {dateFilter && (
                <button
                  type="button"
                  onClick={() => setDateFilter('')}
                  className="text-xs text-amber-700 hover:underline cursor-pointer"
                >
                  All Dates
                </button>
              )}
            </div>
          )}
        </div>

        <span className="text-xs text-slate-500 font-mono tabular-nums">
          {filteredDocs.length} {filteredDocs.length === 1 ? 'record' : 'records'}
          {isSitePictures ? ` across ${dateGroups.length} date(s)` : ''}
        </span>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Loading {config.title.toLowerCase()}...
        </div>
      ) : filteredDocs.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <FileText className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-900">No entries in {config.title} yet</p>
          <p className="text-xs text-slate-500 mt-1">
            {canUpload
              ? 'Use the upload button above to add files, drawings, or records to this folder.'
              : 'Files uploaded by the Company Site Engineer will appear here.'}
          </p>
        </div>
      ) : isSitePictures ? (
        <div className="space-y-4">
          {dateGroups.map(([dateKey, items]) => {
            const isExpanded = dateFilter ? true : Boolean(expandedDates[dateKey]);
            return (
              <section
                key={dateKey}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => toggleDateFolder(dateKey)}
                  className="w-full px-5 py-3.5 bg-slate-50 hover:bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-4 text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    {isExpanded ? (
                      <ChevronDown className="w-4 h-4 text-slate-500" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-slate-500" />
                    )}
                    <Calendar className="w-4 h-4 text-amber-600" />
                    <span className="text-sm font-bold font-mono text-slate-900">{dateKey}</span>
                    <span className="text-xs text-slate-500">
                      · {items.length} {items.length === 1 ? 'picture' : 'pictures'}
                    </span>
                  </div>
                  <span className="text-xs font-medium text-slate-600">
                    {isExpanded ? 'Collapse' : 'Open Date Folder'}
                  </span>
                </button>

                {isExpanded && (
                  <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {items.map((item) => {
                      const canDelete =
                        effectiveRole === 'admin' ||
                        (effectiveRole === 'site_engineer' &&
                          item.uploadedBy === currentUser.uid);

                      return (
                        <div
                          key={item.id}
                          className="border border-slate-200 rounded-lg overflow-hidden bg-white flex flex-col justify-between"
                        >
                          {item.blobId && item.mimeType?.startsWith('image/') ? (
                            <SitePhotoThumbnail
                              projectId={projectId}
                              item={item}
                              onOpen={() => setViewerDoc(item)}
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() => setViewerDoc(item)}
                              className="w-full aspect-[4/3] bg-slate-50 border-b border-slate-200 flex items-center justify-center text-slate-400 cursor-pointer"
                            >
                              <ImageIcon className="w-7 h-7" />
                            </button>
                          )}

                          <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                            <div>
                              <p className="text-sm font-semibold text-slate-900 truncate">
                                {item.title}
                              </p>
                              <p className="text-xs text-slate-500 mt-0.5 truncate">
                                {[item.referenceCode, item.uploadedByName, item.notes]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            </div>

                            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <button
                                  type="button"
                                  onClick={() => openViewer(item, 'comments')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-900 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  <MessageSquare className="w-3.5 h-3.5" />
                                  Comment
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openViewer(item, 'chat')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  <Send className="w-3 h-3" />
                                  Chat
                                </button>
                                <button
                                  type="button"
                                  disabled={sharingDocId === item.id}
                                  onClick={() => handleShareDoc(item)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-emerald-50 hover:bg-emerald-100 text-[#008069] border border-emerald-200 rounded-md whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                                  title="Share picture to WhatsApp or other apps"
                                >
                                  <Share2 className="w-3 h-3" />
                                  Share
                                </button>
                              </div>
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => handleDelete(item)}
                                  className="p-1 text-slate-400 hover:text-rose-700 rounded hover:bg-rose-50 cursor-pointer"
                                  title="Delete photo"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-5">Title &amp; Notes</th>
                  <th className="py-3 px-4">Ref Code</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Uploaded By</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredDocs.map((item) => {
                  const isImg = item.mimeType?.startsWith('image/');
                  const canDelete =
                    effectiveRole === 'admin' ||
                    (effectiveRole === 'site_engineer' && item.uploadedBy === currentUser.uid);

                  return (
                    <tr key={item.id} className="hover:bg-slate-50">
                      <td className="py-3.5 px-5">
                        <div className="flex items-start gap-2.5">
                          {isImg ? (
                            <ImageIcon className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                          ) : (
                            <FileText className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900">{item.title}</p>
                            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5">
                              {item.fileName && <span className="font-mono">{item.fileName}</span>}
                              {item.fileSizeBytes ? (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums">
                                    {formatFileSize(item.fileSizeBytes)}
                                  </span>
                                </>
                              ) : null}
                              {item.notes && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{item.notes}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono text-slate-600">
                        {item.referenceCode || '—'}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono tabular-nums text-slate-600">
                        {item.entryDate || '—'}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600">
                        {item.uploadedByName}
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openViewer(item, 'comments')}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            View &amp; Comment
                          </button>
                          <button
                            type="button"
                            onClick={() => openViewer(item, 'chat')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            title="Send to Project Chat"
                          >
                            <Send className="w-3 h-3" />
                            Chat
                          </button>
                          <button
                            type="button"
                            disabled={sharingDocId === item.id}
                            onClick={() => handleShareDoc(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-emerald-50 hover:bg-emerald-100 text-[#008069] border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                            title="Share to WhatsApp or other apps"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                            Share
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDelete(item)}
                              className="p-1.5 text-slate-400 hover:text-rose-700 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
                              title="Delete entry"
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

      {viewerDoc && (
        <FileViewerModal
          projectId={projectId}
          blobId={viewerDoc.blobId}
          title={viewerDoc.title}
          fileName={viewerDoc.fileName}
          externalUrl={viewerDoc.externalUrl}
          letterBody={viewerDoc.letterBody}
          counterLabel={
            viewerIndex >= 0
              ? `${viewerDoc.entryDate || 'Undated'} · ${viewerIndex + 1} / ${orderedDocs.length}`
              : undefined
          }
          commentContext={{
            targetType: 'document',
            targetId: viewerDoc.id,
            currentUser,
            effectiveRole,
          }}
          initialSidebarTab={viewerSidebarTab}
          onOpenChat={onOpenChat}
          onPrev={
            viewerIndex > 0 ? () => setViewerDoc(orderedDocs[viewerIndex - 1]) : undefined
          }
          onNext={
            viewerIndex >= 0 && viewerIndex < orderedDocs.length - 1
              ? () => setViewerDoc(orderedDocs[viewerIndex + 1])
              : undefined
          }
          onClose={() => setViewerDoc(null)}
        />
      )}

      {shareFallback && (
        <ShareSheetModal payload={shareFallback} onClose={() => setShareFallback(null)} />
      )}
    </div>
  );
};
