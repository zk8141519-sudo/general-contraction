import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Contact,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  MapPin,
  MessageSquare,
  Paperclip,
  Phone,
  Reply,
  Send,
  Share2,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  deleteProjectChatMessage,
  fetchFileBlob,
  listProjectMembers,
  sendProjectChatMessage,
  subscribeProjectChat,
} from '../services/firestoreService';
import { ChatMessage, EffectiveRole, ProjectMember, ROLE_LABELS } from '../types';
import { formatFileSize, PreparedFilePayload, prepareFileForUpload } from '../utils/fileHelpers';
import { getCachedChatMessages } from '../utils/localCache';
import { SharePayload, tryNativeShare } from '../utils/shareHelpers';
import { FileViewerModal } from './FileViewerModal';
import { ShareSheetModal } from './ShareSheetModal';

interface ProjectChatViewProps {
  projectId: string;
  projectName: string;
  effectiveRole: EffectiveRole;
  currentUser: { uid: string; displayName: string };
}

function isImageAttachment(mimeType?: string, fileName?: string): boolean {
  if (mimeType?.startsWith('image/')) return true;
  if (fileName && /\.(jpg|jpeg|png|webp|gif|bmp)$/i.test(fileName.trim())) return true;
  return false;
}

const ChatAttachmentCard: React.FC<{
  projectId: string;
  msg: ChatMessage;
  isOwn: boolean;
  onOpenViewer: () => void;
  onReply: () => void;
}> = ({ projectId, msg, isOwn, onOpenViewer, onReply }) => {
  const [src, setSrc] = useState<string | null>(null);
  const [resolvedMime, setResolvedMime] = useState<string | undefined>(msg.imageMimeType);

  const isImg = isImageAttachment(resolvedMime, msg.imageFileName);

  useEffect(() => {
    let active = true;
    if (!msg.imageBlobId) return;
    fetchFileBlob(projectId, msg.imageBlobId)
      .then((b) => {
        if (!active || !b) return;
        setResolvedMime(b.mimeType);
        if (b.mimeType.startsWith('image/')) {
          setSrc(b.dataUrl);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [projectId, msg.imageBlobId]);

  if (isImg) {
    return (
      <div className="mt-2 space-y-1.5">
        <button
          type="button"
          onClick={onOpenViewer}
          className="block rounded-lg overflow-hidden border border-slate-200 max-w-xs cursor-pointer text-left"
          title="Click to view full size & comment on this picture"
        >
          {src ? (
            <img
              src={src}
              alt={msg.imageFileName || 'Chat photo'}
              className="max-h-56 w-auto object-cover"
            />
          ) : (
            <div className="w-56 h-36 bg-slate-100 flex items-center justify-center text-slate-400 text-xs gap-1.5">
              <ImageIcon className="w-4 h-4" />
              Loading photo...
            </div>
          )}
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenViewer}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer transition-colors ${
              isOwn
                ? 'bg-[#c5efc0] hover:bg-[#b5e6af] text-[#005c4b] border-[#9fd897]'
                : 'bg-emerald-50 hover:bg-emerald-100 text-[#008069] border-emerald-200'
            }`}
          >
            <MessageSquare className="w-4 h-4 text-[#008069]" />
            Comment on Pic
          </button>
          <button
            type="button"
            onClick={onReply}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer transition-colors ${
              isOwn
                ? 'bg-[#c5efc0] hover:bg-[#b5e6af] text-[#005c4b] border-[#9fd897]'
                : 'bg-sky-50 hover:bg-sky-100 text-sky-700 border-sky-200'
            }`}
          >
            <Reply className="w-4 h-4 text-sky-600" />
            Reply
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`mt-2 rounded-xl border p-2.5 flex items-center justify-between gap-3 ${
        isOwn
          ? 'bg-[#cbeec7] border-[#a8dba1] text-slate-900'
          : 'bg-indigo-50/50 border-indigo-200/80 text-slate-800'
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
          <FileText className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-semibold truncate">{msg.imageFileName || 'Attached File'}</p>
          <p className="text-[11px] truncate text-slate-600">
            {resolvedMime || 'Document Attachment'}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onOpenViewer}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg shrink-0 cursor-pointer bg-white border border-slate-200 hover:bg-slate-50 text-[#008069] shadow-xs"
      >
        <MessageSquare className="w-4 h-4 text-[#008069]" />
        Open &amp; Comment
      </button>
    </div>
  );
};

const ReplyPicThumbnail: React.FC<{
  projectId: string;
  blobId: string;
  alt?: string;
}> = ({ projectId, blobId, alt }) => {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchFileBlob(projectId, blobId)
      .then((b) => {
        if (active && b?.mimeType.startsWith('image/')) {
          setSrc(b.dataUrl);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [projectId, blobId]);

  if (!src) {
    return (
      <span className="w-11 h-11 rounded bg-slate-200/70 flex items-center justify-center shrink-0 text-slate-500">
        <ImageIcon className="w-4 h-4" />
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={alt || 'Commented picture'}
      className="w-11 h-11 rounded object-cover shrink-0 border border-slate-300/60"
    />
  );
};

export const ProjectChatView: React.FC<ProjectChatViewProps> = ({
  projectId,
  projectName,
  effectiveRole,
  currentUser,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>(
    () => getCachedChatMessages(projectId) || []
  );
  const [loading, setLoading] = useState(
    () => !(getCachedChatMessages(projectId)?.length)
  );
  const [text, setText] = useState('');
  const [attachedFiles, setAttachedFiles] = useState<PreparedFilePayload[]>([]);
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [viewerMsg, setViewerMsg] = useState<ChatMessage | null>(null);
  const [shareFallback, setShareFallback] = useState<SharePayload | null>(null);
  const msgRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // WhatsApp-style attachment menu (Gallery, Camera, Location, Contact, Documents)
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraFileInputRef = useRef<HTMLInputElement | null>(null);
  const documentsInputRef = useRef<HTMLInputElement | null>(null);
  const messageInputRef = useRef<HTMLInputElement | null>(null);

  // Camera modal (live webcam + main storage fallback)
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Location modal
  const [showLocationModal, setShowLocationModal] = useState(false);
  const [locLoading, setLocLoading] = useState(false);
  const [locLat, setLocLat] = useState('');
  const [locLng, setLocLng] = useState('');
  const [locLabel, setLocLabel] = useState('');
  const [locError, setLocError] = useState<string | null>(null);

  // Contact modal
  const [showContactModal, setShowContactModal] = useState(false);
  const [projectMembers, setProjectMembers] = useState<ProjectMember[]>([]);
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactError, setContactError] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const cached = getCachedChatMessages(projectId);
    if (cached && cached.length > 0) {
      setMessages(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    const unsubscribe = subscribeProjectChat(projectId, (list) => {
      setMessages(list);
      setLoading(false);
    });
    return unsubscribe;
  }, [projectId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const stopCameraStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      stopCameraStream();
    };
  }, []);

  const handlePickDeviceFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files || []);
    setShowAttachMenu(false);
    setFileError(null);
    if (fileList.length === 0) return;

    const prepared: PreparedFilePayload[] = [];
    const errors: string[] = [];
    for (const file of fileList) {
      try {
        prepared.push(await prepareFileForUpload(file));
      } catch (err) {
        errors.push(
          `${file.name}: ${err instanceof Error ? err.message : 'Unable to attach file.'}`
        );
      }
    }
    if (prepared.length > 0) {
      setAttachedFiles((prev) => [...prev, ...prepared]);
      messageInputRef.current?.focus();
    }
    if (errors.length > 0) {
      setFileError(errors.join(' | '));
    }
    e.target.value = '';
  };

  // Camera handling
  const openCamera = async () => {
    setShowAttachMenu(false);
    setCameraError(null);
    setShowCameraModal(true);

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Live camera not available here. You can capture or select from main storage below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch {
      setCameraError('Camera permission unavailable. Use the button below to take or choose a photo from device storage.');
    }
  };

  const closeCameraModal = () => {
    stopCameraStream();
    setShowCameraModal(false);
  };

  const handleCaptureCameraFrame = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    const fileName = `camera_${Date.now()}.jpg`;
    setAttachedFiles((prev) => [
      ...prev,
      {
        fileName,
        mimeType: 'image/jpeg',
        dataUrl,
        sizeBytes: Math.round((dataUrl.length * 3) / 4),
      },
    ]);
    closeCameraModal();
    messageInputRef.current?.focus();
  };

  // Location handling
  const openLocationModal = () => {
    setShowAttachMenu(false);
    setShowLocationModal(true);
    setLocError(null);
    setLocLat('');
    setLocLng('');
    setLocLabel('');

    if (!navigator.geolocation) {
      setLocError('GPS not supported in this browser. Enter site location name or coordinates manually.');
      return;
    }
    setLocLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocLat(pos.coords.latitude.toFixed(6));
        setLocLng(pos.coords.longitude.toFixed(6));
        setLocLoading(false);
      },
      () => {
        setLocLoading(false);
        setLocError('Could not read GPS automatically. Please enter your site location or coordinates below.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSendLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    const latNum = locLat.trim() ? Number(locLat.trim()) : undefined;
    const lngNum = locLng.trim() ? Number(locLng.trim()) : undefined;
    const label = locLabel.trim() || (latNum !== undefined && lngNum !== undefined ? 'Current Site Location' : '');
    if (!label && (latNum === undefined || lngNum === undefined)) {
      setLocError('Please enter a location name or GPS coordinates.');
      return;
    }
    if (latNum !== undefined && (Number.isNaN(latNum) || latNum < -90 || latNum > 90)) {
      setLocError('Latitude must be between -90 and 90.');
      return;
    }
    if (lngNum !== undefined && (Number.isNaN(lngNum) || lngNum < -180 || lngNum > 180)) {
      setLocError('Longitude must be between -180 and 180.');
      return;
    }

    setSending(true);
    try {
      await sendProjectChatMessage(
        projectId,
        {
          text: '',
          location: {
            lat: latNum,
            lng: lngNum,
            label,
          },
          replyTo: replyingTo
            ? {
                messageId: replyingTo.id,
                senderName: replyingTo.senderName,
                text: replyingTo.text,
                fileName: replyingTo.imageFileName,
                blobId: replyingTo.imageBlobId,
              }
            : null,
        },
        {
          uid: currentUser.uid,
          displayName: currentUser.displayName,
          role: effectiveRole,
        }
      );
      setShowLocationModal(false);
      setReplyingTo(null);
    } finally {
      setSending(false);
    }
  };

  // Contact handling
  const openContactModal = async () => {
    setShowAttachMenu(false);
    setShowContactModal(true);
    setContactError(null);
    setContactName('');
    setContactPhone('');
    try {
      const members = await listProjectMembers(projectId);
      setProjectMembers(members);
    } catch {
      setProjectMembers([]);
    }
  };

  const handlePickDeviceContact = async () => {
    setContactError(null);
    const navWithContacts = navigator as Navigator & {
      contacts?: {
        select?: (props: string[], opts?: { multiple?: boolean }) => Promise<Array<{ name?: string[]; tel?: string[] }>>;
      };
    };
    if (!navWithContacts.contacts?.select) {
      setContactError('Device contact picker is only supported on mobile browsers. Pick a team member or enter contact details below.');
      return;
    }
    try {
      const picked = await navWithContacts.contacts.select(['name', 'tel'], { multiple: false });
      if (picked && picked[0]) {
        setContactName(picked[0].name?.[0] || '');
        setContactPhone(picked[0].tel?.[0] || '');
      }
    } catch {
      setContactError('Unable to access device contacts. Enter name and phone number manually below.');
    }
  };

  const handleSendContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactName.trim() || !contactPhone.trim()) {
      setContactError('Please enter both contact name and phone number.');
      return;
    }
    setSending(true);
    try {
      await sendProjectChatMessage(
        projectId,
        {
          text: '',
          contact: {
            name: contactName.trim(),
            phone: contactPhone.trim(),
          },
          replyTo: replyingTo
            ? {
                messageId: replyingTo.id,
                senderName: replyingTo.senderName,
                text: replyingTo.text,
                fileName: replyingTo.imageFileName,
                blobId: replyingTo.imageBlobId,
              }
            : null,
        },
        {
          uid: currentUser.uid,
          displayName: currentUser.displayName,
          role: effectiveRole,
        }
      );
      setShowContactModal(false);
      setReplyingTo(null);
    } finally {
      setSending(false);
    }
  };

  const startReply = (msg: ChatMessage) => {
    setReplyingTo(msg);
    setSelectedMessageId(msg.id);
    messageInputRef.current?.focus();
  };

  const handleTapQuotedPic = (msg: ChatMessage) => {
    if (!msg.replyToMessageId) return;
    const targetMsg = messages.find((m) => m.id === msg.replyToMessageId);
    const targetEl = msgRefs.current[msg.replyToMessageId];
    if (targetMsg && targetEl) {
      setSelectedMessageId(targetMsg.id);
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (msg.replyToBlobId) {
      setViewerMsg({
        id: msg.replyToMessageId,
        projectId,
        text: msg.replyToText || '',
        imageBlobId: msg.replyToBlobId,
        imageFileName: msg.replyToFileName,
        senderUid: '',
        senderName: msg.replyToSenderName || 'Member',
        senderRole: 'site_engineer',
      });
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() && attachedFiles.length === 0) return;

    const draftText = text;
    const draftFiles = [...attachedFiles];
    const draftReply = replyingTo;

    // WhatsApp-like instant clear & optimistic echo for text messages
    setText('');
    setAttachedFiles([]);
    setReplyingTo(null);
    setFileError(null);

    if (draftFiles.length === 0) {
      const optimisticMsg: ChatMessage = {
        id: `local_${Date.now()}`,
        projectId,
        text: draftText.trim(),
        senderUid: currentUser.uid,
        senderName: currentUser.displayName,
        senderRole: effectiveRole,
        replyToMessageId: draftReply?.id,
        replyToSenderName: draftReply?.senderName,
        replyToText:
          draftReply?.text || draftReply?.locationLabel || draftReply?.contactName,
        replyToFileName: draftReply?.imageFileName,
        replyToBlobId: draftReply?.imageBlobId,
      };
      setMessages((prev) => [...prev, optimisticMsg]);
    } else {
      setSending(true);
    }

    try {
      const replyPayload = draftReply
        ? {
            messageId: draftReply.id,
            senderName: draftReply.senderName,
            text: draftReply.text || draftReply.locationLabel || draftReply.contactName,
            fileName: draftReply.imageFileName,
            blobId: draftReply.imageBlobId,
          }
        : null;

      if (draftFiles.length === 0) {
        await sendProjectChatMessage(
          projectId,
          { text: draftText, replyTo: replyPayload },
          {
            uid: currentUser.uid,
            displayName: currentUser.displayName,
            role: effectiveRole,
          }
        );
      } else {
        for (let i = 0; i < draftFiles.length; i += 1) {
          await sendProjectChatMessage(
            projectId,
            {
              text: i === 0 ? draftText : '',
              imageFile: draftFiles[i],
              replyTo: i === 0 ? replyPayload : null,
            },
            {
              uid: currentUser.uid,
              displayName: currentUser.displayName,
              role: effectiveRole,
            }
          );
        }
      }
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSending(false);
    }
  };

  const handleShareMessage = async (msg: ChatMessage) => {
    const blob = msg.imageBlobId ? await fetchFileBlob(projectId, msg.imageBlobId) : null;
    const locUrl =
      typeof msg.locationLat === 'number' && typeof msg.locationLng === 'number'
        ? `https://maps.google.com/?q=${msg.locationLat},${msg.locationLng}`
        : undefined;
    const details = [
      msg.text || '',
      msg.locationLabel ? `Location: ${msg.locationLabel}` : '',
      locUrl ? `Map: ${locUrl}` : '',
      msg.contactName ? `Contact: ${msg.contactName} (${msg.contactPhone || ''})` : '',
      msg.imageFileName ? `File: ${msg.imageFileName}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const payload: SharePayload = {
      title: `${projectName} — ${msg.senderName}`,
      text: details || `Message from ${msg.senderName}`,
      url: locUrl,
      blob,
    };
    const res = await tryNativeShare(payload);
    if (res === 'fallback') {
      setShareFallback(payload);
    }
  };

  const handleDelete = async (msg: ChatMessage) => {
    await deleteProjectChatMessage(projectId, msg.id, msg.imageBlobId);
  };

  const formatTime = (msg: ChatMessage) => {
    if (!msg.createdAt?.toDate) return 'Sending...';
    return msg.createdAt.toDate().toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div className="flex flex-col h-[calc(100dvh-13rem)] min-h-[480px] max-h-[720px] bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-sm">
      <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 bg-white flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#00a884] to-[#008069] text-white flex items-center justify-center shrink-0 shadow-xs">
            <MessageSquare className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-900">Project Team Chat</h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              Chat, reply, comment on uploaded pictures, or attach Gallery, Camera, Location,
              Contact, and Documents from your device storage for {projectName}.
            </p>
          </div>
        </div>
        <span className="text-xs font-mono font-semibold tabular-nums text-[#008069] shrink-0">
          {messages.length} {messages.length === 1 ? 'message' : 'messages'}
        </span>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 sm:p-6 space-y-4 whatsapp-bg">
        {loading ? (
          <div className="text-center py-12 text-sm text-slate-600">Loading project chat...</div>
        ) : messages.length === 0 ? (
          <div className="bg-white/90 border border-slate-200/80 rounded-2xl max-w-md mx-auto text-center py-12 px-6 shadow-xs">
            <div className="w-14 h-14 rounded-2xl bg-emerald-100 text-[#008069] flex items-center justify-center mx-auto mb-3 shadow-xs">
              <MessageSquare className="w-7 h-7" />
            </div>
            <p className="text-sm font-bold text-slate-900">No messages in this project yet</p>
            <p className="text-xs text-slate-600 mt-1">
              Click the Attach button below to share Gallery photos, Camera shots, Location,
              Contacts, or Documents from your main storage.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isOwn = msg.senderUid === currentUser.uid;
            const canDelete = isOwn || effectiveRole === 'admin';
            const roleLabel =
              ROLE_LABELS[msg.senderRole as keyof typeof ROLE_LABELS] || msg.senderRole;
            const hasLocation =
              typeof msg.locationLat === 'number' || Boolean(msg.locationLabel);
            const hasContact = Boolean(msg.contactName || msg.contactPhone);

            const isSelected = selectedMessageId === msg.id;

            return (
              <div
                key={msg.id}
                ref={(el) => {
                  msgRefs.current[msg.id] = el;
                }}
                className={`flex flex-col ${isOwn ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-xl rounded-2xl px-4 py-3 border shadow-xs transition-all ${
                    isSelected ? 'ring-2 ring-amber-500 border-amber-500' : ''
                  } ${
                    isOwn
                      ? 'bg-[#d9fdd3] text-slate-900 border-[#bce6b5]'
                      : 'bg-white text-slate-900 border-slate-200/90'
                  }`}
                >
                  {isSelected && (
                    <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-amber-500/40 text-[11px] font-semibold text-amber-800">
                      <span>Selected Message / Picture</span>
                      <button
                        type="button"
                        onClick={() => setSelectedMessageId(null)}
                        className="hover:underline cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-4 text-[11px] mb-1.5">
                    <span className="font-bold text-[#008069]">
                      {msg.senderName} · {roleLabel}
                    </span>
                    <div className="flex items-center gap-2 shrink-0 text-slate-500">
                      <span className="font-mono">{formatTime(msg)}</span>
                      <button
                        type="button"
                        onClick={() => handleShareMessage(msg)}
                        className="text-[#008069] hover:text-[#005c4b] cursor-pointer"
                        title="Share to WhatsApp or other apps"
                      >
                        <Share2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => startReply(msg)}
                        className="text-sky-600 hover:text-sky-800 cursor-pointer"
                        title="Reply to this message"
                      >
                        <Reply className="w-4 h-4" />
                      </button>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => handleDelete(msg)}
                          className="text-slate-400 hover:text-rose-600 cursor-pointer"
                          title="Delete message"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {msg.replyToMessageId && (
                    <button
                      type="button"
                      onClick={() => handleTapQuotedPic(msg)}
                      className={`w-full mb-2 px-3 py-2 rounded-xl text-xs border border-l-4 border-l-[#008069] flex items-center gap-2.5 text-left transition-colors cursor-pointer ${
                        isOwn
                          ? 'bg-[#c9f3c3] hover:bg-[#bdebb6] border-[#9fd897] text-slate-900'
                          : 'bg-slate-100/90 hover:bg-slate-200/80 border-slate-200 text-slate-800'
                      }`}
                      title="Tap to select and jump to the original picture/message"
                    >
                      {msg.replyToBlobId && (
                        <ReplyPicThumbnail
                          projectId={projectId}
                          blobId={msg.replyToBlobId}
                          alt={msg.replyToFileName || 'Commented pic'}
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-[11px] text-[#008069]">
                          {msg.replyToBlobId ? 'Commented on pic · ' : 'Replying to '}
                          {msg.replyToSenderName || 'Member'}
                        </p>
                        <p className="truncate text-[11px] text-slate-700">
                          {msg.replyToFileName ? `${msg.replyToFileName} · ` : ''}
                          {msg.replyToText || 'Tap to select pic'}
                        </p>
                      </div>
                    </button>
                  )}

                  {msg.text && (
                    <p className="text-sm whitespace-pre-wrap leading-relaxed text-slate-900">
                      {msg.text}
                    </p>
                  )}

                  {hasLocation && (
                    <div
                      className={`mt-2 rounded-xl border p-3 space-y-1.5 ${
                        isOwn
                          ? 'bg-[#cbeec7] border-[#a8dba1] text-slate-900'
                          : 'bg-emerald-50/70 border-emerald-200 text-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 text-xs font-bold">
                        <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shrink-0">
                          <MapPin className="w-4 h-4" />
                        </span>
                        <span>{msg.locationLabel || 'Shared Location'}</span>
                      </div>
                      {typeof msg.locationLat === 'number' &&
                        typeof msg.locationLng === 'number' && (
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <span className="font-mono text-slate-700">
                              {msg.locationLat.toFixed(5)}, {msg.locationLng.toFixed(5)}
                            </span>
                            <a
                              href={`https://maps.google.com/?q=${msg.locationLat},${msg.locationLng}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-semibold text-[#008069] hover:underline"
                            >
                              Open in Maps
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        )}
                    </div>
                  )}

                  {hasContact && (
                    <div
                      className={`mt-2 rounded-xl border p-3 flex items-center justify-between gap-3 ${
                        isOwn
                          ? 'bg-[#cbeec7] border-[#a8dba1] text-slate-900'
                          : 'bg-sky-50/70 border-sky-200 text-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                          <User className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold truncate">{msg.contactName}</p>
                          <p className="text-[11px] font-mono text-slate-600 truncate">
                            {msg.contactPhone}
                          </p>
                        </div>
                      </div>
                      {msg.contactPhone && (
                        <a
                          href={`tel:${msg.contactPhone}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#008069] hover:bg-[#006d59] text-white rounded-lg shrink-0"
                        >
                          <Phone className="w-4 h-4" />
                          Call
                        </a>
                      )}
                    </div>
                  )}

                  {msg.imageBlobId && (
                    <ChatAttachmentCard
                      projectId={projectId}
                      msg={msg}
                      isOwn={isOwn}
                      onOpenViewer={() => setViewerMsg(msg)}
                      onReply={() => startReply(msg)}
                    />
                  )}
                </div>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={handleSend}
        className="p-4 border-t border-slate-200 bg-[#f0f2f5] space-y-2.5 relative"
      >
        {replyingTo && (
          <div className="flex items-center justify-between gap-3 bg-white border border-emerald-200 border-l-4 border-l-[#008069] rounded-xl px-3.5 py-2.5 text-xs text-slate-800 shadow-xs">
            <div className="flex items-center gap-2.5 min-w-0">
              {replyingTo.imageBlobId && (
                <ReplyPicThumbnail
                  projectId={projectId}
                  blobId={replyingTo.imageBlobId}
                  alt={replyingTo.imageFileName}
                />
              )}
              <div className="min-w-0">
                <p className="font-bold text-[#008069]">
                  {replyingTo.imageBlobId ? 'Commenting on pic · ' : 'Replying to '}
                  {replyingTo.senderName}
                </p>
                <p className="truncate text-slate-600">
                  {replyingTo.imageFileName ? `[${replyingTo.imageFileName}] ` : ''}
                  {replyingTo.text ||
                    replyingTo.locationLabel ||
                    replyingTo.contactName ||
                    'Attachment'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setReplyingTo(null)}
              className="text-slate-400 hover:text-rose-700 cursor-pointer shrink-0"
              aria-label="Cancel reply"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {attachedFiles.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {attachedFiles.map((f, idx) => (
              <div
                key={`${f.fileName}-${idx}`}
                className="inline-flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-700 max-w-xs shadow-xs"
              >
                <span className="truncate font-mono">
                  {f.fileName} ({formatFileSize(f.sizeBytes)})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setAttachedFiles((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="text-slate-400 hover:text-rose-700 cursor-pointer shrink-0"
                  aria-label="Remove attached file"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        {fileError && (
          <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
            {fileError}
          </p>
        )}

        {showAttachMenu && (
          <div className="absolute bottom-20 left-4 z-20 w-80 bg-white border border-slate-200 rounded-2xl shadow-xl p-4">
            <p className="text-xs font-bold text-slate-600 px-1 mb-3">
              Attach from Device Storage
            </p>
            <div className="grid grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                className="flex flex-col items-center gap-2 p-2.5 rounded-xl hover:bg-purple-50/70 border border-slate-100 cursor-pointer transition-colors"
              >
                <span className="w-12 h-12 rounded-2xl bg-gradient-to-br from-purple-500 to-fuchsia-600 text-white flex items-center justify-center shadow-sm">
                  <ImageIcon className="w-6 h-6" />
                </span>
                <span className="text-xs font-semibold text-slate-800">Gallery</span>
              </button>

              <button
                type="button"
                onClick={openCamera}
                className="flex flex-col items-center gap-2 p-2.5 rounded-xl hover:bg-rose-50/70 border border-slate-100 cursor-pointer transition-colors"
              >
                <span className="w-12 h-12 rounded-2xl bg-gradient-to-br from-rose-500 to-pink-600 text-white flex items-center justify-center shadow-sm">
                  <Camera className="w-6 h-6" />
                </span>
                <span className="text-xs font-semibold text-slate-800">Camera</span>
              </button>

              <button
                type="button"
                onClick={() => documentsInputRef.current?.click()}
                className="flex flex-col items-center gap-2 p-2.5 rounded-xl hover:bg-indigo-50/70 border border-slate-100 cursor-pointer transition-colors"
              >
                <span className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-500 to-blue-600 text-white flex items-center justify-center shadow-sm">
                  <FileText className="w-6 h-6" />
                </span>
                <span className="text-xs font-semibold text-slate-800">Documents</span>
              </button>

              <button
                type="button"
                onClick={openLocationModal}
                className="flex flex-col items-center gap-2 p-2.5 rounded-xl hover:bg-emerald-50/70 border border-slate-100 cursor-pointer transition-colors"
              >
                <span className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-sm">
                  <MapPin className="w-6 h-6" />
                </span>
                <span className="text-xs font-semibold text-slate-800">Location</span>
              </button>

              <button
                type="button"
                onClick={openContactModal}
                className="flex flex-col items-center gap-2 p-2.5 rounded-xl hover:bg-sky-50/70 border border-slate-100 cursor-pointer transition-colors"
              >
                <span className="w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-500 to-cyan-600 text-white flex items-center justify-center shadow-sm">
                  <Contact className="w-6 h-6" />
                </span>
                <span className="text-xs font-semibold text-slate-800">Contact</span>
              </button>
            </div>
          </div>
        )}

        {/* Native device storage pickers */}
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          multiple
          onChange={handlePickDeviceFiles}
          className="hidden"
        />
        <input
          ref={cameraFileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handlePickDeviceFiles}
          className="hidden"
        />
        <input
          ref={documentsInputRef}
          type="file"
          multiple
          onChange={handlePickDeviceFiles}
          className="hidden"
        />

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowAttachMenu((v) => !v)}
            className={`inline-flex items-center gap-2 px-3.5 py-2.5 border rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors shadow-xs ${
              showAttachMenu
                ? 'bg-[#008069] text-white border-[#008069]'
                : 'bg-white hover:bg-emerald-50 text-slate-800 border-slate-200'
            }`}
            title="Attach Gallery, Camera, Documents, Location, or Contact"
          >
            <Paperclip className={`w-5 h-5 ${showAttachMenu ? 'text-white' : 'text-[#008069]'}`} />
            <span>Attach</span>
          </button>

          <input
            ref={messageInputRef}
            type="text"
            maxLength={2000}
            placeholder={
              replyingTo
                ? `Reply to ${replyingTo.senderName}...`
                : attachedFiles.length > 0
                  ? 'Add a message or caption for your attachment...'
                  : 'Type a message, or click Attach (Gallery, Camera, Location, Contact, Documents)...'
            }
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="flex-1 min-w-0 px-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#008069]"
          />

          <button
            type="submit"
            disabled={sending || (!text.trim() && attachedFiles.length === 0)}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#008069] text-white text-xs font-semibold rounded-xl hover:bg-[#006d59] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
          >
            <Send className="w-5 h-5" />
            {sending ? 'Sending...' : 'Send'}
          </button>
        </div>
      </form>

      {/* Camera Modal */}
      {showCameraModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Camera Capture</h3>
              <button
                type="button"
                onClick={closeCameraModal}
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              {!cameraError ? (
                <div className="bg-slate-950 rounded-lg overflow-hidden aspect-video flex items-center justify-center">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
                  {cameraError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    closeCameraModal();
                    cameraFileInputRef.current?.click();
                  }}
                  className="px-3 py-2 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg cursor-pointer"
                >
                  Open Device Camera / Main Storage
                </button>
                {!cameraError && (
                  <button
                    type="button"
                    onClick={handleCaptureCameraFrame}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    Capture Photo
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Location Modal */}
      {showLocationModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSendLocation}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Share Location in Chat</h3>
              <button
                type="button"
                onClick={() => setShowLocationModal(false)}
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {locLoading && (
              <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                Fetching current GPS coordinates...
              </p>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Location Name / Site Zone *
              </label>
              <input
                type="text"
                maxLength={200}
                placeholder="e.g., Site Main Gate, Block B Foundation"
                value={locLabel}
                onChange={(e) => setLocLabel(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Latitude</label>
                <input
                  type="text"
                  placeholder="24.8607"
                  value={locLat}
                  onChange={(e) => setLocLat(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Longitude</label>
                <input
                  type="text"
                  placeholder="67.0011"
                  value={locLng}
                  onChange={(e) => setLocLng(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            {locError && (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                {locError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowLocationModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={sending}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-lg hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5" />
                Send Location
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Contact Modal */}
      {showContactModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSendContact}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Share Contact in Chat</h3>
              <button
                type="button"
                onClick={() => setShowContactModal(false)}
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={handlePickDeviceContact}
              className="w-full px-3 py-2 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg cursor-pointer"
            >
              Pick from Device Phone Contacts
            </button>

            {projectMembers.length > 0 && (
              <div>
                <p className="text-[11px] font-medium text-slate-500 mb-1.5">
                  Or Quick-Fill Project Member:
                </p>
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                  {projectMembers.map((m) => (
                    <button
                      key={m.uid}
                      type="button"
                      onClick={() => setContactName(m.displayName)}
                      className="px-2.5 py-1 text-[11px] bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded text-slate-800 cursor-pointer"
                    >
                      {m.displayName}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Contact Name *
              </label>
              <input
                type="text"
                required
                maxLength={120}
                placeholder="e.g., Supplier / Steel Contractor"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Phone Number *
              </label>
              <input
                type="tel"
                required
                maxLength={40}
                placeholder="+92 300 1234567"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>

            {contactError && (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                {contactError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowContactModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={sending}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-sky-700 text-white text-xs font-semibold rounded-lg hover:bg-sky-800 disabled:opacity-50 cursor-pointer"
              >
                <Contact className="w-3.5 h-3.5" />
                Send Contact
              </button>
            </div>
          </form>
        </div>
      )}

      {viewerMsg && viewerMsg.imageBlobId && (
        <FileViewerModal
          projectId={projectId}
          blobId={viewerMsg.imageBlobId}
          title={`${viewerMsg.imageFileName || 'Chat Attachment'} — ${viewerMsg.senderName}`}
          fileName={viewerMsg.imageFileName}
          commentContext={{
            targetType: 'chat',
            targetId: viewerMsg.id,
            replyTargetSenderName: viewerMsg.senderName,
            currentUser,
            effectiveRole,
          }}
          onClose={() => setViewerMsg(null)}
        />
      )}

      {shareFallback && (
        <ShareSheetModal payload={shareFallback} onClose={() => setShareFallback(null)} />
      )}
    </div>
  );
};
