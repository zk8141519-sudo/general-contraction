import React, { useState } from 'react';
import { Check, Copy, Download, Mail, MessageCircle, Share2, X } from 'lucide-react';
import { buildShareBody, SharePayload } from '../utils/shareHelpers';

interface ShareSheetModalProps {
  payload: SharePayload;
  onClose: () => void;
}

export const ShareSheetModal: React.FC<ShareSheetModalProps> = ({ payload, onClose }) => {
  const [copied, setCopied] = useState(false);

  const fullText = buildShareBody(payload);
  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(fullText)}`;
  const emailHref = `mailto:?subject=${encodeURIComponent(payload.title)}&body=${encodeURIComponent(fullText)}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(fullText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-slate-950/70 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-2xl max-w-md w-full p-5 sm:p-6 space-y-4 shadow-xl">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-emerald-100 text-[#008069] flex items-center justify-center shrink-0">
              <Share2 className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 truncate">Share to Other Apps</h3>
              <p className="text-[11px] text-slate-500 truncate">{payload.title}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
            aria-label="Close share sheet"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-700 whitespace-pre-wrap max-h-36 overflow-y-auto leading-relaxed">
          {fullText}
          {payload.blob && (
            <p className="mt-2 font-mono text-[11px] text-[#008069]">
              Attachment: {payload.blob.fileName}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#008069] hover:bg-[#006d59] text-white text-xs font-semibold rounded-xl transition-colors"
          >
            <MessageCircle className="w-4 h-4" />
            WhatsApp
          </a>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Copied!' : 'Copy Details'}
          </button>

          <a
            href={emailHref}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 text-xs font-semibold rounded-xl transition-colors"
          >
            <Mail className="w-4 h-4 text-sky-600" />
            Email App
          </a>

          {payload.blob && (
            <a
              href={payload.blob.dataUrl}
              download={payload.blob.fileName}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-semibold rounded-xl transition-colors"
            >
              <Download className="w-4 h-4 text-amber-700" />
              Save File to Share
            </a>
          )}
        </div>
      </div>
    </div>
  );
};
