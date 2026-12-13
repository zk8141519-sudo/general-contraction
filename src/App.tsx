import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { Building2, FolderKanban, FolderOpen, LogOut, Settings, X } from 'lucide-react';
import { AdminConsoleView } from './components/AdminConsoleView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginView } from './components/LoginView';
import { PendingApprovalView } from './components/PendingApprovalView';
import { ProjectCoverThumb } from './components/ProjectCoverThumb';
import { ProjectWindow } from './components/ProjectWindow';
import { PWAInstallButton } from './components/PWAInstallButton';
import { auth } from './firebase';
import {
  ensureUserProfile,
  getProjectById,
  listAllProjectsAdmin,
  listAssignedProjectsForUser,
} from './services/firestoreService';
import {
  AssignedProjectIndex,
  EffectiveRole,
  Project,
  ROLE_LABELS,
  UserProfile,
} from './types';
import {
  clearUserSessionCache,
  getCachedAdminProjects,
  getCachedAssignedProjects,
  getCachedProfile,
  getCachedProject,
  getLastCachedUid,
} from './utils/localCache';

interface OpenWindowEntry {
  project: Project;
  effectiveRole: EffectiveRole;
}

function PortalApp() {
  const initialUid = getLastCachedUid();
  const initialProfile = initialUid ? getCachedProfile(initialUid) : null;
  const initialAdminProjects =
    initialUid && initialProfile?.role === 'admin'
      ? getCachedAdminProjects(initialUid) || []
      : [];
  const initialAssignedProjects =
    initialUid && initialProfile && initialProfile.role !== 'admin'
      ? getCachedAssignedProjects(initialUid) || []
      : [];

  const [authReady, setAuthReady] = useState(Boolean(initialProfile));
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(initialProfile);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [adminProjects, setAdminProjects] = useState<Project[]>(initialAdminProjects);
  const [assignedProjects, setAssignedProjects] = useState<AssignedProjectIndex[]>(
    initialAssignedProjects
  );
  const [loadingProjects, setLoadingProjects] = useState(
    Boolean(!initialProfile || (initialAdminProjects.length === 0 && initialAssignedProjects.length === 0))
  );

  // Navigation & multi-project window state
  const [activeSurface, setActiveSurface] = useState<'projects' | 'admin' | 'window'>('projects');
  const [openWindows, setOpenWindows] = useState<OpenWindowEntry[]>([]);
  const [activeWindowProjectId, setActiveWindowProjectId] = useState<string | null>(null);

  const loadUserAndProjects = useCallback(async (user: User) => {
    setProfileError(null);
    const cachedProf = getCachedProfile(user.uid);
    const cachedAdmin = cachedProf?.role === 'admin' ? getCachedAdminProjects(user.uid) : null;
    const cachedAssigned =
      cachedProf && cachedProf.role !== 'admin' ? getCachedAssignedProjects(user.uid) : null;

    if (cachedProf) {
      setProfile((prev) => prev || cachedProf);
    }
    if (cachedAdmin && cachedAdmin.length > 0) {
      setAdminProjects((prev) => (prev.length > 0 ? prev : cachedAdmin));
    }
    if (cachedAssigned && cachedAssigned.length > 0) {
      setAssignedProjects((prev) => (prev.length > 0 ? prev : cachedAssigned));
    }

    const hasWarmData = Boolean(
      cachedProf && ((cachedAdmin && cachedAdmin.length > 0) || (cachedAssigned && cachedAssigned.length > 0))
    );
    if (!hasWarmData) {
      setLoadingProjects(true);
    }

    try {
      const userProfile = await ensureUserProfile(user);
      setProfile(userProfile);

      if (userProfile.role === 'admin') {
        const all = await listAllProjectsAdmin();
        setAdminProjects(all);
        setAssignedProjects([]);
        setOpenWindows((prev) =>
          prev.map((w) => {
            const fresh = all.find((p) => p.id === w.project.id);
            return fresh ? { ...w, project: fresh } : w;
          })
        );
      } else if (userProfile.role !== 'pending') {
        const assigned = await listAssignedProjectsForUser(user.uid);
        setAssignedProjects(assigned);
        setAdminProjects([]);
        setOpenWindows((prev) =>
          prev.map((w) => {
            const fresh = assigned.find((p) => p.projectId === w.project.id);
            return fresh
              ? {
                  ...w,
                  effectiveRole: fresh.role,
                  project: {
                    ...w.project,
                    status: fresh.projectStatus,
                    coverBlobId: fresh.coverBlobId,
                  },
                }
              : w;
          })
        );
      } else {
        setAdminProjects([]);
        setAssignedProjects([]);
      }
    } catch (err) {
      if (!cachedProf) {
        setProfileError(err instanceof Error ? err.message : 'Unable to load your profile.');
      }
    } finally {
      setLoadingProjects(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        setAuthReady(true);
        await loadUserAndProjects(user);
      } else {
        clearUserSessionCache();
        setProfile(null);
        setAdminProjects([]);
        setAssignedProjects([]);
        setOpenWindows([]);
        setActiveWindowProjectId(null);
        setAuthReady(true);
      }
    });
    return unsubscribe;
  }, [loadUserAndProjects]);

  const handleRefreshProfile = async () => {
    if (!firebaseUser) return;
    await loadUserAndProjects(firebaseUser);
  };

  const handleSignOut = async () => {
    clearUserSessionCache();
    await signOut(auth);
  };

  const openProjectWindow = async (projectOrIndex: Project | AssignedProjectIndex) => {
    if (!profile || profile.role === 'pending') return;

    const projectId = 'projectId' in projectOrIndex ? projectOrIndex.projectId : projectOrIndex.id;
    const roleForProject: EffectiveRole =
      profile.role === 'admin'
        ? 'admin'
        : 'role' in projectOrIndex
          ? projectOrIndex.role
          : (profile.role as EffectiveRole);

    const existingWin = openWindows.find((w) => w.project.id === projectId);
    if (existingWin) {
      setActiveWindowProjectId(projectId);
      setActiveSurface('window');
      return;
    }

    if ('name' in projectOrIndex) {
      setOpenWindows((prev) => [...prev, { project: projectOrIndex, effectiveRole: roleForProject }]);
      setActiveWindowProjectId(projectId);
      setActiveSurface('window');
      return;
    }

    const warmProject: Project = getCachedProject(projectId) || {
      id: projectOrIndex.projectId,
      name: projectOrIndex.projectName,
      code: projectOrIndex.projectCode,
      clientName: projectOrIndex.clientName || '',
      location: projectOrIndex.location || '',
      status: projectOrIndex.projectStatus,
      coverBlobId: projectOrIndex.coverBlobId,
      createdBy: '',
    };

    setOpenWindows((prev) => [...prev, { project: warmProject, effectiveRole: roleForProject }]);
    setActiveWindowProjectId(projectId);
    setActiveSurface('window');

    getProjectById(projectId)
      .then((fresh) => {
        if (!fresh) return;
        setOpenWindows((prev) =>
          prev.map((w) => (w.project.id === projectId ? { ...w, project: fresh } : w))
        );
      })
      .catch(() => undefined);
  };

  const closeProjectWindow = (projectId: string) => {
    setOpenWindows((prev) => {
      const next = prev.filter((w) => w.project.id !== projectId);
      if (activeWindowProjectId === projectId) {
        if (next.length > 0) {
          setActiveWindowProjectId(next[next.length - 1].project.id);
          setActiveSurface('window');
        } else {
          setActiveWindowProjectId(null);
          setActiveSurface('projects');
        }
      }
      return next;
    });
  };

  if (!authReady) {
    return (
      <div className="min-h-screen whatsapp-bg flex items-center justify-center p-6">
        <p className="text-sm text-slate-700 bg-white/90 px-4 py-2 rounded-lg border border-slate-200">
          Initializing BuildDesk Portal...
        </p>
      </div>
    );
  }

  if (!firebaseUser && !profile) {
    return <LoginView />;
  }

  if (profileError) {
    return (
      <div className="min-h-screen whatsapp-bg flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h1 className="text-base font-bold text-slate-900">Unable to Load Account</h1>
          <p className="text-xs font-mono text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-3 break-words">
            {profileError}
          </p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleRefreshProfile}
              className="px-4 py-2 bg-[#008069] text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="px-4 py-2 border border-slate-200 text-slate-700 text-xs font-medium rounded-lg cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="min-h-screen whatsapp-bg flex items-center justify-center p-6">
        <p className="text-sm text-slate-700 bg-white/90 px-4 py-2 rounded-lg border border-slate-200">
          Loading your profile...
        </p>
      </div>
    );
  }

  if (profile.role === 'pending') {
    return (
      <PendingApprovalView
        profile={profile}
        onRefresh={handleRefreshProfile}
        onSignOut={handleSignOut}
      />
    );
  }

  const isAdmin = profile.role === 'admin';
  const activeWindow = openWindows.find((w) => w.project.id === activeWindowProjectId) || null;

  return (
    <div className="min-h-screen whatsapp-bg flex flex-col">
      {/* Three-Zone Top Bar */}
      <header className="bg-white/95 backdrop-blur-sm border-b border-[#d9d2c7] px-3 sm:px-6 py-3 flex items-center justify-between gap-3 sm:gap-8 shadow-xs sticky top-0 z-30">
        <button
          type="button"
          onClick={() => setActiveSurface('projects')}
          className="inline-flex items-center gap-2.5 sm:gap-3 text-base sm:text-lg font-bold tracking-tight text-slate-900 font-display whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-br from-[#008069] to-emerald-500 text-white flex items-center justify-center shadow-sm">
            <Building2 className="w-5 h-5" />
          </span>
          <span>BuildDesk</span>
        </button>

        <nav className="flex items-center gap-4 sm:gap-6 text-xs sm:text-sm font-medium text-slate-600 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveSurface('projects')}
            className={`inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 pb-1 transition-colors cursor-pointer ${
              activeSurface === 'projects'
                ? 'text-[#008069] border-b-2 border-[#008069] font-semibold'
                : 'hover:text-slate-900'
            }`}
          >
            <FolderKanban className="w-4 h-4 text-emerald-600" />
            <span>Projects</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => setActiveSurface('admin')}
              className={`inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 pb-1 transition-colors cursor-pointer ${
                activeSurface === 'admin'
                  ? 'text-[#008069] border-b-2 border-[#008069] font-semibold'
                  : 'hover:text-slate-900'
              }`}
            >
              <Settings className="w-4 h-4 text-amber-600" />
              <span>Admin</span>
            </button>
          )}

          {openWindows.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveSurface('window')}
              className={`inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 pb-1 transition-colors cursor-pointer ${
                activeSurface === 'window'
                  ? 'text-[#008069] border-b-2 border-[#008069] font-semibold'
                  : 'hover:text-slate-900'
              }`}
            >
              <FolderOpen className="w-4 h-4 text-sky-600" />
              <span>Open ({openWindows.length})</span>
            </button>
          )}
        </nav>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <PWAInstallButton variant="header" />
          <div className="hidden md:block text-right">
            <p className="text-xs font-semibold text-slate-900 leading-none">
              {profile.displayName}
            </p>
            <p className="text-xs text-slate-500 mt-1 leading-none">{ROLE_LABELS[profile.role]}</p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-4 h-4 text-rose-300" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </header>

      {/* Separate Project Windows Strip */}
      {openWindows.length > 0 && (
        <div className="bg-[#e7e1d7]/90 border-b border-[#d4cdc1] px-3 sm:px-6 py-2 flex items-center gap-2 overflow-x-auto">
          <span className="text-xs text-slate-500 whitespace-nowrap shrink-0 mr-1">
            Project Windows:
          </span>
          {openWindows.map((win) => {
            const isSelected =
              activeSurface === 'window' && win.project.id === activeWindowProjectId;
            return (
              <div
                key={win.project.id}
                className={`inline-flex items-center gap-2 pl-3 pr-2 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                  isSelected
                    ? 'bg-white border-slate-300 text-slate-900 shadow-sm'
                    : 'bg-slate-200/70 border-transparent text-slate-600 hover:bg-white hover:text-slate-900'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setActiveWindowProjectId(win.project.id);
                    setActiveSurface('window');
                  }}
                  className="inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span className="font-mono text-amber-700">{win.project.code}</span>
                  <span>{win.project.name}</span>
                </button>
                <button
                  type="button"
                  onClick={() => closeProjectWindow(win.project.id)}
                  className="p-0.5 text-slate-400 hover:text-slate-900 rounded cursor-pointer"
                  aria-label={`Close ${win.project.name} window`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      <main className="flex-1 max-w-[1380px] w-full mx-auto px-3 sm:px-6 py-4 sm:py-8">
        {activeSurface === 'admin' && isAdmin && (
          <AdminConsoleView
            currentUser={profile}
            onOpenProject={(proj) => openProjectWindow(proj)}
            onProjectsChanged={handleRefreshProfile}
          />
        )}

        {activeSurface === 'window' && activeWindow && (
          <ProjectWindow
            project={activeWindow.project}
            effectiveRole={activeWindow.effectiveRole}
            currentUser={{ uid: profile.uid, displayName: profile.displayName }}
          />
        )}

        {(activeSurface === 'projects' || (activeSurface === 'window' && !activeWindow)) && (
          <div className="space-y-6">
              <div className="bg-white/95 border border-slate-200 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4 shadow-xs">
                <div>
                  <h1 className="text-2xl font-bold text-slate-900">
                    {isAdmin ? 'All Company Projects' : 'Your Assigned Projects'}
                  </h1>
                  <p className="text-sm text-slate-600 mt-1">
                    Open any project below into its own dedicated workspace window tailored to your{' '}
                    {ROLE_LABELS[profile.role]} access.
                  </p>
                </div>

                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setActiveSurface('admin')}
                    className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#008069] text-white text-xs font-semibold rounded-lg hover:bg-[#016a57] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Settings className="w-4 h-4" />
                    Manage Projects &amp; Users
                  </button>
                )}
              </div>

            {loadingProjects ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
                Loading projects...
              </div>
            ) : isAdmin ? (
              adminProjects.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
                  <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-3">
                    <FolderOpen className="w-7 h-7" />
                  </div>
                  <p className="text-base font-semibold text-slate-900">No projects created yet</p>
                  <p className="text-sm text-slate-500 mt-1 mb-5">
                    Create your first project in the Admin Console to add BOQ, drawings, purchases,
                    expenses, and assign team members.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveSurface('admin')}
                    className="px-4 py-2 bg-[#008069] text-white text-xs font-semibold rounded-lg hover:bg-[#016a57] cursor-pointer"
                  >
                    Open Admin Console
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {adminProjects.map((proj) => (
                    <div
                      key={proj.id}
                      className="bg-white border border-[#ddd6ca] hover:border-[#008069] rounded-xl p-6 flex flex-col justify-between gap-5 transition-colors shadow-xs"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-3 mb-3">
                          <ProjectCoverThumb
                            projectId={proj.id}
                            coverBlobId={proj.coverBlobId}
                            projectName={proj.name}
                            sizeClass="w-14 h-14 rounded-2xl"
                            iconClass="w-7 h-7"
                          />
                          <div className="flex items-center gap-2 text-xs text-slate-500 pt-1">
                            <span className="font-mono font-semibold text-amber-700">{proj.code}</span>
                            <span aria-hidden="true">·</span>
                            <span className="capitalize">{proj.status.replace('_', ' ')}</span>
                          </div>
                        </div>
                        <h2 className="text-lg font-bold text-slate-900">{proj.name}</h2>
                        <p className="text-xs text-slate-500 mt-1">
                          {proj.clientName} · {proj.location}
                        </p>
                        {proj.description && (
                          <p className="text-xs text-slate-600 mt-3 line-clamp-2 leading-relaxed">
                            {proj.description}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => openProjectWindow(proj)}
                        className="w-full py-2.5 bg-[#008069] text-white text-xs font-semibold rounded-lg hover:bg-[#016a57] transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <FolderOpen className="w-5 h-5" />
                        Open Project Window
                      </button>
                    </div>
                  ))}
                </div>
              )
            ) : assignedProjects.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
                <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-3">
                  <FolderOpen className="w-7 h-7" />
                </div>
                <p className="text-base font-semibold text-slate-900">
                  No projects assigned to your account yet
                </p>
                <p className="text-sm text-slate-500 mt-1">
                  Your category is set to <strong>{ROLE_LABELS[profile.role]}</strong>. Ask the
                  Company Admin to assign you to one or more projects.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {assignedProjects.map((item) => (
                  <div
                    key={item.projectId}
                    className="bg-white border border-[#ddd6ca] hover:border-[#008069] rounded-xl p-6 flex flex-col justify-between gap-5 transition-colors shadow-xs"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3 mb-3">
                        <ProjectCoverThumb
                          projectId={item.projectId}
                          coverBlobId={item.coverBlobId}
                          projectName={item.projectName}
                          sizeClass="w-14 h-14 rounded-2xl"
                          iconClass="w-7 h-7"
                        />
                        <div className="flex items-center gap-2 text-xs text-slate-500 pt-1">
                          <span className="font-mono font-semibold text-amber-700">
                            {item.projectCode}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{ROLE_LABELS[item.role]}</span>
                        </div>
                      </div>
                      <h2 className="text-lg font-bold text-slate-900">{item.projectName}</h2>
                      <p className="text-xs text-slate-500 mt-1">
                        {[item.clientName, item.location].filter(Boolean).join(' · ')}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => openProjectWindow(item)}
                      className="w-full py-2.5 bg-[#008069] text-white text-xs font-semibold rounded-lg hover:bg-[#016a57] transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <FolderOpen className="w-5 h-5" />
                      Open Project Window
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <PortalApp />
    </ErrorBoundary>
  );
}
