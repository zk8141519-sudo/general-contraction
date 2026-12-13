import React, { useState } from 'react';
import { Clock, LogOut, RefreshCw, UserCheck } from 'lucide-react';
import { UserProfile } from '../types';
import { updateOwnProfileDetails } from '../services/firestoreService';

interface PendingApprovalViewProps {
  profile: UserProfile;
  onRefresh: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export const PendingApprovalView: React.FC<PendingApprovalViewProps> = ({
  profile,
  onRefresh,
  onSignOut,
}) => {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [companyTitle, setCompanyTitle] = useState(profile.companyTitle || '');
  const [phone, setPhone] = useState(profile.phone || '');
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) return;
    setSaving(true);
    setNotice(null);
    try {
      await updateOwnProfileDetails(profile.uid, displayName, companyTitle, phone);
      setNotice('Profile details updated. Admin can now see your updated information.');
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleCheckStatus = async () => {
    setChecking(true);
    setNotice(null);
    try {
      await onRefresh();
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="min-h-screen whatsapp-bg flex flex-col">
      <header className="bg-white/95 border-b border-[#d9d2c7] px-6 py-4 flex items-center justify-between gap-8">
        <span className="text-lg font-bold tracking-tight text-slate-900 font-display whitespace-nowrap shrink-0">
          BuildDesk
        </span>
        <div className="text-xs text-slate-500 hidden sm:flex items-center gap-2">
          <span>{profile.email}</span>
          <span aria-hidden="true">·</span>
          <span>Pending Admin Categorization</span>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <LogOut className="w-4 h-4 text-rose-500" />
          Sign Out
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-xl w-full bg-white border border-slate-200 rounded-xl p-8 shadow-sm">
          <div className="flex items-start gap-4 pb-6 border-b border-slate-200">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-500 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Clock className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">Account Pending Role Assignment</h1>
              <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                Your signup is complete. The Company Admin decides your category (Site Engineer,
                Foreman, Client Engineer, Office Man, Contractor, or Workshop Staff) and assigns
                your projects before workspace folders unlock.
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveDetails} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Full Name</label>
              <input
                type="text"
                required
                maxLength={120}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Requested Role / Trade Note
                </label>
                <input
                  type="text"
                  maxLength={120}
                  placeholder="e.g., Site Foreman, Client Rep"
                  value={companyTitle}
                  onChange={(e) => setCompanyTitle(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Phone Number
                </label>
                <input
                  type="text"
                  maxLength={40}
                  placeholder="+92 300 0000000"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
            </div>

            {notice && (
              <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5">
                {notice}
              </p>
            )}

            <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-60 cursor-pointer"
              >
                <UserCheck className="w-4 h-4" />
                {saving ? 'Saving...' : 'Save Info for Admin'}
              </button>

              <button
                type="button"
                onClick={handleCheckStatus}
                disabled={checking}
                className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
                {checking ? 'Checking...' : 'Check Approval Status'}
              </button>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
};
