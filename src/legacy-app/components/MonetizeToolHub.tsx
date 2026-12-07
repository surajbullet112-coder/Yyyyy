// @ts-nocheck
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../services/api.js';
import { useAuth } from '../context/AuthContext.js';
import { useToast } from './Toast.js';
import { UserMonetizationCard } from './UserMonetizationCard.js';
import { CreatorChallengesManager } from './CreatorChallengesManager.js';
import { MonetizationData } from '../types.js';
import {
  IndianRupee,
  Zap,
  RefreshCw,
  Users,
  DollarSign,
  ShieldCheck,
  Gift,
  Search,
  Power,
  Film,
  SlidersHorizontal,
  Check,
  CheckCircle2,
  X,
  Shield,
  BadgeCheck,
  Edit3
} from 'lucide-react';

interface CreatorUserItem {
  id: string;
  name: string;
  username?: string;
  email: string;
  role: 'admin' | 'user';
  avatarUrl?: string;
  createdAt: string;
  totalUploads: number;
  isVerified?: boolean;
  monetization?: MonetizationData;
}

interface MonetizeToolHubProps {
  onOpenAuth?: (mode?: 'login' | 'register') => void;
}

export const MonetizeToolHub: React.FC<MonetizeToolHubProps> = ({ onOpenAuth }) => {
  const { isAuthenticated, isAdmin } = useAuth();
  const { showToast } = useToast();

  const [users, setUsers] = useState<CreatorUserItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  // Global creator monetization toggle from AdMob/Monetization master config
  const [admobConfig, setAdmobConfig] = useState<any>({ isMonetizationEnabled: true });
  const [togglingGlobal, setTogglingGlobal] = useState(false);

  // Mode sub-tabs: Monetize | Verified | Challenge Bonus
  const [sectionMode, setSectionMode] = useState<'monetize' | 'verified' | 'challenge'>('monetize');
  const [statusFilter, setStatusFilter] = useState<'all' | 'on' | 'off'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  // Reel Pay Reward (Views -> ₹ Amount) bulk/selected configurator
  const [rewardViewsInput, setRewardViewsInput] = useState<string>('1000');
  const [rewardAmountInput, setRewardAmountInput] = useState<string>('1');
  const [applyingRate, setApplyingRate] = useState(false);
  const [showRateEditor, setShowRateEditor] = useState(false);

  // Challenge Bonus state
  const [bonusAmount, setBonusAmount] = useState<string>('50');
  const [bonusTitle, setBonusTitle] = useState<string>('Creator Challenge Bonus');
  const [sendingBonus, setSendingBonus] = useState(false);

  // Detailed user modal (UserMonetizationCard)
  const [selectedDetailUser, setSelectedDetailUser] = useState<CreatorUserItem | null>(null);

  const isUserMonetized = (u: CreatorUserItem): boolean => {
    const status = u.monetization?.monetizationStatus;
    return Boolean(u.monetization?.isEnabled === true || status === 'active' || status === 'approved');
  };

  const loadData = useCallback(async (showFeedback = false) => {
    if (!isAuthenticated) {
      setUsers([]);
      setLoading(false);
      return;
    }
    if (showFeedback) setSyncing(true);
    else setLoading(true);

    try {
      const [consoleRes, admobRes] = await Promise.all([
        isAdmin ? api.getAdminOverview() : api.getMyConsoleData(),
        api.getAdMobConfig().catch(() => ({ success: false }))
      ]);

      const loadedUsers: CreatorUserItem[] =
        consoleRes?.success && consoleRes.data && Array.isArray(consoleRes.data.users)
          ? consoleRes.data.users
          : [];
      if (consoleRes?.success && consoleRes.data) {
        setUsers(loadedUsers);
      }
      if (admobRes && (admobRes.success || admobRes.data)) {
        const cfg = admobRes.data || admobRes;
        setAdmobConfig(cfg);
        if (cfg.rewardViewsTarget) {
          setRewardViewsInput(String(cfg.rewardViewsTarget));
        } else if (loadedUsers[0]?.monetization?.rewardViewsTarget) {
          setRewardViewsInput(String(loadedUsers[0].monetization.rewardViewsTarget));
        }
        if (cfg.rewardAmount !== undefined && cfg.rewardAmount !== null) {
          setRewardAmountInput(String(cfg.rewardAmount));
        } else if (loadedUsers[0]?.monetization?.rewardAmount !== undefined) {
          setRewardAmountInput(String(loadedUsers[0].monetization.rewardAmount));
        }
      } else if (loadedUsers[0]?.monetization) {
        if (loadedUsers[0].monetization.rewardViewsTarget) {
          setRewardViewsInput(String(loadedUsers[0].monetization.rewardViewsTarget));
        }
        if (loadedUsers[0].monetization.rewardAmount !== undefined) {
          setRewardAmountInput(String(loadedUsers[0].monetization.rewardAmount));
        }
      }
      if (showFeedback) {
        showToast('success', 'Synced', 'Monetize & Creator list synced successfully.');
      }
    } catch (err: any) {
      if (showFeedback) {
        showToast('error', 'Sync Failed', err?.message || 'Could not load creators');
      }
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  }, [isAuthenticated, isAdmin, showToast]);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  // Summary counts
  const counts = useMemo(() => {
    const total = users.length;
    const monetizeOn = users.filter(isUserMonetized).length;
    const monetizeOff = total - monetizeOn;
    const verified = users.filter(u => Boolean(u.isVerified)).length;
    const unverified = total - verified;
    return { total, monetizeOn, monetizeOff, verified, unverified };
  }, [users]);

  // Filtered user list
  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter(u => {
      if (q) {
        const hay = [u.name, u.id, u.username || '', u.email].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (sectionMode === 'monetize') {
        const on = isUserMonetized(u);
        if (statusFilter === 'on' && !on) return false;
        if (statusFilter === 'off' && on) return false;
      } else if (sectionMode === 'verified') {
        const ver = Boolean(u.isVerified);
        if (statusFilter === 'on' && !ver) return false;
        if (statusFilter === 'off' && ver) return false;
      }
      return true;
    });
  }, [users, searchQuery, sectionMode, statusFilter]);

  const allFilteredSelected =
    filteredUsers.length > 0 && filteredUsers.every(u => selectedIds.includes(u.id));

  const toggleSelectAll = () => {
    if (allFilteredSelected) {
      const filteredSet = new Set(filteredUsers.map(u => u.id));
      setSelectedIds(prev => prev.filter(id => !filteredSet.has(id)));
    } else {
      const merged = new Set([...selectedIds, ...filteredUsers.map(u => u.id)]);
      setSelectedIds(Array.from(merged));
    }
  };

  const toggleSelectUser = (userId: string) => {
    setSelectedIds(prev =>
      prev.includes(userId) ? prev.filter(id => id !== userId) : [...prev, userId]
    );
  };

  const handleToggleGlobalMonetization = async () => {
    if (!isAdmin || togglingGlobal) return;
    setTogglingGlobal(true);
    try {
      const nextVal = !admobConfig?.isMonetizationEnabled;
      const nextPayload = { ...admobConfig, isMonetizationEnabled: nextVal };
      const res = await api.updateAdMobConfig(nextPayload);
      if (res?.success) {
        setAdmobConfig(res.data || nextPayload);
        showToast(
          'success',
          `Global Monetization ${nextVal ? 'ON' : 'OFF'}`,
          nextVal
            ? 'Creator Monetization engine is now ON globally.'
            : 'Creator Monetization engine is now OFF globally.'
        );
      } else {
        showToast('error', 'Failed', res?.error || 'Could not update global setting');
      }
    } catch (err: any) {
      showToast('error', 'Error', err?.message || 'Failed to update global setting');
    } finally {
      setTogglingGlobal(false);
    }
  };

  const handleToggleUserVerify = async (u: CreatorUserItem, forceVerify?: boolean) => {
    if (!isAdmin || busyUserId === u.id) return;
    const nextVal = forceVerify !== undefined ? forceVerify : !u.isVerified;
    setBusyUserId(u.id);
    try {
      const res = await api.updateUserVerification(u.id, nextVal);
      if (res?.success) {
        setUsers(prev => prev.map(item => (item.id === u.id ? { ...item, isVerified: nextVal } : item)));
        if (selectedDetailUser?.id === u.id) {
          setSelectedDetailUser(prev => (prev ? { ...prev, isVerified: nextVal } : null));
        }
        showToast(
          'success',
          nextVal ? 'User Verified' : 'Verification Removed',
          `${u.name} blue tick is now ${nextVal ? 'ON' : 'OFF'}.`
        );
      } else {
        showToast('error', 'Failed', res?.error || 'Could not update verification');
      }
    } catch (err: any) {
      showToast('error', 'Error', err?.message || 'Failed to update verification');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleToggleUserMonetize = async (u: CreatorUserItem, forceEnable?: boolean) => {
    if (!isAdmin || busyUserId === u.id) return;
    const current = isUserMonetized(u);
    const nextVal = forceEnable !== undefined ? forceEnable : !current;
    setBusyUserId(u.id);
    try {
      const res = await api.updateMonetizationControl(u.id, {
        isEnabled: nextVal,
        monetizationStatus: nextVal ? 'active' : 'disabled'
      });
      if (res?.success && res.data) {
        setUsers(prev => prev.map(item => (item.id === u.id ? { ...item, monetization: res.data } : item)));
        if (selectedDetailUser?.id === u.id) {
          setSelectedDetailUser(prev => (prev ? { ...prev, monetization: res.data } : null));
        }
        showToast(
          'success',
          nextVal ? 'Monetize ON' : 'Monetize OFF',
          `${u.name} monetization is now ${nextVal ? 'ON' : 'OFF'}.`
        );
      } else {
        showToast('error', 'Update Failed', res?.error || 'Could not update user monetization');
      }
    } catch (err: any) {
      showToast('error', 'Error', err?.message || 'Failed to update user monetization');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleBulkMonetize = async (enable: boolean) => {
    if (!isAdmin || bulkBusy) return;
    const isUnfilteredAll = selectedIds.length === 0 && !searchQuery.trim() && statusFilter === 'all';
    const targets = selectedIds.length > 0 ? users.filter(u => selectedIds.includes(u.id)) : filteredUsers;
    if (targets.length === 0 && !isUnfilteredAll) {
      showToast('error', 'No Users', 'Koi user select nahi hai.');
      return;
    }
    setBulkBusy(true);
    try {
      const res = await api.bulkUpdateMonetization({
        ...(targets.length > 0 ? { userIds: targets.map(u => u.id) } : { applyToAll: true }),
        applyGlobalDefault: isUnfilteredAll,
        isEnabled: enable,
        monetizationStatus: enable ? 'active' : 'disabled'
      });
      if (res?.success && Array.isArray(res.users)) {
        const updatedMap = new Map<string, MonetizationData>();
        res.users.forEach((item: any) => {
          if (item?.id && item?.monetization) updatedMap.set(item.id, item.monetization);
        });
        setUsers(prev =>
          prev.map(u => (updatedMap.has(u.id) ? { ...u, monetization: updatedMap.get(u.id) } : u))
        );
        showToast(
          'success',
          enable ? 'Monetize ON' : 'Monetize OFF',
          `${res.updatedCount ?? updatedMap.size} user(s) ka Monetize ${enable ? 'ON' : 'OFF'} ho gaya.`
        );
      } else {
        showToast('error', 'Update Failed', res?.error || 'Could not bulk update monetization');
      }
    } catch (err: any) {
      showToast('error', 'Error', err?.message || 'Could not bulk update monetization');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleApplyReelPayRate = async () => {
    if (!isAdmin || applyingRate) return;
    const viewsTarget = Math.floor(Number(rewardViewsInput));
    const amt = Number(rewardAmountInput);
    if (!Number.isFinite(viewsTarget) || viewsTarget < 1) {
      showToast('error', 'Invalid Views', 'Views target kam se kam 1 hona chahiye.');
      return;
    }
    if (!Number.isFinite(amt) || amt < 0) {
      showToast('error', 'Invalid Amount', 'Sahi ₹ amount dalein (0 ya usse zyada).');
      return;
    }
    const isUnfilteredAll = selectedIds.length === 0 && !searchQuery.trim() && statusFilter === 'all';
    const targets = selectedIds.length > 0 ? users.filter(u => selectedIds.includes(u.id)) : filteredUsers;
    if (targets.length === 0 && !isUnfilteredAll) {
      showToast('error', 'No Users', 'Koi user select nahi hai.');
      return;
    }

    setApplyingRate(true);
    try {
      const res = await api.bulkUpdateMonetization({
        ...(targets.length > 0 ? { userIds: targets.map(u => u.id) } : { applyToAll: true }),
        applyGlobalDefault: isUnfilteredAll,
        rewardViewsTarget: viewsTarget,
        rewardAmount: Number(amt.toFixed(4)),
      });
      if (res?.success && Array.isArray(res.users)) {
        const updatedMap = new Map<string, MonetizationData>();
        res.users.forEach((item: any) => {
          if (item?.id && item?.monetization) updatedMap.set(item.id, item.monetization);
        });
        setUsers(prev =>
          prev.map(u => (updatedMap.has(u.id) ? { ...u, monetization: updatedMap.get(u.id) } : u))
        );
        if (selectedDetailUser && updatedMap.has(selectedDetailUser.id)) {
          setSelectedDetailUser(prev =>
            prev ? { ...prev, monetization: updatedMap.get(prev.id) } : null
          );
        }
        if (isUnfilteredAll) {
          setAdmobConfig((prev: any) => ({
            ...(prev || {}),
            rewardViewsTarget: viewsTarget,
            rewardAmount: Number(amt.toFixed(4)),
          }));
        }
        setShowRateEditor(false);
        showToast(
          'success',
          'Reel Pay Rate Saved!',
          `${res.updatedCount ?? updatedMap.size} user(s) ke liye har ${viewsTarget.toLocaleString()} views par ₹${amt.toFixed(2)} set ho gaya!`
        );
      } else {
        showToast('error', 'Failed', res?.error || 'Could not update Reel Pay Reward rate');
      }
    } catch (err: any) {
      showToast('error', 'Error', err?.message || 'Failed to update Reel Pay Reward rate');
    } finally {
      setApplyingRate(false);
    }
  };

  const handleBulkVerify = async (enable: boolean) => {
    if (!isAdmin || bulkBusy) return;
    const targets = selectedIds.length > 0 ? users.filter(u => selectedIds.includes(u.id)) : filteredUsers;
    if (targets.length === 0) {
      showToast('error', 'No Users', 'Koi user select nahi hai.');
      return;
    }
    setBulkBusy(true);
    try {
      const results = await Promise.all(
        targets.map(u => api.updateUserVerification(u.id, enable).catch(() => null))
      );
      const okIds = new Set(targets.filter((_, idx) => results[idx]?.success).map(u => u.id));
      setUsers(prev => prev.map(u => (okIds.has(u.id) ? { ...u, isVerified: enable } : u)));
      showToast(
        'success',
        enable ? 'Verified ON' : 'Verified OFF',
        `${okIds.size} user(s) ka Verified ${enable ? 'ON' : 'OFF'} ho gaya.`
      );
    } finally {
      setBulkBusy(false);
    }
  };

  const handleSendChallengeBonus = async (targetUsers: CreatorUserItem[], customAmt?: number) => {
    if (!isAdmin || sendingBonus) return;
    const amt = customAmt !== undefined ? customAmt : parseFloat(bonusAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      showToast('error', 'Invalid Amount', 'Sahi bonus amount (₹) dalein.');
      return;
    }
    const monetizedTargets = targetUsers.filter(isUserMonetized);
    if (monetizedTargets.length === 0) {
      showToast('error', 'Monetize OFF', 'Challenge Bonus sirf unhi creators ko mil sakta hai jinka Monetize ON hai.');
      return;
    }

    setSendingBonus(true);
    try {
      let successCount = 0;
      const updatedMap = new Map<string, MonetizationData>();

      for (const u of monetizedTargets) {
        const currWallet = Number(u.monetization?.walletBalance ?? 0);
        const currTotal = Number(u.monetization?.totalEarnings ?? 0);
        const res = await api.updateMonetizationControl(u.id, {
          walletBalance: Number((currWallet + amt).toFixed(2)),
          totalEarnings: Number((currTotal + amt).toFixed(2))
        });
        if (res?.success && res.data) {
          successCount += 1;
          updatedMap.set(u.id, res.data);
        }
      }

      if (successCount > 0) {
        setUsers(prev =>
          prev.map(u => (updatedMap.has(u.id) ? { ...u, monetization: updatedMap.get(u.id) } : u))
        );
        showToast(
          'success',
          `+₹${amt} Challenge Bonus Sent!`,
          `${bonusTitle || 'Challenge Bonus'} ${successCount} monetized creator(s) ki Total Earnings mein add ho gaya.`
        );
      } else {
        showToast('error', 'Failed', 'Challenge bonus credit nahi ho saka.');
      }
    } catch (err: any) {
      showToast('error', 'Error', err?.message || 'Failed to send challenge bonus');
    } finally {
      setSendingBonus(false);
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="max-w-xl mx-auto p-6 sm:p-8 bg-slate-900 border border-emerald-500/30 rounded-3xl text-center space-y-5 shadow-2xl mt-4">
        <div className="w-16 h-16 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center mx-auto text-emerald-400">
          <IndianRupee className="w-8 h-8" />
        </div>
        <div>
          <span className="px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-bold uppercase tracking-wider">
            Sign In Required
          </span>
          <h3 className="text-xl sm:text-2xl font-black text-white mt-3">
            Monetize &amp; Creator Management
          </h3>
          <p className="text-xs sm:text-sm text-slate-400 mt-2">
            Creators ki monetization, verified badge aur challenge bonus manage karne ke liye Gmail se sign in karein.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onOpenAuth?.('login')}
          className="w-full py-3 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition-all cursor-pointer"
        >
          Sign In with Gmail
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header Row */}
      <div className="space-y-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-white flex items-center gap-2 tracking-tight">
            <IndianRupee className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-400 shrink-0" />
            <span>Monetize &amp; Creator Management</span>
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-1 font-medium">
            <span>
              Total: <strong className="text-white">{counts.total}</strong>
            </span>
            <span>•</span>
            <span>
              Monetize ON: <strong className="text-emerald-400">{counts.monetizeOn}</strong>
            </span>
            <span>•</span>
            <span>
              OFF: <strong className="text-rose-400">{counts.monetizeOff}</strong>
            </span>
            <span>•</span>
            <span>
              Verified: <strong className="text-sky-400">{counts.verified}</strong>
            </span>
          </div>
        </div>

        {/* Action Buttons Row */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={!isAdmin || togglingGlobal}
            onClick={handleToggleGlobalMonetization}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold border transition-all cursor-pointer disabled:opacity-60 ${
              admobConfig?.isMonetizationEnabled
                ? 'bg-indigo-950/60 hover:bg-indigo-900/70 text-indigo-200 border-indigo-500/40'
                : 'bg-rose-950/60 hover:bg-rose-900/70 text-rose-200 border-rose-500/40'
            }`}
          >
            <Zap className="w-3.5 h-3.5 text-amber-400" />
            <span>Global: {admobConfig?.isMonetizationEnabled ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            disabled={syncing}
            onClick={() => loadData(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white text-xs font-bold shadow-lg shadow-indigo-600/25 transition-all cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Syncing...' : 'Sync'}</span>
          </button>
        </div>
      </div>

      {/* 3 Summary KPI Cards */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
        <div className="p-3 sm:p-5 rounded-2xl bg-gradient-to-b from-purple-950/40 via-slate-900/90 to-slate-950 border border-purple-500/35 text-center space-y-1.5 shadow-lg">
          <div className="w-9 h-9 rounded-xl bg-purple-500/15 text-purple-400 flex items-center justify-center mx-auto">
            <Users className="w-5 h-5" />
          </div>
          <p className="text-[11px] sm:text-xs font-medium text-slate-300">Total Users</p>
          <p className="text-xl sm:text-2xl font-black text-white font-mono">{counts.total}</p>
        </div>

        <div className="p-3 sm:p-5 rounded-2xl bg-gradient-to-b from-emerald-950/40 via-slate-900/90 to-slate-950 border border-emerald-500/35 text-center space-y-1.5 shadow-lg">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center mx-auto">
            <DollarSign className="w-5 h-5" />
          </div>
          <p className="text-[11px] sm:text-xs font-medium text-slate-300">Monetize Users</p>
          <p className="text-xl sm:text-2xl font-black text-white font-mono">{counts.monetizeOn}</p>
        </div>

        <div className="p-3 sm:p-5 rounded-2xl bg-gradient-to-b from-sky-950/30 via-slate-900/90 to-slate-950 border border-slate-700/80 text-center space-y-1.5 shadow-lg">
          <div className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-400 flex items-center justify-center mx-auto">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <p className="text-[11px] sm:text-xs font-medium text-slate-300">Verified Users</p>
          <p className="text-xl sm:text-2xl font-black text-white font-mono">{counts.verified}</p>
        </div>
      </div>

      {/* Mode Switcher, Search & Bulk Actions Card */}
      <div className="p-3.5 sm:p-5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-3.5 shadow-xl">
        {/* Top Sub-Tabs: Monetize | Verified | Challenge Bonus */}
        <div className="p-2 rounded-2xl bg-slate-950/80 border border-slate-800/80 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setSectionMode('monetize');
              setStatusFilter('all');
            }}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              sectionMode === 'monetize'
                ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/25'
                : 'text-slate-300 hover:bg-slate-900'
            }`}
          >
            <IndianRupee className="w-3.5 h-3.5" />
            <span>Monetize</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-extrabold ${
                sectionMode === 'monetize' ? 'bg-emerald-950/60 text-emerald-200' : 'bg-slate-800 text-slate-300'
              }`}
            >
              {counts.monetizeOn}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSectionMode('verified');
              setStatusFilter('all');
            }}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              sectionMode === 'verified'
                ? 'bg-sky-600 text-white shadow-md shadow-sky-600/25'
                : 'text-slate-300 hover:bg-slate-900'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            <span>Verified</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-extrabold ${
                sectionMode === 'verified' ? 'bg-sky-950/60 text-sky-200' : 'bg-sky-500/20 text-sky-300'
              }`}
            >
              {counts.verified}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSectionMode('challenge');
              setStatusFilter('all');
            }}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              sectionMode === 'challenge'
                ? 'bg-purple-600 text-white shadow-md shadow-purple-600/25'
                : 'text-slate-300 hover:bg-slate-900'
            }`}
          >
            <Gift className="w-3.5 h-3.5 text-purple-300" />
            <span>Challenge Bonus</span>
          </button>
        </div>

        {/* Search Bar */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search user name, ID, @username, email..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
          />
        </div>

        {/* Challenge Bonus Controls when Challenge Bonus tab active */}
        {sectionMode === 'challenge' ? (
          <div className="space-y-4">
            <CreatorChallengesManager
              isAdmin={isAdmin}
              users={users}
              onWalletUpdated={() => loadData(false)}
            />
            <div className="p-3.5 rounded-xl bg-purple-950/25 border border-purple-500/30 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-purple-200">
                  <Gift className="w-4 h-4 text-purple-400" />
                  <span>Quick Direct Bonus Credit (Manual Override)</span>
                </div>
              <button
                type="button"
                onClick={toggleSelectAll}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-950 border border-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                <span
                  className={`w-3.5 h-3.5 rounded border flex items-center justify-center ${
                    allFilteredSelected ? 'bg-purple-500 border-purple-400 text-white' : 'border-slate-500'
                  }`}
                >
                  {allFilteredSelected && <Check className="w-2.5 h-2.5" />}
                </span>
                <span>Select All ({filteredUsers.length})</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                value={bonusTitle}
                onChange={(e) => setBonusTitle(e.target.value)}
                placeholder="Challenge name (e.g. Weekly Bonus)"
                className="sm:col-span-2 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-purple-500"
              />
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs font-bold">₹</span>
                <input
                  type="number"
                  min="1"
                  value={bonusAmount}
                  onChange={(e) => setBonusAmount(e.target.value)}
                  className="w-full pl-7 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono text-white focus:outline-none focus:border-purple-500"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {[25, 50, 100, 250, 500].map(preset => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setBonusAmount(String(preset))}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border cursor-pointer ${
                      Number(bonusAmount) === preset
                        ? 'bg-purple-600 text-white border-purple-400'
                        : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-purple-500/40'
                    }`}
                  >
                    +₹{preset}
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={!isAdmin || sendingBonus}
                onClick={() => {
                  const targets =
                    selectedIds.length > 0 ? users.filter(u => selectedIds.includes(u.id)) : filteredUsers;
                  void handleSendChallengeBonus(targets);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <Gift className="w-3.5 h-3.5" />
                <span>
                  {sendingBonus
                    ? 'Sending...'
                    : `Send Bonus (${selectedIds.length > 0 ? selectedIds.length : filteredUsers.length})`}
                </span>
              </button>
            </div>
          </div>
        </div>
        ) : (
          <>
            {/* Bulk Action Buttons Row */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={toggleSelectAll}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
              >
                <span
                  className={`w-3.5 h-3.5 rounded border flex items-center justify-center ${
                    allFilteredSelected ? 'bg-indigo-500 border-indigo-400 text-white' : 'border-slate-500'
                  }`}
                >
                  {allFilteredSelected && <Check className="w-2.5 h-2.5" />}
                </span>
                <span>Select All ({filteredUsers.length})</span>
              </button>

              {isAdmin && (() => {
                const selectedTargets = users.filter(u => selectedIds.includes(u.id));
                const targets = selectedTargets.length > 0 ? selectedTargets : filteredUsers;
                const countSuffix = selectedTargets.length > 0 ? ` (${selectedTargets.length})` : '';

                if (sectionMode === 'verified') {
                  const allVerified = targets.length > 0 && targets.every(u => Boolean(u.isVerified));
                  return (
                    <>
                      {selectedTargets.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectedIds([])}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-full bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-300 transition-colors cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                          <span>Clear ({selectedTargets.length})</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={bulkBusy || targets.length === 0}
                        onClick={() => handleBulkVerify(!allVerified)}
                        className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold border transition-colors cursor-pointer disabled:opacity-50 ${
                          allVerified
                            ? 'bg-sky-950/80 hover:bg-rose-950/70 border-sky-500/60 hover:border-rose-500/50 text-sky-300 hover:text-rose-200'
                            : 'bg-rose-950/80 hover:bg-sky-950/80 border-rose-500/60 hover:border-sky-500/50 text-rose-200 hover:text-sky-200'
                        }`}
                      >
                        <BadgeCheck className="w-3.5 h-3.5" />
                        <span>
                          {bulkBusy
                            ? 'Updating...'
                            : (allVerified ? 'Verified ON' : 'Verified OFF') + countSuffix}
                        </span>
                      </button>
                    </>
                  );
                }

                const allMonetized = targets.length > 0 && targets.every(u => isUserMonetized(u));
                return (
                  <>
                    {selectedTargets.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedIds([])}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-full bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-300 transition-colors cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                        <span>Clear ({selectedTargets.length})</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={bulkBusy || targets.length === 0}
                      onClick={() => handleBulkMonetize(!allMonetized)}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold border transition-colors cursor-pointer disabled:opacity-50 ${
                        allMonetized
                          ? 'bg-emerald-950/80 hover:bg-rose-950/70 border-emerald-500/60 hover:border-rose-500/50 text-emerald-300 hover:text-rose-200'
                          : 'bg-rose-950/80 hover:bg-emerald-950/80 border-rose-500/60 hover:border-emerald-500/50 text-rose-200 hover:text-emerald-200'
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" />
                      <span>
                        {bulkBusy
                          ? 'Updating...'
                          : (allMonetized ? 'Monetize ON' : 'Monetize OFF') + countSuffix}
                      </span>
                    </button>
                  </>
                );
              })()}
            </div>

            {/* Filter Tabs Row: All | ON | OFF */}
            <div className="inline-flex items-center p-1 rounded-full bg-slate-950 border border-slate-800">
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                  statusFilter === 'all' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                All ({counts.total})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('on')}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                  statusFilter === 'on' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                {sectionMode === 'verified' ? `Verified (${counts.verified})` : `ON (${counts.monetizeOn})`}
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('off')}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                  statusFilter === 'off' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                {sectionMode === 'verified' ? `Unverified (${counts.unverified})` : `OFF (${counts.monetizeOff})`}
              </button>
            </div>

            {/* Reel Pay Reward Rate Configurator (Collapsible: closes after saving, reopens via Edit) */}
            {isAdmin && sectionMode === 'monetize' && (() => {
              const viewsNum = Math.max(1, Math.floor(Number(rewardViewsInput) || 1000));
              const amtNum = Math.max(0, Number(rewardAmountInput) || 0);
              const perView = amtNum / viewsNum;
              const selectedCount = users.filter(u => selectedIds.includes(u.id)).length;
              const targetCount = selectedCount > 0 ? selectedCount : filteredUsers.length;

              if (!showRateEditor) {
                return (
                  <div className="p-3 rounded-2xl bg-gradient-to-r from-cyan-950/35 via-slate-950 to-emerald-950/25 border border-cyan-500/35 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-black text-cyan-300">
                        <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span className="truncate">Reel Pay Reward</span>
                      </div>
                      <p className="text-[11px] text-slate-300 mt-0.5">
                        Har <strong className="text-white font-mono">{viewsNum.toLocaleString()}</strong> views par{' '}
                        <strong className="text-emerald-300 font-mono">₹{amtNum.toFixed(2)}</strong>{' '}
                        <span className="text-cyan-300 font-mono">(₹{perView.toFixed(4)}/view)</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowRateEditor(true)}
                      className="px-3.5 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/50 text-cyan-200 text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                  </div>
                );
              }

              return (
                <div className="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-br from-cyan-950/35 via-slate-950 to-emerald-950/25 border border-cyan-500/35 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-xs sm:text-sm font-black text-cyan-300 flex items-center gap-1.5">
                        <Zap className="w-4 h-4 text-amber-400" />
                        <span>Reel Pay Reward — Kitna Views Par Kitna Paisa (₹)</span>
                      </h3>
                      <p className="text-[11px] text-slate-300 mt-0.5">
                        Har <strong className="text-white font-mono">{viewsNum.toLocaleString()}</strong> views par{' '}
                        <strong className="text-emerald-300 font-mono">₹{amtNum.toFixed(2)}</strong> milega{' '}
                        <span className="text-cyan-300 font-mono">(₹{perView.toFixed(4)} / view exact)</span>
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowRateEditor(false)}
                      className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-400 hover:text-white cursor-pointer shrink-0"
                      title="Close"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={applyingRate || targetCount === 0}
                    onClick={handleApplyReelPayRate}
                    className="w-full px-4 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-slate-950 text-xs font-extrabold shadow-lg shadow-cyan-500/20 cursor-pointer disabled:opacity-50"
                  >
                    {applyingRate
                      ? 'Saving Rate...'
                      : selectedCount > 0
                      ? `Apply Rate (${selectedCount} Selected)`
                      : `Apply Rate to All (${targetCount})`}
                  </button>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-bold text-slate-300 uppercase block">
                        Views Target (Kitna Views)
                      </label>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={rewardViewsInput}
                        onChange={(e) => setRewardViewsInput(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono text-white focus:outline-none focus:border-cyan-500"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {[100, 500, 1000, 5000, 10000].map(v => (
                          <button
                            key={v}
                            type="button"
                            onClick={() => setRewardViewsInput(String(v))}
                            className={`px-2 py-0.5 rounded-lg text-[10px] font-mono font-bold border cursor-pointer ${
                              Math.floor(Number(rewardViewsInput)) === v
                                ? 'bg-cyan-600 text-white border-cyan-400'
                                : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-cyan-500/50'
                            }`}
                          >
                            {v.toLocaleString()}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[11px] font-bold text-emerald-300 uppercase block">
                        Paisa / Reward Amount (₹)
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-emerald-400 text-xs font-bold">₹</span>
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          value={rewardAmountInput}
                          onChange={(e) => setRewardAmountInput(e.target.value)}
                          className="w-full pl-7 pr-3 py-2 rounded-xl bg-slate-900 border border-emerald-500/40 text-xs font-mono font-bold text-emerald-300 focus:outline-none focus:border-emerald-400"
                        />
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {[1, 5, 10, 25, 50, 100].map(a => (
                          <button
                            key={a}
                            type="button"
                            onClick={() => setRewardAmountInput(String(a))}
                            className={`px-2 py-0.5 rounded-lg text-[10px] font-mono font-bold border cursor-pointer ${
                              Number(rewardAmountInput) === a
                                ? 'bg-emerald-600 text-white border-emerald-400'
                                : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-emerald-500/50'
                            }`}
                          >
                            ₹{a}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}
          </>
        )}
      </div>

      {/* Users List Card */}
      <div className="rounded-2xl bg-slate-900/90 border border-slate-800 overflow-hidden shadow-xl">
        <div className="px-4 py-3 border-b border-slate-800/90 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
          <span>
            {sectionMode === 'verified'
              ? `ALL USERS — VERIFIED LIST (${filteredUsers.length})`
              : sectionMode === 'challenge'
              ? `ALL USERS — CHALLENGE BONUS (${filteredUsers.length})`
              : `ALL USERS — MONETIZE LIST (${filteredUsers.length})`}
          </span>
          <span>
            {sectionMode === 'verified'
              ? 'VERIFIED STATUS'
              : sectionMode === 'challenge'
              ? 'TOTAL EARNINGS & BONUS'
              : 'MONETIZE STATUS'}
          </span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin text-indigo-400" />
            <span>Loading creators...</span>
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            Koi matching user nahi mila.
          </div>
        ) : (
          <div className="divide-y divide-slate-800/80">
            {filteredUsers.map(u => {
              const isSelected = selectedIds.includes(u.id);
              const monetizeOn = isUserMonetized(u);
              const isBusy = busyUserId === u.id;
              const handleTag = u.username ? `@${u.username}` : `@${u.id}`;
              const totalEarnings = Number(u.monetization?.totalEarnings ?? 0);

              return (
                <div
                  key={u.id}
                  className="p-3.5 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-800/35 transition-colors"
                >
                  {/* Left: Checkbox + Avatar + Identity */}
                  <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => toggleSelectUser(u.id)}
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-indigo-600 border-indigo-400 text-white'
                          : 'bg-slate-950 border-slate-700 hover:border-slate-500'
                      }`}
                      aria-label={`Select ${u.name}`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5" />}
                    </button>

                    <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-600 to-purple-600 flex items-center justify-center text-sm font-black text-white overflow-hidden shrink-0 shadow-md">
                      {u.avatarUrl ? (
                        <img
                          src={u.avatarUrl}
                          alt={u.name}
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).style.display = 'none';
                          }}
                        />
                      ) : (
                        u.name.charAt(0).toUpperCase()
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs sm:text-sm font-bold text-white truncate">
                          {u.name}
                        </span>
                        {u.isVerified && (
                          <span
                            className="w-4 h-4 rounded-full bg-sky-500 text-white inline-flex items-center justify-center text-[10px] shrink-0"
                            title="Verified Blue Tick"
                          >
                            ✓
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 mt-1 min-w-0">
                        <span className="px-2 py-0.5 rounded-md bg-purple-950/70 border border-purple-500/30 text-[10px] font-mono text-purple-300 truncate max-w-[140px] sm:max-w-[210px]">
                          {handleTag}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-400 shrink-0">
                          <Film className="w-3 h-3 text-slate-500" />
                          <span>{u.totalUploads ?? 0}</span>
                        </span>
                        {sectionMode === 'monetize' && (
                          <span className="px-2 py-0.5 rounded-md bg-cyan-950/70 border border-cyan-500/30 text-[10px] font-mono text-cyan-300 shrink-0">
                            ₹{Number(u.monetization?.rewardAmount ?? u.monetization?.rpm ?? 1).toFixed(2)} / {Number(u.monetization?.rewardViewsTarget ?? 1000).toLocaleString()} views
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right: Single User Monetize ON/OFF + Verified ON/OFF + Sliders Modal Trigger */}
                  <div className="flex flex-wrap items-center justify-end gap-2 shrink-0 pl-7 sm:pl-0">
                    {sectionMode === 'challenge' ? (
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-mono font-bold text-emerald-400">
                          ₹{totalEarnings.toFixed(2)}
                        </span>
                        {isAdmin && (
                          <button
                            type="button"
                            disabled={sendingBonus || !monetizeOn}
                            title={monetizeOn ? 'Send Challenge Bonus' : 'Monetize OFF — Enable Monetize first'}
                            onClick={() => handleSendChallengeBonus([u])}
                            className="px-3 py-1.5 rounded-xl bg-purple-950/80 hover:bg-purple-900 border border-purple-500/50 text-purple-200 text-xs font-bold cursor-pointer disabled:opacity-40"
                          >
                            {monetizeOn ? `+₹${parseFloat(bonusAmount) || 50}` : 'Monetize OFF'}
                          </button>
                        )}
                      </div>
                    ) : sectionMode === 'verified' ? (
                      <button
                        type="button"
                        disabled={!isAdmin || isBusy}
                        onClick={() => handleToggleUserVerify(u)}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer disabled:opacity-60 inline-flex items-center gap-1.5 ${
                          u.isVerified
                            ? 'bg-sky-950/80 hover:bg-rose-950/70 text-sky-300 hover:text-rose-200 border-sky-500/60 hover:border-rose-500/50'
                            : 'bg-rose-950/80 hover:bg-sky-950/80 text-rose-300 hover:text-sky-200 border-rose-500/50 hover:border-sky-500/50'
                        }`}
                      >
                        <BadgeCheck className="w-3.5 h-3.5" />
                        <span>{isBusy ? 'Saving...' : u.isVerified ? 'Verified ON' : 'Verified OFF'}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!isAdmin || isBusy}
                        onClick={() => handleToggleUserMonetize(u)}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer disabled:opacity-60 inline-flex items-center gap-1.5 ${
                          monetizeOn
                            ? 'bg-emerald-950/80 hover:bg-rose-950/70 text-emerald-300 hover:text-rose-200 border-emerald-500/60 hover:border-rose-500/50'
                            : 'bg-rose-950/80 hover:bg-emerald-950/80 text-rose-300 hover:text-emerald-200 border-rose-500/50 hover:border-emerald-500/50'
                        }`}
                      >
                        <Power className="w-3 h-3" />
                        <span>{isBusy ? 'Saving...' : monetizeOn ? 'Monetize ON' : 'Monetize OFF'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setSelectedDetailUser(u)}
                      className="p-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white transition-colors cursor-pointer"
                      title="Open Earning, Reel Pay Rate & Monetization Controls"
                    >
                      <SlidersHorizontal className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Detailed User Monetization Modal */}
      {selectedDetailUser &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-150">
            <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-2xl bg-slate-900 border border-emerald-500/30 p-3.5 sm:p-6 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <IndianRupee className="w-5 h-5 text-emerald-400" />
                  <h3 className="text-sm sm:text-base font-bold text-white">
                    Creator Monetization &amp; Earnings Control
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedDetailUser(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isAdmin && (
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle2
                      className={`w-4 h-4 ${selectedDetailUser.isVerified ? 'text-sky-400' : 'text-slate-500'}`}
                    />
                    <div>
                      <span className="text-xs font-bold text-white block">Blue Tick (Verified Badge)</span>
                      <span className="text-[10px] text-slate-400">Show verified badge on creator profile</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleUserVerify(selectedDetailUser)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      selectedDetailUser.isVerified
                        ? 'bg-sky-600 text-white border-sky-500'
                        : 'bg-slate-900 text-slate-400 border-slate-700'
                    }`}
                  >
                    {selectedDetailUser.isVerified ? 'VERIFIED (ON)' : 'UNVERIFIED (OFF)'}
                  </button>
                </div>
              )}

              <UserMonetizationCard
                userId={selectedDetailUser.id}
                userName={selectedDetailUser.name}
                userEmail={selectedDetailUser.email}
                userAvatar={selectedDetailUser.avatarUrl}
                initialData={selectedDetailUser.monetization}
                defaultOpenEdit={false}
                canControl={isAdmin}
                onUpdate={(updated) => {
                  setSelectedDetailUser(prev => (prev ? { ...prev, monetization: updated } : null));
                  setUsers(prev =>
                    prev.map(u => (u.id === selectedDetailUser.id ? { ...u, monetization: updated } : u))
                  );
                }}
              />

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setSelectedDetailUser(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
