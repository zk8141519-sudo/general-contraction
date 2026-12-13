import { FileBlob } from '../types';

export interface SharePayload {
  title: string;
  text: string;
  url?: string;
  blob?: FileBlob | null;
}

export async function dataUrlToFile(
  dataUrl: string,
  fileName: string,
  mimeType?: string
): Promise<File> {
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  const resolvedType = mimeType || blob.type || 'application/octet-stream';
  return new File([blob], fileName || 'attachment', { type: resolvedType });
}

export async function tryNativeShare(
  payload: SharePayload
): Promise<'shared' | 'cancelled' | 'fallback'> {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return 'fallback';
  }

  try {
    if (payload.blob?.dataUrl) {
      const file = await dataUrlToFile(
        payload.blob.dataUrl,
        payload.blob.fileName,
        payload.blob.mimeType
      );
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: payload.title,
          text: payload.text,
          files: [file],
        });
        return 'shared';
      }
    }

    const shareData: ShareData = {
      title: payload.title,
      text: payload.text,
    };
    if (payload.url) {
      shareData.url = payload.url;
    }

    await navigator.share(shareData);
    return 'shared';
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return 'cancelled';
    }
    return 'fallback';
  }
}

export function buildShareBody(payload: SharePayload): string {
  const parts = [payload.title.trim(), payload.text.trim(), payload.url?.trim()].filter(Boolean);
  return parts.join('\n\n');
}
