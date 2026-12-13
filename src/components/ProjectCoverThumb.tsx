import React, { useEffect, useState } from 'react';
import { FolderKanban } from 'lucide-react';
import { fetchFileBlob } from '../services/firestoreService';
import { getCachedBlob } from '../utils/localCache';

interface ProjectCoverThumbProps {
  projectId: string;
  coverBlobId?: string;
  projectName: string;
  sizeClass?: string;
  iconClass?: string;
}

export const ProjectCoverThumb: React.FC<ProjectCoverThumbProps> = ({
  projectId,
  coverBlobId,
  projectName,
  sizeClass = 'w-12 h-12 rounded-2xl',
  iconClass = 'w-6 h-6',
}) => {
  const [src, setSrc] = useState<string | null>(() =>
    coverBlobId ? getCachedBlob(projectId, coverBlobId)?.dataUrl || null : null
  );

  useEffect(() => {
    let active = true;
    if (!coverBlobId) {
      setSrc(null);
      return;
    }
    const cached = getCachedBlob(projectId, coverBlobId);
    if (cached?.dataUrl) {
      setSrc(cached.dataUrl);
      return;
    }
    setSrc(null);
    fetchFileBlob(projectId, coverBlobId)
      .then((blob) => {
        if (active && blob?.dataUrl) {
          setSrc(blob.dataUrl);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [projectId, coverBlobId]);

  if (src) {
    return (
      <div
        className={`${sizeClass} overflow-hidden border border-slate-200 bg-slate-100 shrink-0 shadow-xs`}
      >
        <img src={src} alt={projectName} className="w-full h-full object-cover" />
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} bg-gradient-to-br from-[#00a884] to-[#008069] text-white flex items-center justify-center shrink-0 shadow-xs`}
    >
      <FolderKanban className={iconClass} />
    </div>
  );
};
