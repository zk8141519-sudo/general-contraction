import React, { useEffect, useState } from 'react';
import {
  Camera,
  FolderOpen,
  Image as ImageIcon,
  Plus,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  adminUpdateUserRole,
  assignUserToProject,
  createProject,
  deleteWelcomeSlide,
  listAllProjectsAdmin,
  listAllUsers,
  listProjectMembers,
  listWelcomeSlides,
  removeUserFromProject,
  saveWelcomeSlide,
  updateProjectCoverImage,
  updateProjectStatus,
  updateWelcomeSlideCaption,
} from '../services/firestoreService';
import {
  PROJECT_ROLE_OPTIONS,
  Project,
  ProjectMember,
  ProjectRole,
  ProjectStatus,
  ROLE_LABELS,
  UserProfile,
  UserRole,
  WelcomeSlide,
  WelcomeSlideId,
} from '../types';
import {
  formatFileSize,
  PreparedFilePayload,
  prepareFileForUpload,
  prepareWelcomeSlideImage,
} from '../utils/fileHelpers';
import { ProjectCoverThumb } from './ProjectCoverThumb';

interface AdminConsoleViewProps {
  currentUser: UserProfile;
  onOpenProject: (project: Project) => void;
  onProjectsChanged: () => Promise<void>;
}

const WELCOME_SLOTS: { id: WelcomeSlideId; order: 1 | 2 | 3; label: string }[] = [
  { id: 'slide_1', order: 1, label: 'Welcome Picture 1' },
  { id: 'slide_2', order: 2, label: 'Welcome Picture 2' },
  { id: 'slide_3', order: 3, label: 'Welcome Picture 3' },
];

export const AdminConsoleView: React.FC<AdminConsoleViewProps> = ({
  currentUser,
  onOpenProject,
  onProjectsChanged,
}) => {
  const [activeTab, setActiveTab] = useState<'users' | 'projects' | 'welcome'>('users');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create project form
  const [showCreateProject, setShowCreateProject] = useState(false);
  const [projName, setProjName] = useState('');
  const [projCode, setProjCode] = useState('');
  const [projClient, setProjClient] = useState('');
  const [projClientUid, setProjClientUid] = useState('');
  const [projLocation, setProjLocation] = useState('');
  const [projDesc, setProjDesc] = useState('');
  const [projCoverFile, setProjCoverFile] = useState<PreparedFilePayload | null>(null);
  const [projCoverError, setProjCoverError] = useState<string | null>(null);
  const [creatingProj, setCreatingProj] = useState(false);
  const [updatingCoverId, setUpdatingCoverId] = useState<string | null>(null);

  // Project team assignment panel
  const [managingProject, setManagingProject] = useState<Project | null>(null);
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [selectedUserUid, setSelectedUserUid] = useState('');
  const [selectedProjectRole, setSelectedProjectRole] = useState<ProjectRole>('site_engineer');
  const [assigningMember, setAssigningMember] = useState(false);
  const [assignError, setAssignError] = useState<string | null>(null);

  // Welcome screen showcase pics (up to 3)
  const [welcomeSlides, setWelcomeSlides] = useState<WelcomeSlide[]>([]);
  const [slideCaptions, setSlideCaptions] = useState<Record<WelcomeSlideId, string>>({
    slide_1: '',
    slide_2: '',
    slide_3: '',
  });
  const [busySlideId, setBusySlideId] = useState<WelcomeSlideId | null>(null);
  const [slideError, setSlideError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [uList, pList, wList] = await Promise.all([
        listAllUsers(),
        listAllProjectsAdmin(),
        listWelcomeSlides().catch(() => [] as WelcomeSlide[]),
      ]);
      setUsers(uList);
      setProjects(pList);
      setWelcomeSlides(wList);
      setSlideCaptions({
        slide_1: wList.find((s) => s.id === 'slide_1')?.caption || '',
        slide_2: wList.find((s) => s.id === 'slide_2')?.caption || '',
        slide_3: wList.find((s) => s.id === 'slide_3')?.caption || '',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const loadMembersForProject = async (project: Project) => {
    setManagingProject(project);
    setLoadingMembers(true);
    try {
      const list = await listProjectMembers(project.id);
      setMembers(list);
    } finally {
      setLoadingMembers(false);
    }
  };

  const handleRoleChange = async (user: UserProfile, newRole: UserRole) => {
    setBusyUid(user.uid);
    setNotice(null);
    try {
      await adminUpdateUserRole(user.uid, newRole);
      setUsers((prev) => prev.map((u) => (u.uid === user.uid ? { ...u, role: newRole } : u)));
      setNotice(`Updated ${user.displayName}'s category to ${ROLE_LABELS[newRole]}.`);
    } finally {
      setBusyUid(null);
    }
  };

  const handlePickProjectCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setProjCoverError(null);
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setProjCoverError('Please choose an image file (JPG, PNG, WebP) for the project picture.');
      e.target.value = '';
      return;
    }
    try {
      const prepared = await prepareFileForUpload(file);
      setProjCoverFile(prepared);
    } catch (err) {
      setProjCoverFile(null);
      setProjCoverError(
        err instanceof Error ? err.message : 'Unable to process selected project picture.'
      );
    }
    e.target.value = '';
  };

  const handleUpdateExistingProjectCover = async (
    project: Project,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setNotice('Please select an image file (JPG, PNG, WebP) for the project picture.');
      return;
    }
    setUpdatingCoverId(project.id);
    setNotice(null);
    try {
      const prepared = await prepareFileForUpload(file);
      const coverBlobId = await updateProjectCoverImage(project.id, prepared, currentUser.uid);
      setProjects((prev) =>
        prev.map((p) => (p.id === project.id ? { ...p, coverBlobId } : p))
      );
      setNotice(`Updated project picture for ${project.code} — ${project.name}.`);
      await onProjectsChanged();
    } catch (err) {
      setNotice(
        err instanceof Error ? err.message : 'Unable to update project picture.'
      );
    } finally {
      setUpdatingCoverId(null);
    }
  };

  const handleUploadWelcomeSlide = async (
    slot: { id: WelcomeSlideId; order: 1 | 2 | 3; label: string },
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSlideError(null);
    setBusySlideId(slot.id);
    try {
      const prepared = await prepareWelcomeSlideImage(file);
      const saved = await saveWelcomeSlide(
        slot.id,
        slot.order,
        { file: prepared, caption: slideCaptions[slot.id] },
        currentUser.uid
      );
      setWelcomeSlides((prev) => {
        const next = prev.filter((s) => s.id !== slot.id);
        return [...next, saved].sort((a, b) => a.order - b.order);
      });
      setNotice(`${slot.label} updated for the app Welcome Screen.`);
    } catch (err) {
      setSlideError(
        err instanceof Error ? err.message : 'Unable to upload welcome screen picture.'
      );
    } finally {
      setBusySlideId(null);
    }
  };

  const handleSaveWelcomeCaption = async (slot: {
    id: WelcomeSlideId;
    label: string;
  }) => {
    setSlideError(null);
    setBusySlideId(slot.id);
    try {
      const updated = await updateWelcomeSlideCaption(
        slot.id,
        slideCaptions[slot.id] || '',
        currentUser.uid
      );
      setWelcomeSlides((prev) =>
        prev
          .map((s) => (s.id === slot.id ? updated : s))
          .sort((a, b) => a.order - b.order)
      );
      setNotice(`Saved caption for ${slot.label}.`);
    } catch (err) {
      setSlideError(
        err instanceof Error ? err.message : 'Unable to save welcome screen caption.'
      );
    } finally {
      setBusySlideId(null);
    }
  };

  const handleRemoveWelcomeSlide = async (slot: {
    id: WelcomeSlideId;
    label: string;
  }) => {
    setSlideError(null);
    setBusySlideId(slot.id);
    try {
      await deleteWelcomeSlide(slot.id);
      setWelcomeSlides((prev) => prev.filter((s) => s.id !== slot.id));
      setSlideCaptions((prev) => ({ ...prev, [slot.id]: '' }));
      setNotice(`${slot.label} removed from the app Welcome Screen.`);
    } catch (err) {
      setSlideError(
        err instanceof Error ? err.message : 'Unable to remove welcome screen picture.'
      );
    } finally {
      setBusySlideId(null);
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projName.trim() || !projCode.trim() || !projClient.trim() || !projLocation.trim()) return;
    setCreatingProj(true);
    setNotice(null);
    setProjCoverError(null);
    try {
      const selectedClientUser = projClientUid
        ? users.find((u) => u.uid === projClientUid) || null
        : null;
      const created = await createProject(
        {
          name: projName,
          code: projCode,
          clientName: projClient,
          clientUser: selectedClientUser,
          location: projLocation,
          description: projDesc,
          coverFile: projCoverFile,
        },
        currentUser.uid
      );
      setProjects((prev) => [created, ...prev]);
      setProjName('');
      setProjCode('');
      setProjClient('');
      setProjClientUid('');
      setProjLocation('');
      setProjDesc('');
      setProjCoverFile(null);
      setProjCoverError(null);
      setShowCreateProject(false);
      setNotice(
        selectedClientUser
          ? `Project ${created.code} — ${created.name} created and locked to client ${selectedClientUser.displayName}.`
          : `Project ${created.code} — ${created.name} created.`
      );
      await onProjectsChanged();
      await loadMembersForProject(created);
      setActiveTab('projects');
    } finally {
      setCreatingProj(false);
    }
  };

  const handleStatusChange = async (projectId: string, status: ProjectStatus) => {
    await updateProjectStatus(projectId, status);
    setProjects((prev) => prev.map((p) => (p.id === projectId ? { ...p, status } : p)));
    await onProjectsChanged();
  };

  const handleSelectAssignUser = (uid: string) => {
    setSelectedUserUid(uid);
    setAssignError(null);
    const found = users.find((u) => u.uid === uid);
    if (found && found.role !== 'pending' && found.role !== 'admin') {
      setSelectedProjectRole(found.role);
    }
  };

  const handleAssignMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!managingProject || !selectedUserUid) return;
    const targetUser = users.find((u) => u.uid === selectedUserUid);
    if (!targetUser) return;

    setAssigningMember(true);
    setNotice(null);
    setAssignError(null);
    try {
      await assignUserToProject(managingProject, targetUser, selectedProjectRole, currentUser.uid);
      if (targetUser.role === 'pending') {
        await adminUpdateUserRole(targetUser.uid, selectedProjectRole);
        setUsers((prev) =>
          prev.map((u) => (u.uid === targetUser.uid ? { ...u, role: selectedProjectRole } : u))
        );
      }
      const nextClientUid =
        selectedProjectRole === 'client_engineer'
          ? targetUser.uid
          : managingProject.clientUid === targetUser.uid
            ? ''
            : managingProject.clientUid;
      setManagingProject((prev) => (prev ? { ...prev, clientUid: nextClientUid } : prev));
      setProjects((prev) =>
        prev.map((p) =>
          p.id === managingProject.id ? { ...p, clientUid: nextClientUid } : p
        )
      );

      const updated = await listProjectMembers(managingProject.id);
      setMembers(updated);
      setSelectedUserUid('');
      setNotice(
        `Assigned ${targetUser.displayName} as ${ROLE_LABELS[selectedProjectRole]} on ${managingProject.code}.`
      );
      await onProjectsChanged();
    } catch (err) {
      setAssignError(err instanceof Error ? err.message : 'Unable to assign member.');
    } finally {
      setAssigningMember(false);
    }
  };

  const handleRemoveMember = async (uid: string) => {
    if (!managingProject) return;
    setAssignError(null);
    await removeUserFromProject(managingProject.id, uid);
    setMembers((prev) => prev.filter((m) => m.uid !== uid));
    if (managingProject.clientUid === uid) {
      setManagingProject((prev) => (prev ? { ...prev, clientUid: '' } : prev));
      setProjects((prev) =>
        prev.map((p) => (p.id === managingProject.id ? { ...p, clientUid: '' } : p))
      );
    }
    await onProjectsChanged();
  };

  const pendingUsers = users.filter((u) => u.role === 'pending');
  const assignedUsers = users.filter((u) => u.role !== 'pending');
  const assignableUsers = users.filter((u) => u.role !== 'admin');
  const clientEngineerUsers = users.filter((u) => u.role === 'client_engineer');
  const currentClientMember = members.find((m) => m.role === 'client_engineer') || null;
  const hasDifferentProjectClient = Boolean(
    selectedProjectRole === 'client_engineer' &&
      selectedUserUid &&
      currentClientMember &&
      currentClientMember.uid !== selectedUserUid
  );

  return (
    <div className="space-y-6">
      <div className="bg-white/95 border border-slate-200/90 rounded-2xl p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <Shield className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Company Administration</h1>
            <p className="text-sm text-slate-600 mt-0.5">
              Assign categories to newly signed-up staff and manage project-level access windows.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-xl">
          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'users'
                ? 'bg-[#008069] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-4 h-4" />
            Team &amp; Roles ({users.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('projects')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'projects'
                ? 'bg-[#008069] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FolderOpen className="w-4 h-4" />
            Projects &amp; Access ({projects.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('welcome')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'welcome'
                ? 'bg-[#008069] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ImageIcon className="w-4 h-4" />
            Welcome Screen Pics ({welcomeSlides.length}/3)
          </button>
        </div>
      </div>

      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-3 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Loading company directory and projects...
        </div>
      ) : activeTab === 'welcome' ? (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Welcome Screen Showcase Pictures (2 to 3 Photos)
                </h2>
                <p className="text-sm text-slate-600 mt-0.5">
                  Upload 2 or 3 company, project, or site photos to display on the app Welcome
                  &amp; Sign-In screen for all team members and clients.
                </p>
              </div>
              <span className="text-xs font-mono font-semibold text-[#008069]">
                {welcomeSlides.length} / 3 active
              </span>
            </div>
            {slideError && (
              <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {slideError}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {WELCOME_SLOTS.map((slot) => {
              const existing = welcomeSlides.find((s) => s.id === slot.id);
              const isBusy = busySlideId === slot.id;
              return (
                <div
                  key={slot.id}
                  className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col justify-between shadow-xs"
                >
                  <div>
                    <div className="aspect-[16/10] bg-slate-100 border-b border-slate-200 overflow-hidden flex items-center justify-center relative">
                      {existing ? (
                        <img
                          src={existing.imageDataUrl}
                          alt={existing.caption || slot.label}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="text-center p-4">
                          <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-[#008069] flex items-center justify-center mx-auto mb-2">
                            <ImageIcon className="w-6 h-6" />
                          </div>
                          <p className="text-xs font-semibold text-slate-700">{slot.label}</p>
                          <p className="text-[11px] text-slate-500 mt-0.5">Empty slot</p>
                        </div>
                      )}
                    </div>

                    <div className="p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold text-slate-900">{slot.label}</span>
                        {existing && (
                          <span className="text-[11px] font-semibold text-[#008069]">
                            Active
                          </span>
                        )}
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Optional Caption
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            maxLength={120}
                            placeholder="e.g., Commercial Tower Site Progress"
                            value={slideCaptions[slot.id]}
                            onChange={(e) =>
                              setSlideCaptions((prev) => ({
                                ...prev,
                                [slot.id]: e.target.value,
                              }))
                            }
                            className="flex-1 min-w-0 px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#008069]"
                          />
                          {existing &&
                            slideCaptions[slot.id].trim() !== (existing.caption || '').trim() && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleSaveWelcomeCaption(slot)}
                                className="px-2.5 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 shrink-0 cursor-pointer"
                              >
                                Save
                              </button>
                            )}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="px-4 pb-4 flex items-center gap-2">
                    <label className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#008069] hover:bg-[#006d59] text-white text-xs font-semibold rounded-xl cursor-pointer transition-colors">
                      <Camera className="w-4 h-4" />
                      <span>
                        {isBusy
                          ? 'Uploading...'
                          : existing
                            ? 'Replace Pic'
                            : 'Upload Pic'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={isBusy}
                        onChange={(e) => handleUploadWelcomeSlide(slot, e)}
                        className="hidden"
                      />
                    </label>

                    {existing && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleRemoveWelcomeSlide(slot)}
                        className="p-2 text-slate-500 hover:text-rose-700 hover:bg-rose-50 border border-slate-200 rounded-xl cursor-pointer disabled:opacity-50"
                        title={`Remove ${slot.label}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : activeTab === 'users' ? (
        <div className="space-y-8">
          {pendingUsers.length > 0 && (
            <section className="bg-white border border-amber-300 rounded-xl overflow-hidden">
              <div className="px-6 py-4 bg-amber-50 border-b border-amber-200 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Pending Signups ({pendingUsers.length})
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Select a category for each new user, then assign them to projects under Projects
                    &amp; Access.
                  </p>
                </div>
              </div>
              <div className="divide-y divide-slate-200">
                {pendingUsers.map((u) => (
                  <div
                    key={u.uid}
                    className="px-6 py-4 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">{u.displayName}</p>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5">
                        <span>{u.email}</span>
                        {u.companyTitle && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Note: {u.companyTitle}</span>
                          </>
                        )}
                        {u.phone && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">{u.phone}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <label className="text-xs text-slate-500" htmlFor={`role-${u.uid}`}>
                        Assign Category
                      </label>
                      <select
                        id={`role-${u.uid}`}
                        value={u.role}
                        disabled={busyUid === u.uid}
                        onChange={(e) => handleRoleChange(u, e.target.value as UserRole)}
                        className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                      >
                        <option value="pending">Pending Approval</option>
                        {PROJECT_ROLE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                        <option value="admin">Company Admin</option>
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-slate-500" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Categorized Team Directory ({assignedUsers.length})
                </h2>
              </div>
            </div>

            {assignedUsers.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No assigned team members yet. Assign roles to pending signups above.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <th className="py-3 px-6">Member</th>
                      <th className="py-3 px-4">Email</th>
                      <th className="py-3 px-4">Phone / Note</th>
                      <th className="py-3 px-6 text-right">Assigned Category</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {assignedUsers.map((u) => (
                      <tr key={u.uid} className="hover:bg-slate-50">
                        <td className="py-3.5 px-6 font-medium text-slate-900">
                          {u.displayName}
                        </td>
                        <td className="py-3.5 px-4 text-slate-600 text-xs">{u.email}</td>
                        <td className="py-3.5 px-4 text-slate-500 text-xs">
                          {[u.companyTitle, u.phone].filter(Boolean).join(' · ') || '—'}
                        </td>
                        <td className="py-3.5 px-6 text-right">
                          <select
                            value={u.role}
                            disabled={busyUid === u.uid || u.uid === currentUser.uid}
                            onChange={(e) => handleRoleChange(u, e.target.value as UserRole)}
                            className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900 disabled:opacity-60"
                          >
                            <option value="pending">Pending Approval</option>
                            {PROJECT_ROLE_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                            <option value="admin">Company Admin</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center gap-2 mb-4">
              <Shield className="w-4 h-4 text-amber-600" />
              <h2 className="text-sm font-semibold text-slate-900">Role Permission Guide</h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {PROJECT_ROLE_OPTIONS.map((opt) => (
                <div key={opt.value} className="border border-slate-200 rounded-lg p-4 bg-slate-50">
                  <p className="text-sm font-semibold text-slate-900">{opt.label}</p>
                  <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{opt.summary}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-600">
              Each project opens in its own dedicated window with separate BOQ, Drawings,
              Purchases, Expenses, and Workshop folders.
            </p>
            <button
              type="button"
              onClick={() => setShowCreateProject((v) => !v)}
              className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {showCreateProject ? 'Close Form' : 'New Project'}
            </button>
          </div>

          {showCreateProject && (
            <form
              onSubmit={handleCreateProject}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <h2 className="text-base font-semibold text-slate-900">Create New Project</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Project Code *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={40}
                    placeholder="PRJ-104"
                    value={projCode}
                    onChange={(e) => setProjCode(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-1">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Project Name *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={160}
                    placeholder="Al-Noor Commercial Tower"
                    value={projName}
                    onChange={(e) => setProjName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Client Name *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={160}
                    placeholder="Al-Noor Holdings"
                    value={projClient}
                    onChange={(e) => setProjClient(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Site Location *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={160}
                    placeholder="Lahore Gulberg III"
                    value={projLocation}
                    onChange={(e) => setProjLocation(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Assign Exclusive Project Client (Only this client can access this project)
                </label>
                <select
                  value={projClientUid}
                  onChange={(e) => {
                    const uid = e.target.value;
                    setProjClientUid(uid);
                    const matched = clientEngineerUsers.find((u) => u.uid === uid);
                    if (matched && !projClient.trim()) {
                      setProjClient(matched.displayName);
                    }
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#008069]"
                >
                  <option value="">Assign later in Team Roster (or choose Client Engineer)...</option>
                  {clientEngineerUsers.map((c) => (
                    <option key={c.uid} value={c.uid}>
                      {c.displayName} — {c.email}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Scope / Description
                </label>
                <textarea
                  rows={2}
                  maxLength={1000}
                  placeholder="Optional scope summary..."
                  value={projDesc}
                  onChange={(e) => setProjDesc(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-2">
                  Project Picture (Optional)
                </label>
                <div className="flex flex-wrap items-center gap-4 p-3.5 rounded-xl border border-slate-200 bg-slate-50/70">
                  {projCoverFile ? (
                    <div className="relative w-20 h-20 rounded-2xl overflow-hidden border border-slate-200 bg-white shrink-0 shadow-xs">
                      <img
                        src={projCoverFile.dataUrl}
                        alt="Project preview"
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => setProjCoverFile(null)}
                        className="absolute top-1 right-1 w-6 h-6 rounded-full bg-slate-900/80 text-white flex items-center justify-center hover:bg-rose-600 cursor-pointer"
                        title="Remove selected project picture"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-emerald-100 to-teal-100 border border-emerald-200 text-[#008069] flex items-center justify-center shrink-0">
                      <ImageIcon className="w-8 h-8" />
                    </div>
                  )}

                  <div className="flex-1 min-w-[200px] space-y-1.5">
                    <label className="inline-flex items-center gap-2 px-3.5 py-2 bg-white hover:bg-emerald-50 border border-slate-200 hover:border-[#008069]/50 rounded-xl text-xs font-semibold text-slate-800 cursor-pointer shadow-xs">
                      <Camera className="w-4 h-4 text-[#008069]" />
                      <span>
                        {projCoverFile ? 'Change Project Pic' : 'Choose / Capture Project Pic'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handlePickProjectCover}
                        className="hidden"
                      />
                    </label>
                    <p className="text-[11px] text-slate-500">
                      {projCoverFile
                        ? `${projCoverFile.fileName} (${formatFileSize(projCoverFile.sizeBytes)})`
                        : 'Select a site, building, or logo photo from your Gallery or Camera.'}
                    </p>
                    {projCoverError && (
                      <p className="text-xs text-rose-700 font-medium">{projCoverError}</p>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateProject(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingProj}
                  className="px-4 py-2 bg-[#008069] text-white text-xs font-semibold rounded-lg hover:bg-[#006d59] disabled:opacity-60 cursor-pointer"
                >
                  {creatingProj ? 'Creating...' : 'Create Project'}
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 space-y-3">
              {projects.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
                  No projects created yet. Click &ldquo;New Project&rdquo; to create your first
                  project window.
                </div>
              ) : (
                projects.map((p) => (
                  <div
                    key={p.id}
                    className={`bg-white border rounded-xl p-5 transition-colors ${
                      managingProject?.id === p.id
                        ? 'border-[#008069]'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="flex items-start gap-3.5 min-w-0">
                        <ProjectCoverThumb
                          projectId={p.id}
                          coverBlobId={p.coverBlobId}
                          projectName={p.name}
                          sizeClass="w-14 h-14 rounded-2xl"
                          iconClass="w-7 h-7"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                            <span className="font-mono font-semibold text-amber-700">{p.code}</span>
                            <span aria-hidden="true">·</span>
                            <span>{p.clientName}</span>
                            <span aria-hidden="true">·</span>
                            <span>{p.location}</span>
                          </div>
                          <h3 className="text-base font-bold text-slate-900">{p.name}</h3>
                          {p.description && (
                            <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                              {p.description}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <label
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-emerald-50 hover:border-[#008069]/40 whitespace-nowrap cursor-pointer"
                          title="Add or change project picture"
                        >
                          <Camera className="w-3.5 h-3.5 text-[#008069]" />
                          <span>
                            {updatingCoverId === p.id
                              ? 'Saving...'
                              : p.coverBlobId
                                ? 'Change Pic'
                                : 'Add Pic'}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            disabled={updatingCoverId === p.id}
                            onChange={(e) => handleUpdateExistingProjectCover(p, e)}
                            className="hidden"
                          />
                        </label>

                        <select
                          value={p.status}
                          onChange={(e) =>
                            handleStatusChange(p.id, e.target.value as ProjectStatus)
                          }
                          className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
                        >
                          <option value="active">Active</option>
                          <option value="on_hold">On Hold</option>
                          <option value="completed">Completed</option>
                        </select>

                        <button
                          type="button"
                          onClick={() => loadMembersForProject(p)}
                          className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                        >
                          Assign Team
                        </button>

                        <button
                          type="button"
                          onClick={() => onOpenProject(p)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#008069] text-white rounded-lg hover:bg-[#006d59] whitespace-nowrap cursor-pointer"
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                          Open Window
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
              {!managingProject ? (
                <div className="text-center py-10">
                  <UserPlus className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                  <p className="text-sm font-medium text-slate-900">Project Access Control</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Click &ldquo;Assign Team&rdquo; on any project to grant role-specific access to
                    engineers, foremen, client reps, office staff, contractors, or workshop staff.
                  </p>
                </div>
              ) : (
                <div className="space-y-5">
                  <div className="border-b border-slate-200 pb-4">
                    <p className="text-xs font-mono text-amber-700">{managingProject.code}</p>
                    <h3 className="text-base font-bold text-slate-900 mt-0.5">
                      {managingProject.name} — Team Roster
                    </h3>
                    <div className="mt-2.5 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                      <span className="font-semibold">Exclusive Project Client: </span>
                      {currentClientMember
                        ? `${currentClientMember.displayName} (other clients cannot access this project)`
                        : 'None assigned yet — assigning a Client Engineer locks this project to that single client.'}
                    </div>
                  </div>

                  <form onSubmit={handleAssignMember} className="space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Select Registered User
                      </label>
                      <select
                        required
                        value={selectedUserUid}
                        onChange={(e) => handleSelectAssignUser(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900"
                      >
                        <option value="">Choose a user...</option>
                        {assignableUsers.map((u) => (
                          <option key={u.uid} value={u.uid}>
                            {u.displayName} ({ROLE_LABELS[u.role]}) — {u.email}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Access Category on This Project
                      </label>
                      <select
                        value={selectedProjectRole}
                        onChange={(e) => {
                          setSelectedProjectRole(e.target.value as ProjectRole);
                          setAssignError(null);
                        }}
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900"
                      >
                        {PROJECT_ROLE_OPTIONS.map((opt) => (
                          <option
                            key={opt.value}
                            value={opt.value}
                            disabled={
                              opt.value === 'client_engineer' &&
                              Boolean(currentClientMember && currentClientMember.uid !== selectedUserUid)
                            }
                          >
                            {opt.label}
                            {opt.value === 'client_engineer' &&
                            currentClientMember &&
                            currentClientMember.uid !== selectedUserUid
                              ? ` (Locked to ${currentClientMember.displayName})`
                              : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    {hasDifferentProjectClient && currentClientMember && (
                      <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                        This project already belongs to Client <strong>{currentClientMember.displayName}</strong>.
                        Other clients cannot access this project unless you remove the current client first.
                      </p>
                    )}

                    {assignError && (
                      <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                        {assignError}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={assigningMember || !selectedUserUid || hasDifferentProjectClient}
                      className="w-full py-2 bg-[#008069] text-white text-xs font-semibold rounded-lg hover:bg-[#006d59] disabled:opacity-50 cursor-pointer"
                    >
                      {assigningMember ? 'Assigning...' : 'Grant Project Access'}
                    </button>
                  </form>

                  <div className="border-t border-slate-200 pt-4">
                    <p className="text-xs font-semibold text-slate-700 mb-3">
                      Assigned Members ({members.length})
                    </p>
                    {loadingMembers ? (
                      <p className="text-xs text-slate-500">Loading members...</p>
                    ) : members.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        No non-admin members assigned to this project yet.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-200">
                        {members.map((m) => (
                          <div
                            key={m.uid}
                            className="py-2.5 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-slate-900 truncate">
                                {m.displayName}
                              </p>
                              <p className="text-xs text-slate-500">{ROLE_LABELS[m.role]}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveMember(m.uid)}
                              className="p-1.5 text-slate-400 hover:text-rose-700 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
                              title="Remove from project"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
