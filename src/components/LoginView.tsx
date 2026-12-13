import React, { useEffect, useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import {
  Building2,
  ChevronLeft,
  ChevronRight,
  FolderKanban,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import { listWelcomeSlides } from '../services/firestoreService';
import { WelcomeSlide } from '../types';
import { getCachedWelcomeSlides } from '../utils/localCache';
import { PWAInstallButton } from './PWAInstallButton';

export const LoginView: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const [slides, setSlides] = useState<WelcomeSlide[]>(() => getCachedWelcomeSlides() || []);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    let active = true;
    listWelcomeSlides()
      .then((list) => {
        if (active && list.length > 0) {
          setSlides(list);
          setActiveIndex(0);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (slides.length <= 1) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [slides.length]);

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Sign-in could not be completed.';
      setError(message);
      setLoading(false);
    }
  };

  const activeSlide = slides.length > 0 ? slides[activeIndex % slides.length] : null;

  return (
    <div className="min-h-screen whatsapp-bg flex flex-col lg:flex-row">
      <div className="flex-1 flex flex-col justify-between p-8 lg:p-14 bg-white/95 border-b lg:border-b-0 lg:border-r border-[#d9d2c7] max-w-2xl">
        <div>
          <div className="flex items-center gap-3 text-slate-900">
            <span className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#008069] to-emerald-500 text-white flex items-center justify-center shadow-sm">
              <Building2 className="w-6 h-6" />
            </span>
            <span className="text-xl font-bold tracking-tight font-display">BuildDesk</span>
          </div>

          <div className="mt-10 lg:mt-14">
            <p className="text-xs font-medium text-amber-700 tracking-wide mb-3">
              Engineering &amp; Site Operations Portal
            </p>
            <h1 className="text-3xl lg:text-4xl font-bold text-slate-900 tracking-tight leading-tight text-balance">
              Dedicated project windows for every site and office role
            </h1>
            <p className="mt-4 text-base text-slate-600 leading-relaxed max-w-lg">
              Centralize BOQ files, drawings, variation markups, purchase approvals, daily expense
              receipts, NTG forms, handover letters, snag lists, and workshop fabrication photos
              under strict admin-assigned permissions.
            </p>
          </div>

          {slides.length > 0 && (
            <div className="mt-7 lg:hidden space-y-2.5">
              <div className="relative aspect-[16/9] rounded-2xl overflow-hidden border border-slate-200 bg-slate-900 shadow-sm">
                {activeSlide && (
                  <img
                    src={activeSlide.imageDataUrl}
                    alt={activeSlide.caption || 'BuildDesk showcase'}
                    className="w-full h-full object-cover"
                  />
                )}
                {activeSlide?.caption && (
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 to-transparent px-4 py-3 text-white text-xs font-medium">
                    {activeSlide.caption}
                  </div>
                )}
              </div>
              {slides.length > 1 && (
                <div className="grid grid-cols-3 gap-2">
                  {slides.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setActiveIndex(idx)}
                      className={`aspect-[16/10] rounded-xl overflow-hidden border-2 transition-all cursor-pointer ${
                        idx === activeIndex % slides.length
                          ? 'border-[#008069] shadow-sm'
                          : 'border-slate-200 opacity-75 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={s.imageDataUrl}
                        alt={s.caption || `Welcome pic ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="mt-8 lg:mt-10 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={loading}
              className="inline-flex items-center justify-center gap-3 px-6 py-3.5 bg-[#008069] text-white text-sm font-semibold rounded-xl hover:bg-[#006d59] transition-colors disabled:opacity-60 cursor-pointer shadow-sm"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                />
              </svg>
              {loading ? 'Signing in...' : 'Sign in with Google'}
            </button>

            <PWAInstallButton variant="login" />

            {error && (
              <p className="w-full mt-2 text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-4 py-2.5">
                {error}
              </p>
            )}
          </div>
        </div>

        <div className="mt-12 pt-8 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-6">
          <div>
            <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-900 mb-1.5">
              <span className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </span>
              <span>Admin Categorized</span>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              New signups stay pending until Admin assigns their role and projects.
            </p>
          </div>
          <div>
            <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-900 mb-1.5">
              <span className="w-9 h-9 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                <FolderKanban className="w-5 h-5" />
              </span>
              <span>Isolated Folders</span>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Separate upload sections for BOQ, drawings, NTG, snags, and receipts.
            </p>
          </div>
          <div>
            <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-900 mb-1.5">
              <span className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                <Wrench className="w-5 h-5" />
              </span>
              <span>Workshop &amp; Site Sync</span>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Foreman-only purchase OK and live workshop item photo updates.
            </p>
          </div>
        </div>
      </div>

      <div className="hidden lg:block lg:flex-1 relative bg-slate-900 overflow-hidden">
        {activeSlide ? (
          <img
            src={activeSlide.imageDataUrl}
            alt={activeSlide.caption || 'BuildDesk showcase'}
            className="w-full h-full object-cover transition-opacity duration-500"
          />
        ) : !imgFailed ? (
          <img
            src="/src/assets/images/login_site_hero_1797170719003.jpg"
            alt="Commercial structural steel and concrete construction project site"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-slate-900 via-slate-800 to-slate-950 flex items-center justify-center p-12">
            <div className="text-center text-slate-300 max-w-md">
              <Building2 className="w-12 h-12 text-amber-500 mx-auto mb-4" />
              <p className="text-lg font-semibold text-white">BuildDesk Project Control</p>
              <p className="text-sm text-slate-400 mt-2">
                Unified coordination across Site Engineers, Foremen, Office Staff, Client
                Engineers, Contractors, and Workshop Teams.
              </p>
            </div>
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/25 to-transparent flex flex-col justify-end p-10 gap-5">
          {slides.length > 0 ? (
            <>
              <div className="flex items-end justify-between gap-4">
                <div className="max-w-lg text-white">
                  <p className="text-xs font-mono text-emerald-300 mb-1.5">
                    Welcome Gallery · Photo {(activeIndex % slides.length) + 1} of {slides.length}
                  </p>
                  <p className="text-xl font-semibold leading-snug text-white">
                    {activeSlide?.caption ||
                      'Engineering & Construction Operations Managed in One Workspace'}
                  </p>
                </div>

                {slides.length > 1 && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setActiveIndex((prev) => (prev - 1 + slides.length) % slides.length)
                      }
                      className="w-10 h-10 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 flex items-center justify-center backdrop-blur-sm cursor-pointer"
                      aria-label="Previous welcome picture"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveIndex((prev) => (prev + 1) % slides.length)}
                      className="w-10 h-10 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 flex items-center justify-center backdrop-blur-sm cursor-pointer"
                      aria-label="Next welcome picture"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  </div>
                )}
              </div>

              {slides.length > 1 && (
                <div className="grid grid-cols-3 gap-3 max-w-xl">
                  {slides.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setActiveIndex(idx)}
                      className={`group relative aspect-[16/10] rounded-xl overflow-hidden border-2 transition-all cursor-pointer ${
                        idx === activeIndex % slides.length
                          ? 'border-emerald-400 shadow-lg scale-[1.02]'
                          : 'border-white/30 opacity-80 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={s.imageDataUrl}
                        alt={s.caption || `Welcome photo ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="max-w-lg text-white">
              <p className="text-xs font-mono text-amber-400 mb-2">
                Project Windows · Role Access · Daily Ledger
              </p>
              <p className="text-lg font-medium leading-snug text-slate-100">
                Every team member sees only the folders, drawings, purchase workflows, and workshop
                lists authorized for their role on each project.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
