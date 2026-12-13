import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  MessageSquare,
  Send,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import {
  addItemComment,
  deleteItemComment,
  fetchFileBlob,
  sendProjectChatMessage,
  subscribeItemComments,
} from '../services/firestoreService';
import { CommentTargetType, EffectiveRole, FileBlob, ItemComment, ROLE_LABELS } from '../types';
import { SharePayload, tryNativeShare } from '../utils/shareHelpers';
import { ShareSheetModal } from './ShareSheetModal';

export interface FileViewerCommentContext {
  targetType: CommentTargetType;
  targetId: string;
  replyTargetSenderName?: string;
  currentUser: { uid: string; displayName: string };
  effectiveRole: EffectiveRole;
}

const CommentPicThumb: React.FC<{
  projectId: string;
  blobId: string;
  label?: string;
  onSelect: () => void;
}> = ({ projectId, blobId, label, onSelect }) => {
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

  return (
    <button
      type="button"
      onClick={onSelect}
      className="mt-1.5 w-full flex items-center gap-2 p-1.5 rounded-md bg-slate-50 hover:bg-amber-50 border border-slate-200 hover:border-amber-300 text-left transition-colors cursor-pointer"
      title="Tap to select & highlight this pic"
    >
      {src ? (
        <img
          src={src}
          alt={label || 'Commented pic'}
          className="w-10 h-10 rounded object-cover shrink-0 border border-slate-200"
        />
      ) : (
        <span className="w-10 h-10 rounded bg-slate-100 flex items-center justify-center shrink-0 text-slate-400">
          <ImageIcon className="w-4 h-4" />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-medium text-slate-800 truncate">
          {label || 'Commented Picture'}
        </p>
        <p className="text-[10px] text-amber-700 font-medium">Tap to select pic</p>
      </div>
    </button>
  );
};

interface FileViewerModalProps {
  projectId: string;
  blobId?: string;
  title: string;
  fileName?: string;
  externalUrl?: string;
  letterBody?: string;
  counterLabel?: string;
  commentContext?: FileViewerCommentContext;
  initialSidebarTab?: 'comments' | 'chat';
  onOpenChat?: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  onClose: () => void;
}

export const FileViewerModal: React.FC<FileViewerModalProps> = ({
  projectId,
  blobId,
  title,
  fileName,
  externalUrl,
  letterBody,
  counterLabel,
  commentContext,
  initialSidebarTab = 'comments',
  onOpenChat,
  onPrev,
  onNext,
  onClose,
}) => {
  const [blob, setBlob] = useState<FileBlob | null>(null);
  const [loading, setLoading] = useState(Boolean(blobId));
  const [error, setError] = useState<string | null>(null);

  // Sidebar tab: comment directly on this picture OR send it into Project Chat
  const [sidebarTab, setSidebarTab] = useState<'comments' | 'chat'>(initialSidebarTab);

  // Live comments on this picture/item
  const [comments, setComments] = useState<ItemComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(Boolean(commentContext));
  const [commentText, setCommentText] = useState('');
  const [alsoPostToChat, setAlsoPostToChat] = useState(
    commentContext?.targetType === 'chat'
  );
  const [postingComment, setPostingComment] = useState(false);

  // Highlight/select the picture when a comment's pic thumbnail is tapped
  const [picSelected, setPicSelected] = useState(false);
  const previewPaneRef = useRef<HTMLDivElement | null>(null);

  // Send selected picture to Project Chat
  const [chatText, setChatText] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [sentToChat, setSentToChat] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [shareFallback, setShareFallback] = useState<SharePayload | null>(null);

  useEffect(() => {
    setSidebarTab(initialSidebarTab);
    setSentToChat(false);
    setChatError(null);
    setChatText('');
    setPicSelected(false);
    setAlsoPostToChat(commentContext?.targetType === 'chat');
  }, [initialSidebarTab, commentContext?.targetId, commentContext?.targetType, blobId]);

  useEffect(() => {
    let active = true;
    if (!blobId) {
      setBlob(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    fetchFileBlob(projectId, blobId)
      .then((res) => {
        if (!active) return;
        if (!res) {
          setError('File attachment could not be found.');
        } else {
          setBlob(res);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load attachment.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [projectId, blobId]);

  useEffect(() => {
    if (!commentContext?.targetId) {
      setComments([]);
      setLoadingComments(false);
      return;
    }

    setLoadingComments(true);
    const unsubscribe = subscribeItemComments(projectId, commentContext.targetId, (list) => {
      setComments(list);
      setLoadingComments(false);
    });
    return unsubscribe;
  }, [projectId, commentContext?.targetId]);

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentContext || !commentText.trim()) return;
    setPostingComment(true);
    try {
      await addItemComment(
        projectId,
        {
          targetType: commentContext.targetType,
          targetId: commentContext.targetId,
          targetTitle: title,
          blobId,
          text: commentText,
        },
        {
          uid: commentContext.currentUser.uid,
          displayName: commentContext.currentUser.displayName,
          role: commentContext.effectiveRole,
        }
      );
      if (commentContext.targetType === 'chat' && alsoPostToChat) {
        await sendProjectChatMessage(
          projectId,
          {
            text: commentText,
            replyTo: {
              messageId: commentContext.targetId,
              senderName: commentContext.replyTargetSenderName || title,
              text: title,
              fileName: blob?.fileName || fileName,
              blobId,
            },
          },
          {
            uid: commentContext.currentUser.uid,
            displayName: commentContext.currentUser.displayName,
            role: commentContext.effectiveRole,
          }
        );
      }
      setCommentText('');
    } finally {
      setPostingComment(false);
    }
  };

  const handleSelectCommentedPic = () => {
    setPicSelected(true);
    previewPaneRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteComment = async (commentId: string) => {
    await deleteItemComment(projectId, commentId);
  };

  const handleSendToProjectChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentContext) return;
    const trimmed = chatText.trim();
    if (!trimmed && !blob) return;

    setSendingChat(true);
    setChatError(null);
    try {
      const messageBody = trimmed
        ? `[${title}] ${trimmed}`
        : externalUrl
          ? `[${title}] ${externalUrl}`
          : `[Shared File: ${title}]`;

      await sendProjectChatMessage(
        projectId,
        {
          text: messageBody,
          existingBlob: blob
            ? {
                dataUrl: blob.dataUrl,
                fileName: blob.fileName,
                mimeType: blob.mimeType,
              }
            : null,
        },
        {
          uid: commentContext.currentUser.uid,
          displayName: commentContext.currentUser.displayName,
          role: commentContext.effectiveRole,
        }
      );
      setChatText('');
      setSentToChat(true);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to send to Project Chat.');
    } finally {
      setSendingChat(false);
    }
  };

  const handleShareExternal = async () => {
    const summaryParts = [
      fileName || blob?.fileName ? `File: ${blob?.fileName || fileName}` : '',
      letterBody ? letterBody.slice(0, 500) : '',
      externalUrl || '',
    ].filter(Boolean);
    const payload: SharePayload = {
      title,
      text: summaryParts.join('\n') || title,
      url: externalUrl || (typeof window !== 'undefined' ? window.location.href : undefined),
      blob: blob || null,
    };
    const result = await tryNativeShare(payload);
    if (result === 'fallback') {
      setShareFallback(payload);
    }
  };

  const isImage = blob?.mimeType.startsWith('image/');
  const isPdf = blob?.mimeType === 'application/pdf';
  const showChatOption = Boolean(commentContext && commentContext.targetType !== 'chat');

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`bg-white border border-slate-200 rounded-xl w-full max-h-[92vh] flex flex-col overflow-hidden ${
          commentContext ? 'max-w-6xl' : 'max-w-4xl'
        }`}
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 truncate">{title}</h2>
            {(fileName || blob?.fileName || counterLabel) && (
              <p className="text-xs text-slate-500 font-mono truncate mt-0.5">
                {[counterLabel, blob?.fileName || fileName].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {(onPrev || onNext) && (
              <div className="inline-flex items-center gap-1 mr-1">
                <button
                  type="button"
                  onClick={onPrev}
                  disabled={!onPrev}
                  className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  Prev
                </button>
                <button
                  type="button"
                  onClick={onNext}
                  disabled={!onNext}
                  className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={handleShareExternal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#008069] text-white text-xs font-semibold rounded-lg hover:bg-[#006d59] transition-colors cursor-pointer"
              title="Share to WhatsApp or other apps"
            >
              <Share2 className="w-3.5 h-3.5" />
              Share
            </button>
            {blob && (
              <a
                href={blob.dataUrl}
                download={blob.fileName}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 text-white text-xs font-medium rounded-lg hover:bg-slate-800 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Download</span>
              </a>
            )}
            {externalUrl && (
              <a
                href={externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50 transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open Link
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
              aria-label="Close viewer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          <div
            ref={previewPaneRef}
            className="flex-1 overflow-y-auto p-6 bg-slate-50 space-y-6"
          >
            {letterBody && (
              <div className="bg-white border border-slate-200 rounded-lg p-6">
                <p className="text-xs font-medium text-slate-500 mb-3">Handover Letter Content</p>
                <div className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed font-sans">
                  {letterBody}
                </div>
              </div>
            )}

            {loading && (
              <div className="bg-white border border-slate-200 rounded-lg p-12 text-center text-sm text-slate-500">
                Loading file preview...
              </div>
            )}

            {error && (
              <div className="bg-rose-50 border border-rose-200 rounded-lg p-4 text-sm text-rose-700">
                {error}
              </div>
            )}

            {!loading && !error && blob && isImage && (
              <div
                className={`bg-white rounded-lg p-3 flex flex-col items-center justify-center transition-all ${
                  picSelected
                    ? 'border-2 border-amber-500 ring-4 ring-amber-500/20'
                    : 'border border-slate-200'
                }`}
              >
                {picSelected && (
                  <div className="w-full flex items-center justify-between px-2 pb-2 text-xs font-semibold text-amber-700">
                    <span>Selected Picture</span>
                    <button
                      type="button"
                      onClick={() => setPicSelected(false)}
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                )}
                <img
                  src={blob.dataUrl}
                  alt={title}
                  className="max-h-[65vh] w-auto object-contain rounded"
                />
              </div>
            )}

            {!loading && !error && blob && isPdf && (
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden h-[65vh]">
                <iframe src={blob.dataUrl} title={title} className="w-full h-full border-0" />
              </div>
            )}

            {!loading && !error && blob && !isImage && !isPdf && (
              <div className="bg-white border border-slate-200 rounded-lg p-10 text-center">
                <FileText className="w-10 h-10 text-slate-400 mx-auto mb-3" />
                <p className="text-sm font-medium text-slate-900">{blob.fileName}</p>
                <p className="text-xs text-slate-500 mt-1 mb-5">
                  Preview is not available in-browser for this file format ({blob.mimeType}).
                </p>
                <a
                  href={blob.dataUrl}
                  download={blob.fileName}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 transition-colors"
                >
                  <Download className="w-4 h-4" />
                  Download File
                </a>
              </div>
            )}

            {!loading && !blobId && !letterBody && externalUrl && (
              <div className="bg-white border border-slate-200 rounded-lg p-8 text-center">
                <ExternalLink className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                <p className="text-sm font-medium text-slate-900 mb-2">External Linked Resource</p>
                <p className="text-xs font-mono text-slate-500 break-all mb-4">{externalUrl}</p>
                <a
                  href={externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 transition-colors"
                >
                  Open External Link
                </a>
              </div>
            )}
          </div>

          {commentContext && (
            <aside className="w-full lg:w-96 border-t lg:border-t-0 lg:border-l border-slate-200 bg-white flex flex-col max-h-80 lg:max-h-none shrink-0">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSidebarTab('comments')}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    sidebarTab === 'comments'
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Comments ({comments.length})
                </button>

                {showChatOption && (
                  <button
                    type="button"
                    onClick={() => setSidebarTab('chat')}
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      sidebarTab === 'chat'
                        ? 'bg-amber-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    <Send className="w-3.5 h-3.5" />
                    Send to Chat
                  </button>
                )}
              </div>

              {sidebarTab === 'comments' ? (
                <>
                  <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/60">
                    {loadingComments ? (
                      <p className="text-xs text-slate-500 text-center py-6">
                        Loading comments...
                      </p>
                    ) : comments.length === 0 ? (
                      <p className="text-xs text-slate-500 text-center py-6">
                        No comments yet. Add a note or remark on this picture/file below.
                      </p>
                    ) : (
                      comments.map((c) => {
                        const canDelete =
                          c.authorUid === commentContext.currentUser.uid ||
                          commentContext.effectiveRole === 'admin';
                        const roleName =
                          ROLE_LABELS[c.authorRole as keyof typeof ROLE_LABELS] || c.authorRole;
                        const timeStr = c.createdAt?.toDate
                          ? c.createdAt.toDate().toLocaleString([], {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : 'Just now';

                        return (
                          <div
                            key={c.id}
                            className="bg-white border border-slate-200 rounded-lg p-3 space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                              <span className="font-semibold text-slate-800 truncate">
                                {c.authorName} · {roleName}
                              </span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="font-mono">{timeStr}</span>
                                {canDelete && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteComment(c.id)}
                                    className="text-slate-400 hover:text-rose-700 cursor-pointer"
                                    title="Delete comment"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            </div>
                            <p className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                              {c.text}
                            </p>
                            {c.blobId && (
                              <CommentPicThumb
                                projectId={projectId}
                                blobId={c.blobId}
                                label={c.targetTitle || title}
                                onSelect={handleSelectCommentedPic}
                              />
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  <form
                    onSubmit={handleAddComment}
                    className="p-3 border-t border-slate-200 bg-white space-y-2"
                  >
                    {commentContext.targetType === 'chat' && (
                      <label className="flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={alsoPostToChat}
                          onChange={(e) => setAlsoPostToChat(e.target.checked)}
                          className="rounded border-slate-300"
                        />
                        <span>Also show this comment with pic in Project Chat</span>
                      </label>
                    )}
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={1500}
                        placeholder="Write a comment on this picture..."
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                      />
                      <button
                        type="submit"
                        disabled={postingComment || !commentText.trim()}
                        className="p-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                        aria-label="Post comment"
                      >
                        <Send className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </form>
                </>
              ) : (
                <form
                  onSubmit={handleSendToProjectChat}
                  className="flex-1 flex flex-col justify-between p-4 bg-slate-50/60 space-y-4 overflow-y-auto"
                >
                  <div className="space-y-3">
                    <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-1">
                      <p className="text-xs font-semibold text-slate-900">
                        Discuss in Project Team Chat
                      </p>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        Send this selected {isImage ? 'picture' : 'item'} into the Project Chat so
                        all assigned members can reply in the main chat stream.
                      </p>
                      <p className="text-[11px] font-mono text-slate-600 truncate pt-1">
                        Selected: {title}
                      </p>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Message for Project Chat
                      </label>
                      <textarea
                        rows={4}
                        maxLength={1800}
                        placeholder="Write your question or instruction about this picture..."
                        value={chatText}
                        onChange={(e) => {
                          setChatText(e.target.value);
                          setSentToChat(false);
                        }}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                      />
                    </div>

                    {chatError && (
                      <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                        {chatError}
                      </p>
                    )}

                    {sentToChat && (
                      <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 space-y-2">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>Sent to Project Chat</span>
                        </div>
                        {onOpenChat && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenChat();
                            }}
                            className="w-full px-3 py-1.5 bg-emerald-700 text-white text-xs font-semibold rounded-md hover:bg-emerald-800 cursor-pointer"
                          >
                            Open Project Chat
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={sendingChat || (!chatText.trim() && !blob)}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-amber-600 text-white text-xs font-semibold rounded-lg hover:bg-amber-700 disabled:opacity-50 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {sendingChat ? 'Sending to Chat...' : 'Send File & Message to Chat'}
                  </button>
                </form>
              )}
            </aside>
          )}
        </div>
      </div>

      {shareFallback && (
        <ShareSheetModal payload={shareFallback} onClose={() => setShareFallback(null)} />
      )}
    </div>
  );
};
