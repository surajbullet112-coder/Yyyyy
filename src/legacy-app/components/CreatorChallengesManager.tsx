// @ts-nocheck
import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../services/api.js';
import { useToast } from './Toast.js';
import {
  Trophy,
  Plus,
  Edit3,
  Pause,
  Play,
  XCircle,
  Users,
  Video,
  Eye,
  Calendar,
  Clock,
  IndianRupee,
  CheckCircle2,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  ShieldCheck
} from 'lucide-react';

interface CreatorLite {
  id: string;
  name: string;
  username?: string;
  email: string;
  role: string;
  monetization?: {
    isEnabled?: boolean;
    monetizationStatus?: string;
  };
}

interface CreatorChallengesManagerProps {
  isAdmin: boolean;
  users: CreatorLite[];
  onWalletUpdated?: () => void;
}

const getDefaultDates = () => {
  const now = new Date();
  const later = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const toDate = (d: Date) => {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  const toTime = (d: Date) => {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  return {
    startDate: toDate(now),
    startTime: toTime(now),
    expiryDate: toDate(later),
    expiryTime: '23:59'
  };
};

const STATUS_BADGE_MAP: Record<string, string> = {
  draft: 'bg-slate-800 text-slate-300 border-slate-700',
  active: 'bg-emerald-950/80 text-emerald-300 border-emerald-500/50',
  paused: 'bg-amber-950/80 text-amber-300 border-amber-500/50',
  completed: 'bg-purple-950/80 text-purple-200 border-purple-500/50',
  expired: 'bg-rose-950/80 text-rose-300 border-rose-500/50',
  cancelled: 'bg-slate-900 text-rose-400 border-rose-500/30',
};

export const CreatorChallengesManager: React.FC<CreatorChallengesManagerProps> = ({
  isAdmin,
  users,
  onWalletUpdated
}) => {
  const { showToast } = useToast();
  const [challenges, setChallenges] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedProgressId, setExpandedProgressId] = useState<string | null>(null);

  // Form modal/panel state
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const defaults = getDefaultDates();
  const [challengeName, setChallengeName] = useState('');
  const [targetMode, setTargetMode] = useState<'all' | 'single'>('all');
  const [targetUserId, setTargetUserId] = useState('');
  const [originalVideosTarget, setOriginalVideosTarget] = useState('3');
  const [viewsPerVideoTarget, setViewsPerVideoTarget] = useState('500');
  const [totalViewsTarget, setTotalViewsTarget] = useState('2000');
  const [startDate, setStartDate] = useState(defaults.startDate);
  const [startTime, setStartTime] = useState(defaults.startTime);
  const [expiryDate, setExpiryDate] = useState(defaults.expiryDate);
  const [expiryTime, setExpiryTime] = useState(defaults.expiryTime);
  const [bonusAmount, setBonusAmount] = useState('100');
  const [status, setStatus] = useState<'draft' | 'active' | 'paused' | 'completed' | 'cancelled' | 'expired'>('active');

  const creatorOptions = users.filter(u => u.role !== 'admin');
  const monetizedCreatorOptions = creatorOptions.filter(
    u => Boolean(u.monetization?.isEnabled) || u.monetization?.monetizationStatus === 'active' || u.monetization?.monetizationStatus === 'approved'
  );

  const loadChallenges = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = isAdmin ? await api.getAdminChallenges() : await api.getMyChallenges();
      if (res?.success) {
        setChallenges(Array.isArray(res.challenges) ? res.challenges : Array.isArray(res.data) ? res.data : []);
      }
    } catch (err: any) {
      if (!silent) {
        showToast('error', 'Failed', err?.message || 'Challenges load nahi ho sake');
      }
    } finally {
      setLoading(false);
    }
  }, [isAdmin, showToast]);

  useEffect(() => {
    loadChallenges(false);
  }, [loadChallenges]);

  const resetForm = () => {
    const d = getDefaultDates();
    setEditingId(null);
    setChallengeName('');
    setTargetMode('all');
    setTargetUserId('');
    setOriginalVideosTarget('3');
    setViewsPerVideoTarget('500');
    setTotalViewsTarget('2000');
    setStartDate(d.startDate);
    setStartTime(d.startTime);
    setExpiryDate(d.expiryDate);
    setExpiryTime(d.expiryTime);
    setBonusAmount('100');
    setStatus('active');
  };

  const openCreateForm = () => {
    resetForm();
    setShowForm(true);
  };

  const openEditForm = (ch: any) => {
    setEditingId(ch.id);
    setChallengeName(ch.challengeName || '');
    setTargetMode(ch.targetMode === 'single' ? 'single' : 'all');
    setTargetUserId(ch.targetUserId || '');
    setOriginalVideosTarget(String(ch.originalVideosTarget ?? 1));
    setViewsPerVideoTarget(String(ch.viewsPerVideoTarget ?? 0));
    setTotalViewsTarget(String(ch.totalViewsTarget ?? 0));
    setStartDate(ch.startDate || defaults.startDate);
    setStartTime(ch.startTime || '00:00');
    setExpiryDate(ch.expiryDate || defaults.expiryDate);
    setExpiryTime(ch.expiryTime || '23:59');
    setBonusAmount(String(ch.bonusAmount ?? 100));
    setStatus(ch.status || 'active');
    setShowForm(true);
  };

  const handleSubmitChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || saving) return;

    const cleanName = challengeName.trim();
    if (cleanName.length < 2) {
      showToast('error', 'Invalid Name', 'Challenge Name dalein.');
      return;
    }
    if (targetMode === 'single' && !targetUserId.trim()) {
      showToast('error', 'User Required', 'Select User ID ya All Eligible Users chunein.');
      return;
    }

    const startLocal = new Date(`${startDate}T${startTime || '00:00'}:00`);
    const expiryLocal = new Date(`${expiryDate}T${expiryTime || '23:59'}:00`);
    if (Number.isNaN(startLocal.getTime()) || Number.isNaN(expiryLocal.getTime())) {
      showToast('error', 'Invalid Schedule', 'Sahi Start aur Expiry date/time dalein.');
      return;
    }
    if (expiryLocal.getTime() <= startLocal.getTime()) {
      showToast('error', 'Invalid Expiry', 'Expiry date & time Start date & time ke baad honi chahiye.');
      return;
    }

    const payload = {
      challengeName: cleanName,
      targetMode,
      targetUserId: targetMode === 'single' ? targetUserId.trim() : undefined,
      originalVideosTarget: Math.max(1, parseInt(originalVideosTarget, 10) || 1),
      viewsPerVideoTarget: Math.max(0, parseInt(viewsPerVideoTarget, 10) || 0),
      totalViewsTarget: Math.max(0, parseInt(totalViewsTarget, 10) || 0),
      startDate,
      startTime: startTime || '00:00',
      expiryDate,
      expiryTime: expiryTime || '23:59',
      startsAt: startLocal.toISOString(),
      expiresAt: expiryLocal.toISOString(),
      bonusAmount: Number(parseFloat(bonusAmount).toFixed(2)),
      status,
    };

    setSaving(true);
    try {
      const res = editingId
        ? await api.updateChallenge(editingId, payload)
        : await api.createChallenge(payload);

      if (res?.success) {
        showToast(
          'success',
          editingId ? 'Challenge Updated' : 'Challenge Created!',
          res.message || 'Creator Challenge saved successfully.'
        );
        setShowForm(false);
        resetForm();
        await loadChallenges(true);
        onWalletUpdated?.();
      } else {
        showToast('error', 'Failed', res?.error || 'Could not save challenge.');
      }
    } catch (err: any) {
      showToast('error', 'Error', err?.message || 'Challenge save failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (id: string, nextStatus: 'active' | 'paused' | 'cancelled' | 'completed') => {
    if (!isAdmin || busyId) return;
    setBusyId(id);
    try {
      const res = await api.updateChallengeStatus(id, nextStatus);
      if (res?.success) {
        showToast('success', 'Status Updated', res.message || `Challenge is now ${nextStatus.toUpperCase()}`);
        await loadChallenges(true);
        onWalletUpdated?.();
      } else {
        showToast('error', 'Failed', res?.error || 'Could not update status');
      }
    } catch (err: any) {
      showToast('error', 'Error', err?.message || 'Status update failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleVerifyMyChallenge = async (id: string) => {
    if (busyId) return;
    setBusyId(id);
    try {
      const res = await api.verifyMyChallenge(id);
      if (res?.success) {
        if (res.newlyCredited) {
          showToast('success', 'Bonus Credited!', `₹${res.creditedAmount} Creator Challenge Bonus wallet mein credit ho gaya!`);
          onWalletUpdated?.();
        } else if (res.bonusCredited) {
          showToast('success', 'Already Credited', 'Is challenge ka bonus pehle hi aapke wallet mein credit ho chuka hai.');
        } else {
          showToast('info', 'Progress Synced', 'Abhi targets complete nahi hue hain. Original videos aur valid views badhayein!');
        }
        await loadChallenges(true);
      } else {
        showToast('error', 'Verify Failed', res?.error || 'Could not verify challenge');
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="p-4 rounded-2xl bg-gradient-to-r from-purple-950/60 via-slate-900 to-indigo-950/60 border border-purple-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-purple-600/30 border border-purple-400/40 flex items-center justify-center text-purple-300">
              <Trophy className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-black text-white">
                Facebook-Style Creator Challenges &amp; Extra Bonus
              </h2>
              <p className="text-[11px] text-slate-300">
                Sirf original videos + valid views verify hote hain • Likes/Comments/Shares target nahi • Auto Wallet Credit (1x per challenge)
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-center">
          <button
            type="button"
            onClick={() => loadChallenges(false)}
            className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-300 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-cyan-400 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => (showForm ? setShowForm(false) : openCreateForm())}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-lg shadow-purple-600/25 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{showForm ? 'Close Form' : 'Create Challenge'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Admin Create / Edit Challenge Form (All 11 Required Fields) */}
      {isAdmin && showForm && (
        <form
          onSubmit={handleSubmitChallenge}
          className="p-4 sm:p-5 rounded-2xl bg-slate-950 border border-purple-500/40 space-y-4 shadow-2xl"
        >
          <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Trophy className="w-4 h-4 text-purple-400" />
              <span>{editingId ? 'Edit Creator Challenge' : 'Create New Creator Challenge'}</span>
            </h3>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {/* 1. Challenge Name */}
            <div className="sm:col-span-2">
              <label className="text-[11px] font-bold text-slate-300 uppercase block mb-1">
                1. Challenge Name *
              </label>
              <input
                type="text"
                required
                value={challengeName}
                onChange={(e) => setChallengeName(e.target.value)}
                placeholder="e.g. Weekly Original Reels ₹500 Bonus"
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-purple-500"
              />
            </div>

            {/* 11. Challenge Status */}
            <div>
              <label className="text-[11px] font-bold text-slate-300 uppercase block mb-1">
                11. Challenge Status *
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as any)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-purple-500"
              >
                <option value="draft">Draft</option>
                <option value="active">Active</option>
                <option value="completed">Completed</option>
                <option value="expired">Expired</option>
                {editingId && <option value="paused">Paused</option>}
                {editingId && <option value="cancelled">Cancelled</option>}
              </select>
            </div>

            {/* 2. Select User ID ya All Eligible Users */}
            <div className="sm:col-span-2 lg:col-span-3 p-3 rounded-xl bg-slate-900/80 border border-slate-800 space-y-2.5">
              <label className="text-[11px] font-bold text-slate-300 uppercase block">
                2. Target Creators (Select User ID ya All Eligible Users) *
              </label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setTargetMode('all')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                    targetMode === 'all'
                      ? 'bg-purple-600 text-white border-purple-400'
                      : 'bg-slate-950 text-slate-300 border-slate-700'
                  }`}
                >
                  All Monetized Users ({monetizedCreatorOptions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTargetMode('single')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                    targetMode === 'single'
                      ? 'bg-indigo-600 text-white border-indigo-400'
                      : 'bg-slate-950 text-slate-300 border-slate-700'
                  }`}
                >
                  Select Specific User ID
                </button>
              </div>
              <p className="text-[11px] text-emerald-300/90">
                Rule: Masti Video App par Challenge &amp; Bonus sirf unhi users ko milega jinka <strong>Monetize ON</strong> hai.
              </p>

              {targetMode === 'single' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <select
                    value={targetUserId}
                    onChange={(e) => setTargetUserId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-indigo-500"
                  >
                    <option value="">-- Creator Select Karein --</option>
                    {creatorOptions.map(u => {
                      const monOn = Boolean(u.monetization?.isEnabled) || u.monetization?.monetizationStatus === 'active' || u.monetization?.monetizationStatus === 'approved';
                      return (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.id}) [{monOn ? 'Monetize ON' : 'Monetize OFF'}]
                        </option>
                      );
                    })}
                  </select>
                  <input
                    type="text"
                    value={targetUserId}
                    onChange={(e) => setTargetUserId(e.target.value)}
                    placeholder="Ya direct User ID / Firebase UID / Email dalein"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-mono text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>
              )}
            </div>

            {/* 3. Original Videos Upload Target */}
            <div>
              <label className="text-[11px] font-bold text-slate-300 uppercase block mb-1">
                3. Original Videos Target *
              </label>
              <input
                type="number"
                min="1"
                required
                value={originalVideosTarget}
                onChange={(e) => setOriginalVideosTarget(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono text-white focus:outline-none focus:border-purple-500"
              />
            </div>

            {/* 4. Views Per Video Target */}
            <div>
              <label className="text-[11px] font-bold text-slate-300 uppercase block mb-1">
                4. Views Per Video Target *
              </label>
              <input
                type="number"
                min="0"
                required
                value={viewsPerVideoTarget}
                onChange={(e) => setViewsPerVideoTarget(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono text-white focus:outline-none focus:border-purple-500"
              />
            </div>

            {/* 5. Total Views Target */}
            <div>
              <label className="text-[11px] font-bold text-slate-300 uppercase block mb-1">
                5. Total Views Target *
              </label>
              <input
                type="number"
                min="0"
                required
                value={totalViewsTarget}
                onChange={(e) => setTotalViewsTarget(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono text-white focus:outline-none focus:border-purple-500"
              />
            </div>

            {/* 6. Challenge Start Date */}
            <div>
              <label className="text-[11px] font-bold text-slate-300 uppercase block mb-1">
                6. Challenge Start Date *
              </label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono text-white focus:outline-none focus:border-purple-500"
              />
            </div>

            {/* 7. Challenge Start Time */}
            <div>
              <label className="text-[11px] font-bold text-slate-300 uppercase block mb-1">
                7. Challenge Start Time *
              </label>
              <input
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono text-white focus:outline-none focus:border-purple-500"
              />
            </div>

            {/* 10. Extra Bonus Amount (₹) */}
            <div>
              <label className="text-[11px] font-bold text-emerald-300 uppercase block mb-1">
                10. Extra Bonus Amount (₹) *
              </label>
              <input
                type="number"
                min="1"
                step="0.01"
                required
                value={bonusAmount}
                onChange={(e) => setBonusAmount(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-emerald-500/40 text-xs font-mono font-bold text-emerald-300 focus:outline-none focus:border-emerald-400"
              />
            </div>

            {/* 8. Challenge Expiry Date */}
            <div>
              <label className="text-[11px] font-bold text-slate-300 uppercase block mb-1">
                8. Challenge Expiry Date *
              </label>
              <input
                type="date"
                required
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono text-white focus:outline-none focus:border-purple-500"
              />
            </div>

            {/* 9. Challenge Expiry Time */}
            <div>
              <label className="text-[11px] font-bold text-slate-300 uppercase block mb-1">
                9. Challenge Expiry Time *
              </label>
              <input
                type="time"
                required
                value={expiryTime}
                onChange={(e) => setExpiryTime(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono text-white focus:outline-none focus:border-purple-500"
              />
            </div>
          </div>

          <div className="p-2.5 rounded-xl bg-indigo-950/30 border border-indigo-500/25 text-[11px] text-indigo-200 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
            <span>
              Rule Enforcement: Sirf challenge start hone ke baad upload kiye gaye <strong>Original Videos</strong> aur unke valid views (before expiry) hi count honge. Likes/Comments/Shares required nahi hain. Complete hone par ₹{Number(bonusAmount || 0).toFixed(2)} automatic &amp; 1-time wallet mein credit hoga.
            </span>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving...' : editingId ? 'Save Challenge Changes' : 'Publish Challenge'}
            </button>
          </div>
        </form>
      )}

      {/* Challenges List */}
      {loading ? (
        <div className="p-6 rounded-2xl bg-slate-950 border border-slate-800 text-center text-xs text-slate-400">
          Loading Creator Challenges...
        </div>
      ) : challenges.length === 0 ? (
        <div className="p-6 rounded-2xl bg-slate-950 border border-dashed border-slate-800 text-center space-y-2">
          <Trophy className="w-8 h-8 text-purple-400/70 mx-auto" />
          <p className="text-xs font-bold text-slate-300">
            {isAdmin ? 'Abhi koi Creator Challenge create nahi hua hai.' : 'Abhi aapke liye koi active Creator Challenge nahi hai.'}
          </p>
          {isAdmin && (
            <p className="text-[11px] text-slate-500">
              &ldquo;Create Challenge&rdquo; par click karke original video + view targets aur ₹ Extra Bonus set karein.
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {challenges.map((ch) => {
            const isExpanded = expandedProgressId === ch.id;
            const badgeStyle = STATUS_BADGE_MAP[ch.status] || STATUS_BADGE_MAP.draft;
            const userProgList = Array.isArray(ch.userProgress) ? ch.userProgress : [];
            const myProg = ch.progress;

            return (
              <div
                key={ch.id}
                className="p-4 rounded-2xl bg-slate-950/90 border border-slate-800 space-y-3 shadow-lg"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-black text-white">{ch.challengeName}</span>
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border ${badgeStyle}`}>
                        {ch.status}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-emerald-950/80 text-emerald-300 border border-emerald-500/40">
                        +₹{Number(ch.bonusAmount || 0).toFixed(2)} Bonus
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3.5 h-3.5 text-indigo-400" />
                        <span>
                          {ch.targetMode === 'single'
                            ? `User: ${ch.targetUserName || ch.targetUserId}`
                            : 'All Monetized Users (Monetize ON Only)'}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Video className="w-3.5 h-3.5 text-purple-400" />
                        <span>{ch.originalVideosTarget} Original Videos</span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Eye className="w-3.5 h-3.5 text-cyan-400" />
                        <span>{ch.viewsPerVideoTarget}+ Views/Video • {ch.totalViewsTarget}+ Total Views</span>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-[10px] font-mono text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-emerald-400" />
                        Start: {ch.startDate} {ch.startTime}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3 text-rose-400" />
                        Expiry: {ch.expiryDate} {ch.expiryTime}
                      </span>
                    </div>
                  </div>

                  {/* Admin Controls OR Creator Verify */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {isAdmin ? (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditForm(ch)}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-200 flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Edit</span>
                        </button>

                        {ch.status === 'active' && (
                          <button
                            type="button"
                            disabled={busyId === ch.id}
                            onClick={() => handleStatusChange(ch.id, 'paused')}
                            className="px-2.5 py-1.5 rounded-lg bg-amber-950/70 hover:bg-amber-900/80 border border-amber-500/40 text-[11px] font-bold text-amber-200 flex items-center gap-1 cursor-pointer"
                          >
                            <Pause className="w-3 h-3" />
                            <span>Pause</span>
                          </button>
                        )}

                        {(ch.status === 'paused' || ch.status === 'draft') && (
                          <button
                            type="button"
                            disabled={busyId === ch.id}
                            onClick={() => handleStatusChange(ch.id, 'active')}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-950/70 hover:bg-emerald-900/80 border border-emerald-500/40 text-[11px] font-bold text-emerald-200 flex items-center gap-1 cursor-pointer"
                          >
                            <Play className="w-3 h-3" />
                            <span>{ch.status === 'draft' ? 'Activate' : 'Resume'}</span>
                          </button>
                        )}

                        {ch.status !== 'cancelled' && ch.status !== 'completed' && ch.status !== 'expired' && (
                          <button
                            type="button"
                            disabled={busyId === ch.id}
                            onClick={() => handleStatusChange(ch.id, 'cancelled')}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/40 text-[11px] font-bold text-rose-200 flex items-center gap-1 cursor-pointer"
                          >
                            <XCircle className="w-3 h-3" />
                            <span>Cancel</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => setExpandedProgressId(isExpanded ? null : ch.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-indigo-950/80 hover:bg-indigo-900 border border-indigo-500/40 text-[11px] font-bold text-indigo-200 flex items-center gap-1 cursor-pointer"
                        >
                          <span>Progress ({ch.completedUsersCount ?? 0}/{ch.targetedUsersCount ?? userProgList.length})</span>
                          {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === ch.id}
                        onClick={() => handleVerifyMyChallenge(ch.id)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{myProg?.bonusCredited ? 'Bonus Credited' : 'Sync / Verify'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Admin User-wise Progress Table */}
                {isAdmin && isExpanded && (
                  <div className="pt-3 border-t border-slate-800 space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span className="font-bold uppercase tracking-wider text-indigo-300">
                        User-Wise Live Progress &amp; Verification
                      </span>
                      <span className="font-mono text-emerald-400">
                        Total Bonus Paid: ₹{Number(ch.totalBonusPaid || 0).toFixed(2)}
                      </span>
                    </div>

                    {userProgList.length === 0 ? (
                      <p className="text-xs text-slate-500 py-2">Koi targeted creator progress abhi record nahi hui.</p>
                    ) : (
                      <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                        {userProgList.map((up: any) => (
                          <div
                            key={`${ch.id}-${up.userId}`}
                            className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-white truncate">{up.userName || up.userId}</span>
                                <span className="text-[10px] font-mono text-slate-400">{up.userId}</span>
                                {up.bonusCredited ? (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                                    ✓ Credited ₹{Number(up.creditedAmount || ch.bonusAmount).toFixed(2)}
                                  </span>
                                ) : up.isEligible ? (
                                  <span className="px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 text-[10px] font-bold">
                                    Eligible
                                  </span>
                                ) : (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 text-[10px]">
                                    In Progress
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-300 mt-1 flex flex-wrap gap-3 font-mono">
                                <span>Original Videos: {up.originalVideosCount}/{ch.originalVideosTarget}</span>
                                <span>Per-Video Target Met: {up.qualifyingVideosCount}/{ch.originalVideosTarget}</span>
                                <span>Total Valid Views: {up.totalValidViews}/{ch.totalViewsTarget}</span>
                              </div>
                            </div>
                            {up.walletTransactionId && (
                              <span className="text-[10px] font-mono text-purple-300 bg-purple-950/60 px-2 py-1 rounded border border-purple-500/30 shrink-0">
                                TX: {up.walletTransactionId}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Non-admin Creator Own Progress Panel */}
                {!isAdmin && myProg && (
                  <div className="pt-3 border-t border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
                      <span className="text-[10px] text-slate-400 block">Original Videos</span>
                      <span className="font-mono font-bold text-white">
                        {myProg.originalVideosCount} / {ch.originalVideosTarget}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
                      <span className="text-[10px] text-slate-400 block">
                        Videos ≥ {ch.viewsPerVideoTarget} Views
                      </span>
                      <span className="font-mono font-bold text-cyan-300">
                        {myProg.qualifyingVideosCount} / {ch.originalVideosTarget}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
                      <span className="text-[10px] text-slate-400 block">Total Valid Views</span>
                      <span className="font-mono font-bold text-emerald-300">
                        {myProg.totalValidViews} / {ch.totalViewsTarget}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
