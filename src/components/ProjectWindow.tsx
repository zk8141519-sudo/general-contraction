import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Calculator,
  Camera,
  ClipboardCheck,
  FileCheck2,
  FileSpreadsheet,
  FolderKanban,
  Layers,
  LayoutDashboard,
  MessageSquare,
  PenTool,
  Share2,
  ShoppingBag,
  Wrench,
} from 'lucide-react';
import {
  canAccessTab,
  EffectiveRole,
  getAllowedTabs,
  Project,
  ProjectTabId,
  ROLE_LABELS,
} from '../types';
import { SharePayload, tryNativeShare } from '../utils/shareHelpers';
import { ExpensesView } from './ExpensesView';
import { ProjectChatView } from './ProjectChatView';
import { ProjectCoverThumb } from './ProjectCoverThumb';
import { ProjectFolderView } from './ProjectFolderView';
import { PurchasesView } from './PurchasesView';
import { ShareSheetModal } from './ShareSheetModal';
import { WorkshopView } from './WorkshopView';

interface ProjectWindowProps {
  project: Project;
  effectiveRole: EffectiveRole;
  currentUser: { uid: string; displayName: string };
}

const TAB_DEFINITIONS: {
  id: ProjectTabId;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  iconBoxClass: string;
}[] = [
  {
    id: 'overview',
    label: 'Project Overview',
    description: 'Project summary and authorized folders for your role.',
    icon: LayoutDashboard,
    iconBoxClass: 'bg-emerald-100 text-emerald-700',
  },
  {
    id: 'chat',
    label: 'Project Chat',
    description: 'Live team chat for all members on this project.',
    icon: MessageSquare,
    iconBoxClass: 'bg-green-100 text-[#008069]',
  },
  {
    id: 'boq',
    label: 'BOQ Files',
    description: 'Bill of quantities files & cost schedules.',
    icon: FileSpreadsheet,
    iconBoxClass: 'bg-amber-100 text-amber-700',
  },
  {
    id: 'drawings',
    label: 'Drawings',
    description: 'Approved construction drawings.',
    icon: Layers,
    iconBoxClass: 'bg-blue-100 text-blue-700',
  },
  {
    id: 'variation_drawings',
    label: 'Variation Drawings',
    description: 'Site variation & field change drawings.',
    icon: PenTool,
    iconBoxClass: 'bg-purple-100 text-purple-700',
  },
  {
    id: 'purchases',
    label: 'Material Purchases',
    description: 'Purchase list, Foreman OK & receipts.',
    icon: ShoppingBag,
    iconBoxClass: 'bg-rose-100 text-rose-700',
  },
  {
    id: 'expenses',
    label: 'Daily Expenses',
    description: 'Daily expense receipts & running counter.',
    icon: Calculator,
    iconBoxClass: 'bg-teal-100 text-teal-700',
  },
  {
    id: 'workshop',
    label: 'Workshop Folder',
    description: 'Workshop fabrication list & item photos.',
    icon: Wrench,
    iconBoxClass: 'bg-orange-100 text-orange-700',
  },
  {
    id: 'ntg_forms',
    label: 'NTG Forms',
    description: 'Uploaded NTG notification forms.',
    icon: ClipboardCheck,
    iconBoxClass: 'bg-indigo-100 text-indigo-700',
  },
  {
    id: 'handover_letters',
    label: 'Handover Letters',
    description: 'Handover letters & signed scans.',
    icon: FileCheck2,
    iconBoxClass: 'bg-cyan-100 text-cyan-700',
  },
  {
    id: 'site_pictures',
    label: 'Daily Site Pictures',
    description: 'Daily site photography logs.',
    icon: Camera,
    iconBoxClass: 'bg-pink-100 text-pink-700',
  },
  {
    id: 'snag_list',
    label: 'Snag List',
    description: 'Inspection snag & punch lists.',
    icon: AlertCircle,
    iconBoxClass: 'bg-red-100 text-red-700',
  },
];

export const ProjectWindow: React.FC<ProjectWindowProps> = ({
  project,
  effectiveRole,
  currentUser,
}) => {
  const allowedTabs = getAllowedTabs(effectiveRole);
  const [activeTab, setActiveTab] = useState<ProjectTabId>(allowedTabs[0] || 'overview');
  const [shareFallback, setShareFallback] = useState<SharePayload | null>(null);

  useEffect(() => {
    if (!canAccessTab(effectiveRole, activeTab)) {
      setActiveTab(allowedTabs[0] || 'overview');
    }
  }, [project.id, effectiveRole, activeTab, allowedTabs]);

  const handleShareProject = async () => {
    const payload: SharePayload = {
      title: `${project.code} — ${project.name}`,
      text: [
        `Client: ${project.clientName}`,
        `Location: ${project.location}`,
        `Status: ${project.status.replace('_', ' ')}`,
        project.description ? `Scope: ${project.description}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
      url: typeof window !== 'undefined' ? window.location.href : undefined,
    };
    const res = await tryNativeShare(payload);
    if (res === 'fallback') {
      setShareFallback(payload);
    }
  };

  const visibleTabs = TAB_DEFINITIONS.filter((t) => allowedTabs.includes(t.id));

  return (
    <div className="bg-white/95 border border-slate-200/90 rounded-2xl overflow-hidden shadow-sm">
      <div className="px-4 sm:px-6 py-4 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <ProjectCoverThumb
            projectId={project.id}
            coverBlobId={project.coverBlobId}
            projectName={project.name}
            sizeClass="w-12 h-12 rounded-2xl"
            iconClass="w-6 h-6"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-mono font-semibold text-[#008069]">{project.code}</span>
              <span aria-hidden="true">·</span>
              <span>Client: {project.clientName}</span>
              <span aria-hidden="true">·</span>
              <span>{project.location}</span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{project.status.replace('_', ' ')}</span>
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 mt-0.5 truncate">
              {project.name}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleShareProject}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-[#008069] border border-emerald-200 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
            title="Share project details to WhatsApp or other apps"
          >
            <Share2 className="w-4 h-4" />
            <span>Share</span>
          </button>
          <div className="text-right">
            <p className="text-xs text-slate-500">Your Access Category</p>
            <p className="text-sm font-semibold text-[#008069]">{ROLE_LABELS[effectiveRole]}</p>
          </div>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row min-h-[620px]">
        <aside className="lg:w-68 border-b lg:border-b-0 lg:border-r border-slate-200 bg-white p-3.5 shrink-0">
          <p className="px-3 mb-2 text-xs font-semibold text-slate-500">Project Folders</p>
          <nav className="flex lg:flex-col gap-1.5 overflow-x-auto lg:overflow-visible">
            {visibleTabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-3 px-2.5 py-2 text-xs font-semibold rounded-xl transition-all whitespace-nowrap shrink-0 text-left cursor-pointer ${
                    active
                      ? 'bg-[#008069] text-white shadow-sm'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <span
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                      active ? 'bg-white/20 text-white' : tab.iconBoxClass
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                  </span>
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        <div className="flex-1 p-3.5 sm:p-5 lg:p-7 whatsapp-bg min-w-0">
          {activeTab === 'overview' && (
            <div className="space-y-5">
              <div className="bg-white/95 border border-slate-200/90 rounded-2xl p-5 shadow-sm">
                <h2 className="text-lg font-bold text-slate-900">Project Workspace Overview</h2>
                <p className="text-sm text-slate-600 mt-1">
                  {project.description ||
                    'Select any authorized folder below or from the left panel to view or upload project records.'}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {visibleTabs
                  .filter((t) => t.id !== 'overview')
                  .map((t) => {
                    const Icon = t.icon;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setActiveTab(t.id)}
                        className="bg-white/95 border border-slate-200/90 hover:border-[#008069]/60 hover:shadow-md rounded-2xl p-5 text-left transition-all cursor-pointer flex items-start gap-3.5"
                      >
                        <div
                          className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 shadow-xs ${t.iconBoxClass}`}
                        >
                          <Icon className="w-6 h-6" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-slate-900 font-bold text-sm">{t.label}</div>
                          <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                            {t.description}
                          </p>
                        </div>
                      </button>
                    );
                  })}
              </div>

              {visibleTabs.length <= 1 && (
                <div className="bg-white/95 border border-slate-200 rounded-2xl p-8 text-center">
                  <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
                    <FolderKanban className="w-6 h-6" />
                  </div>
                  <p className="text-sm text-slate-600">
                    No folders assigned to your current role.
                  </p>
                </div>
              )}
            </div>
          )}

          {activeTab === 'chat' && (
            <ProjectChatView
              projectId={project.id}
              projectName={project.name}
              effectiveRole={effectiveRole}
              currentUser={currentUser}
            />
          )}

          {activeTab === 'purchases' && (
            <PurchasesView
              projectId={project.id}
              effectiveRole={effectiveRole}
              currentUser={currentUser}
              onOpenChat={() => setActiveTab('chat')}
            />
          )}

          {activeTab === 'expenses' && (
            <ExpensesView
              projectId={project.id}
              effectiveRole={effectiveRole}
              currentUser={currentUser}
              onOpenChat={() => setActiveTab('chat')}
            />
          )}

          {activeTab === 'workshop' && (
            <WorkshopView
              projectId={project.id}
              effectiveRole={effectiveRole}
              currentUser={currentUser}
              onOpenChat={() => setActiveTab('chat')}
            />
          )}

          {(activeTab === 'boq' ||
            activeTab === 'drawings' ||
            activeTab === 'variation_drawings' ||
            activeTab === 'ntg_forms' ||
            activeTab === 'handover_letters' ||
            activeTab === 'site_pictures' ||
            activeTab === 'snag_list') && (
            <ProjectFolderView
              projectId={project.id}
              folder={activeTab}
              effectiveRole={effectiveRole}
              currentUser={currentUser}
              onOpenChat={() => setActiveTab('chat')}
            />
          )}
        </div>
      </div>

      {shareFallback && (
        <ShareSheetModal payload={shareFallback} onClose={() => setShareFallback(null)} />
      )}
    </div>
  );
};
