export interface PreparedFilePayload {
  fileName: string;
  mimeType: string;
  dataUrl: string;
  sizeBytes: number;
}

const MAX_DATA_URL_CHARS = 880_000;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read file data.'));
      }
    };
    reader.onerror = () => reject(new Error('File read interrupted.'));
    reader.readAsDataURL(file);
  });
}

function compressImageFile(
  file: File,
  maxChars = MAX_DATA_URL_CHARS,
  maxDim = 1440
): Promise<PreparedFilePayload> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('Could not initialize image compressor.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);

        let quality = 0.78;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > maxChars && quality > 0.32) {
          quality -= 0.12;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }

        URL.revokeObjectURL(objectUrl);
        if (dataUrl.length > maxChars) {
          reject(new Error('Compressed image is still too large. Please choose a smaller image.'));
          return;
        }

        const baseName = file.name.replace(/\.[^.]+$/, '');
        resolve({
          fileName: `${baseName}.jpg`,
          mimeType: 'image/jpeg',
          dataUrl,
          sizeBytes: Math.round((dataUrl.length * 3) / 4),
        });
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Invalid or unsupported image file.'));
    };
    img.src = objectUrl;
  });
}

export async function prepareWelcomeSlideImage(file: File): Promise<PreparedFilePayload> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please select an image file (JPG, PNG, WebP).');
  }
  return compressImageFile(file, 450_000, 1280);
}

export async function prepareFileForUpload(file: File): Promise<PreparedFilePayload> {
  if (file.type.startsWith('image/')) {
    return compressImageFile(file);
  }

  const dataUrl = await readFileAsDataUrl(file);
  if (dataUrl.length > MAX_DATA_URL_CHARS) {
    throw new Error(
      'File exceeds the 650 KB direct upload limit. Please compress the file or attach an external Drive/Cloud link.'
    );
  }

  return {
    fileName: file.name.slice(0, 200),
    mimeType: file.type || 'application/octet-stream',
    dataUrl,
    sizeBytes: file.size,
  };
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}
