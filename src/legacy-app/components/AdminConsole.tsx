// @ts-nocheck
import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { api, formatBytes, formatDate } from '../services/api.js';
import { useAuth } from '../context/AuthContext.js';
import { useToast } from './Toast.js';
import {
  Shield,
  Users,
  HardDrive,
  Film,
  Image as ImageIcon,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  IndianRupee,
  Sliders,
  XCircle,
  X,
  Sparkles,
  TrendingUp,
  Camera,
  Calendar,
  Lock
} from 'lucide-react';
import { UserMonetizationCard } from './UserMonetizationCard.js';
import { MonetizationData, PromotionRequest, TransactionHistoryEntry } from '../types.js';

const resizeAvatarFile = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 320;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => reject(new Error('Image load nahi ho saki.'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('File read nahi ho saki.'));
    reader.readAsDataURL(file);
  });

interface AdminUserItem {
  id: string;
  name: string;
  username?: string;
  email: string;
  role: 'admin' | 'user';
  avatarUrl?: string;
  bio?: string;
  createdAt: string;
  totalUploads: number;
  isVerified?: boolean;
  monetization?: MonetizationData;
}

export const AdminConsole: React.FC<{ onNavigateToPayouts?: () => void }> = ({ onNavigateToPayouts }) => {
  const { user: authUser, isAdmin, updateSessionUser } = useAuth();
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [promotionRequests, setPromotionRequests] = useState<PromotionRequest[]>([]);
  const [transactionHistory, setTransactionHistory] = useState<TransactionHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<any>(null);
  const [payoutsSummary, setPayoutsSummary] = useState<{ pendingCount: number; pendingAmount: number; totalCount: number }>({
    pendingCount: 0,
    pendingAmount: 0,
    totalCount: 0
  });
  const [selectedMonetizeUser, setSelectedMonetizeUser] = useState<AdminUserItem | null>(null);
  const [openAdjustOnModal, setOpenAdjustOnModal] = useState(false);
  const [adjustingUserId, setAdjustingUserId] = useState<string | null>(null);
  const [deletingUser, setDeletingUser] = useState<AdminUserItem | null>(null);
  const [userMonetizeFilter, setUserMonetizeFilter] = useState<'monetized' | 'all'>('monetized');

  // Admin Profile (User ID & DP) Editor State
  const [adminTargetId, setAdminTargetId] = useState<string>('');
  const [adminUserId, setAdminUserId] = useState<string>('');
  const [adminName, setAdminName] = useState<string>('');
  const [adminUsername, setAdminUsername] = useState<string>('');
  const [adminAvatarUrl, setAdminAvatarUrl] = useState<string>('');
  const [adminBio, setAdminBio] = useState<string>('');
  const [savingAdminProfile, setSavingAdminProfile] = useState(false);
  const adminAvatarInputRef = useRef<HTMLInputElement | null>(null);
  const { showToast } = useToast();

  const handleQuickAdjustUserEarnings = async (u: AdminUserItem, delta: number) => {
    if (adjustingUserId === u.id) return;
    setAdjustingUserId(u.id);
    try {
      const currentWallet = Number(u.monetization?.walletBalance ?? 0);
      const currentTotal = Number(u.monetization?.totalEarnings ?? 0);
      const nextWallet = Math.max(0, Number((currentWallet + delta).toFixed(2)));
      const nextTotal = Math.max(0, Number((currentTotal + delta).toFixed(2)));

      const res = await api.updateMonetizationControl(u.id, {
        walletBalance: nextWallet,
        totalEarnings: nextTotal
      });

      if (res.success && res.data) {
        setUsers(prev => prev.map(item => item.id === u.id ? { ...item, monetization: res.data } : item));
        if (selectedMonetizeUser?.id === u.id) {
          setSelectedMonetizeUser(prev => prev ? { ...prev, monetization: res.data } : null);
        }
        showToast(
          'success',
          delta >= 0 ? `+₹${delta} Added` : `-₹${Math.abs(delta)} Deducted`,
          `${u.name} ka Wallet ab ₹${Number(res.data.walletBalance ?? nextWallet).toFixed(2)} hai.`
        );
      } else {
        showToast('error', 'Failed', res.error || 'Could not update earnings');
      }
    } catch (err: any) {
      showToast('error', 'Error', err.message || 'Failed to update earnings');
    } finally {
      setAdjustingUserId(null);
    }
  };

  const loadAdminData = async () => {
    setLoading(true);
    try {
      const [overviewRes, promRes, payoutRes, txHistoryRes] = await Promise.all([
        isAdmin ? api.getAdminOverview() : api.getMyConsoleData(),
        isAdmin ? api.getPromotionRequests().catch(() => ({ success: false, data: [] })) : Promise.resolve({ success: true, data: [] }),
        api.getPayoutRequests().catch(() => ({ success: false, data: [] })),
        api.getTransactionHistory().catch(() => ({ success: false, data: [] }))
      ]);
      if (overviewRes.success && overviewRes.data) {
        const loadedUsers: AdminUserItem[] = overviewRes.data.users || [];
        setUsers(loadedUsers);
        setStats(overviewRes.data.stats || null);
        const selfOrAdminRec =
          loadedUsers.find(u => authUser?.id && u.id === authUser.id) ||
          (isAdmin ? loadedUsers.find(u => u.role === 'admin') : loadedUsers[0]) ||
          authUser;
        if (selfOrAdminRec) {
          setAdminTargetId(selfOrAdminRec.id || '');
          setAdminUserId(selfOrAdminRec.id || '');
          setAdminName(selfOrAdminRec.name || '');
          setAdminUsername((selfOrAdminRec as any).username || '');
          setAdminAvatarUrl((selfOrAdminRec as any).avatarUrl || '');
          setAdminBio((selfOrAdminRec as any).bio || '');
        }
      }
      if (promRes.success && promRes.data) {
        setPromotionRequests(promRes.data || []);
      } else {
        setPromotionRequests([]);
      }
      if (payoutRes && payoutRes.success && Array.isArray(payoutRes.data)) {
        const pending = payoutRes.data.filter((p: any) => p.status === 'pending');
        setPayoutsSummary({
          pendingCount: pending.length,
          pendingAmount: pending.reduce((sum: number, p: any) => sum + (Number(p.amount) || 0), 0),
          totalCount: payoutRes.data.length
        });
      }
      if (txHistoryRes && txHistoryRes.success && Array.isArray(txHistoryRes.data)) {
        setTransactionHistory(txHistoryRes.data);
      } else {
        setTransactionHistory([]);
      }
    } catch (err) {
      console.error('Failed to load admin data:', err);
    }
    setLoading(false);
  };

  const handleSaveAdminIdentity = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const target = adminTargetId || authUser?.id;
    if (!target) {
      showToast('error', 'Account Missing', 'Account load nahi hua hai.');
      return;
    }
    if (!adminUserId.trim()) {
      showToast('error', 'User ID Required', 'User ID khali nahi reh sakta.');
      return;
    }
    setSavingAdminProfile(true);
    try {
      const identityPayload = {
        newUserId: adminUserId.trim(),
        name: adminName.trim(),
        username: adminUsername.trim(),
        avatarUrl: adminAvatarUrl.trim(),
        bio: adminBio.trim(),
      };
      const res = isAdmin
        ? await api.updateUserIdentity(target, identityPayload)
        : await api.updateSelfIdentity(identityPayload);
      if (res.success && res.user) {
        const updated = res.user;
        setAdminTargetId(updated.id);
        setAdminUserId(updated.id);
        setAdminName(updated.name || '');
        setAdminUsername(updated.username || '');
        setAdminAvatarUrl(updated.avatarUrl || '');
        setAdminBio(updated.bio || '');
        if (
          authUser &&
          (authUser.id === target ||
            authUser.email?.toLowerCase() === updated.email?.toLowerCase() ||
            authUser.role === 'admin')
        ) {
          updateSessionUser(updated, res.token);
        }
        setUsers(prev =>
          prev.map(u =>
            u.id === target || u.email?.toLowerCase() === updated.email?.toLowerCase()
              ? { ...u, ...updated }
              : u
          )
        );
        showToast('success', 'ID & DP Updated', 'Aapka User ID aur DP save ho gaya!');
      } else {
        showToast('error', 'Update Failed', res.error || 'Profile update nahi ho saka.');
      }
    } catch (err: any) {
      showToast('error', 'Error', err.message || 'Update failed');
    } finally {
      setSavingAdminProfile(false);
    }
  };

  useEffect(() => {
    loadAdminData();
  }, [authUser?.id, isAdmin]);

  return (
    <div className="space-y-6 max-w-5xl mx-auto overflow-x-hidden">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 text-xs font-semibold mb-2">
            <Shield className="w-3.5 h-3.5 text-amber-400" />
            <span>{isAdmin ? 'Super Administrator Mode' : `Personal Admin Console • ${authUser?.email || 'My Gmail'}`}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            {isAdmin ? 'Masti Bash Admin Console' : `${authUser?.name || 'My'} Personal Console`}
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            {isAdmin
              ? 'System-wide user accounts, global media audits, and cloud storage engine metrics.'
              : 'Har Gmail login ka apna secure aur alag Admin Console: yahan sirf aapka apna media, User ID/DP, payout status aur permanent transaction history dikhta hai.'}
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          {isAdmin && (
            <button
              onClick={async () => {
                if (confirm('Kya aap sabhi sample/fake accounts ko delete karna chahte hain? Sirf aapka aur asli users ka data bachega.')) {
                  try {
                    const res = await api.purgeFakeUsers();
                    if (res.success) {
                      showToast('success', 'Cleaned!', res.message);
                      loadAdminData();
                    } else {
                      showToast('error', 'Failed', res.error || 'Could not purge fake accounts');
                    }
                  } catch (e: any) {
                    showToast('error', 'Error', e.message);
                  }
                }
              }}
              className="flex items-center gap-1.5 px-3 py-2 bg-rose-950/60 hover:bg-rose-900/80 text-rose-300 border border-rose-700/50 rounded-xl text-xs font-bold transition-all"
              title="Clean all sample/fake user accounts"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clean Sample Accounts</span>
            </button>
          )}

          <button
            onClick={loadAdminData}
            disabled={loading}
            className="flex items-center gap-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 rounded-xl text-xs font-bold transition-all"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Data</span>
          </button>
        </div>
      </div>

      {/* Admin Stats Grid */}
      {stats && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-indigo-600/20 text-indigo-400 border border-indigo-500/30 flex items-center justify-center">
              <Users className="w-6 h-6" />
            </div>
            <div>
              <span className="text-xs text-slate-400 font-medium">
                {isAdmin ? 'Registered Accounts' : 'Personal Account'}
              </span>
              <h3 className="text-2xl font-bold text-white mt-0.5">
                {isAdmin ? stats.totalUsers : 1}
              </h3>
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-purple-600/20 text-purple-400 border border-purple-500/30 flex items-center justify-center">
              <Film className="w-6 h-6" />
            </div>
            <div>
              <span className="text-xs text-slate-400 font-medium">
                {isAdmin ? 'Total Video Streams' : 'My Video Streams'}
              </span>
              <h3 className="text-2xl font-bold text-white mt-0.5">{stats.totalVideos}</h3>
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-cyan-600/20 text-cyan-400 border border-cyan-500/30 flex items-center justify-center">
              <ImageIcon className="w-6 h-6" />
            </div>
            <div>
              <span className="text-xs text-slate-400 font-medium">
                {isAdmin ? 'Total Image Assets' : 'My Image Assets'}
              </span>
              <h3 className="text-2xl font-bold text-white mt-0.5">{stats.totalImages}</h3>
            </div>
          </div>
        </div>
      )}

      {/* Withdrawal Requests & Permanent History Quick Access Banner */}
      <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-violet-950/70 via-slate-900 to-indigo-950/70 border border-violet-500/30 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-violet-600/20 text-violet-400 border border-violet-500/30 flex items-center justify-center shrink-0">
            <IndianRupee className="w-6 h-6 stroke-[2.5]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm sm:text-base font-bold text-white">
                {isAdmin
                  ? 'Creator Withdrawal Requests & Permanent History'
                  : 'My Withdrawal Requests & Permanent History'}
              </h3>
              {payoutsSummary.pendingCount > 0 ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-500/20 text-amber-300 border border-amber-500/30 animate-pulse">
                  {payoutsSummary.pendingCount} PENDING
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  ALL CLEARED
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {isAdmin
                ? 'Masti Video creators ke Bank, IFSC, UPI aur PAN Card details ke sath live withdrawal requests & naam-wise permanent history.'
                : 'Aapke apne Bank/UPI/PAN withdrawal requests aur approved transaction history (Date, Month, Year ke sath).'}
              {payoutsSummary.pendingAmount > 0 && (
                <strong className="text-rose-400 ml-1">
                  Pending: ₹{payoutsSummary.pendingAmount.toFixed(2)}
                </strong>
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            if (onNavigateToPayouts) onNavigateToPayouts();
            else window.location.hash = 'payouts';
          }}
          className="flex items-center justify-center gap-2 px-4 py-2.5 bg-violet-600 hover:bg-violet-500 text-white font-bold rounded-xl text-xs shadow-lg shadow-violet-600/30 transition-all shrink-0 cursor-pointer"
        >
          <span>{isAdmin ? 'Open Withdrawal & History' : 'Open My Withdrawals'}</span>
          <span className="px-1.5 py-0.5 rounded-md bg-violet-800 text-[10px] font-mono font-black">
            {payoutsSummary.pendingCount}
          </span>
        </button>
      </div>

      {/* Profile (User ID & DP) Control Card */}
      <form
        onSubmit={handleSaveAdminIdentity}
        className="p-4 sm:p-6 rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-purple-950/30 border border-purple-500/30 shadow-xl space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="relative shrink-0">
              <div className="w-14 h-14 rounded-2xl overflow-hidden bg-slate-950 border-2 border-purple-500/50 flex items-center justify-center text-lg font-bold text-purple-300">
                {adminAvatarUrl ? (
                  <img
                    src={adminAvatarUrl}
                    alt={adminName || 'Profile DP'}
                    className="w-full h-full object-cover"
                    onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }}
                  />
                ) : (
                  <span>{(adminName || 'A').charAt(0).toUpperCase()}</span>
                )}
              </div>
              <button
                type="button"
                onClick={() => adminAvatarInputRef.current?.click()}
                className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-purple-600 hover:bg-purple-500 text-white flex items-center justify-center shadow border border-slate-900"
                title="Upload New DP Photo"
              >
                <Camera className="w-3 h-3" />
              </button>
              <input
                ref={adminAvatarInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    const dataUrl = await resizeAvatarFile(file);
                    setAdminAvatarUrl(dataUrl);
                  } catch (err: any) {
                    showToast('error', 'Image Error', err.message || 'Photo select nahi ho saki.');
                  } finally {
                    e.target.value = '';
                  }
                }}
              />
            </div>

            <div className="min-w-0">
              <h3 className="text-base font-bold text-white">
                {isAdmin ? 'MastiBase Admin User ID & DP' : 'My Profile User ID & DP'}
              </h3>
              <p className="text-xs text-slate-400">
                Yahan se aap apna User ID, Name, Username, Bio aur DP photo change karke save kar sakte hain.
              </p>
            </div>
          </div>

          <button
            type="submit"
            disabled={savingAdminProfile}
            className="flex items-center justify-center gap-2 px-4 py-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold rounded-xl text-xs shadow-lg shadow-purple-600/30 transition-all w-full sm:w-auto shrink-0 disabled:opacity-50"
          >
            {savingAdminProfile ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
            <span>{savingAdminProfile ? 'Saving...' : 'Save ID & DP'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="text-[11px] font-semibold text-slate-300 block mb-1">User ID</label>
            <input
              type="text"
              value={adminUserId}
              onChange={(e) => setAdminUserId(e.target.value)}
              placeholder="usr_my_id"
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs font-mono text-amber-300 focus:outline-none focus:border-purple-500"
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold text-slate-300 block mb-1">Display Name</label>
            <input
              type="text"
              value={adminName}
              onChange={(e) => setAdminName(e.target.value)}
              placeholder="Your Name"
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-purple-500"
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold text-slate-300 block mb-1">Username</label>
            <input
              type="text"
              value={adminUsername}
              onChange={(e) => setAdminUsername(e.target.value)}
              placeholder="username"
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs font-mono text-white focus:outline-none focus:border-purple-500"
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold text-slate-300 block mb-1">DP Photo URL (ya Photo Upload Karein)</label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={adminAvatarUrl}
                onChange={(e) => setAdminAvatarUrl(e.target.value)}
                placeholder="https://... image link"
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs font-mono text-white focus:outline-none focus:border-purple-500"
              />
              <button
                type="button"
                onClick={() => adminAvatarInputRef.current?.click()}
                className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold shrink-0"
              >
                Photo
              </button>
            </div>
          </div>

          <div className="sm:col-span-2 lg:col-span-4">
            <label className="text-[11px] font-semibold text-slate-300 block mb-1">Bio</label>
            <input
              type="text"
              value={adminBio}
              onChange={(e) => setAdminBio(e.target.value)}
              placeholder="Masti Video Creator"
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-purple-500"
            />
          </div>
        </div>
      </form>

      {/* Personal Permanent Transaction History Preview (All Logged-In Users) */}
      <div className="p-4 sm:p-6 rounded-2xl bg-slate-900 border border-emerald-500/25 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Calendar className="w-5 h-5 text-emerald-400" />
              <span>
                {isAdmin ? 'Permanent Approved Transaction History (Recent)' : 'My Approved Transaction History (Permanent)'}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                <Lock className="w-3 h-3" />
                Non-Deletable
              </span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {isAdmin
                ? 'Naam-wise alag-alag list aur poora Date, Month, Year ledger dekhne ke liye Withdrawal & History kholein.'
                : 'Aapke approve hue withdrawals Date, Month, Year aur PAN card detail ke sath hamesha save rehte hain.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (onNavigateToPayouts) onNavigateToPayouts();
              else window.location.hash = 'payouts';
            }}
            className="px-3.5 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 text-xs font-bold self-start sm:self-auto cursor-pointer"
          >
            View By Name List ({transactionHistory.length}) →
          </button>
        </div>

        {transactionHistory.length === 0 ? (
          <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800 text-xs text-slate-400">
            Abhi tak koi approved withdrawal transaction record nahi hua hai.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {transactionHistory.slice(0, 4).map((tx) => {
              const displayName = (tx.userName && tx.userName.trim()) || tx.accountHolderName || 'Masti Creator';
              return (
              <div key={tx.id} className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-7 h-7 rounded-lg border border-emerald-500/40 overflow-hidden bg-slate-900 flex items-center justify-center text-[10px] font-black text-emerald-300 shrink-0">
                      {tx.avatarUrl ? (
                        <img
                          src={tx.avatarUrl}
                          alt={displayName}
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(displayName)}`;
                          }}
                        />
                      ) : (
                        displayName.charAt(0).toUpperCase()
                      )}
                    </span>
                    <span className="font-bold text-white truncate">{displayName}</span>
                  </div>
                  <span className="font-mono font-black text-emerald-400 shrink-0">₹{Number(tx.amount).toFixed(2)}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
                  <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 font-semibold">
                    {tx.day} {tx.month} {tx.year}
                  </span>
                  {tx.panNumber && (
                    <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 font-mono">
                      PAN: {tx.panNumber}
                    </span>
                  )}
                </div>
                <div className="text-[10px] text-slate-500 font-mono truncate">
                  {tx.accountInfo} • Ref: {tx.transactionRef}
                </div>
              </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Account Table: Super Admin sees all/monetized users; Personal Console shows ONLY self read-only */}
      <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Users className="w-5 h-5 text-indigo-400" />
            <span>
              {!isAdmin
                ? 'My Personal Account & Monetization Summary'
                : userMonetizeFilter === 'monetized'
                ? 'Monetize Enabled Accounts'
                : 'All Registered Users & Roles'}
            </span>
          </h3>

          {isAdmin && (
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-950 border border-slate-800 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setUserMonetizeFilter('monetized')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  userMonetizeFilter === 'monetized'
                    ? 'bg-emerald-600 text-slate-950 shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Monetize Enabled ({users.filter(u => u.monetization?.isEnabled === true || u.monetization?.monetizationStatus === 'active' || u.monetization?.monetizationStatus === 'approved').length})
              </button>
              <button
                type="button"
                onClick={() => setUserMonetizeFilter('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  userMonetizeFilter === 'all'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                All Users ({users.length})
              </button>
            </div>
          )}
        </div>

        {(() => {
          const displayedUsers = isAdmin
            ? users.filter(u => {
                if (userMonetizeFilter === 'all') return true;
                const status = u.monetization?.monetizationStatus;
                return Boolean(u.monetization?.isEnabled === true || status === 'active' || status === 'approved');
              })
            : users;

          if (displayedUsers.length === 0) {
            return (
              <div className="p-8 text-center rounded-xl bg-slate-950/60 border border-slate-800 text-xs text-slate-400">
                {userMonetizeFilter === 'monetized'
                  ? 'Abhi kisi user ka Monetization ENABLE nahi hai. Sabhi accounts dekhne ke liye "All Users" par click karein.'
                  : 'No registered users found.'}
              </div>
            );
          }

          return (
            <>
              {/* Mobile Cards View (with -₹10 / +₹10 & Earning +/- & 10k Rate) */}
              <div className="md:hidden space-y-3">
                {displayedUsers.map(u => {
                  const isUserMonetized = Boolean(
                    u.monetization?.isEnabled === true ||
                    u.monetization?.monetizationStatus === 'active' ||
                    u.monetization?.monetizationStatus === 'approved'
                  );
                  const walletVal = Number(u.monetization?.walletBalance ?? 0);
                  const totalVal = Number(u.monetization?.totalEarnings ?? 0);
                  const rate10k = Number(u.monetization?.rpm ?? 1) * 10;
                  const isBusy = adjustingUserId === u.id;

                  return (
                    <div key={u.id} className="p-3.5 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-3">
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center text-xs font-bold text-indigo-400 overflow-hidden shrink-0">
                            {u.avatarUrl ? (
                              <img
                                src={u.avatarUrl}
                                alt={u.name}
                                className="w-full h-full object-cover"
                                onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }}
                              />
                            ) : (
                              u.name.charAt(0).toUpperCase()
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm font-bold text-white truncate">{u.name}</span>
                              {u.isVerified && (
                                <span className="w-4 h-4 rounded-full bg-blue-500 text-white flex items-center justify-center text-[10px] shrink-0" title="Verified Blue Tick">✓</span>
                              )}
                            </div>
                            <span className="text-[11px] font-mono text-amber-400/90 block truncate">ID: {u.id}</span>
                            <span className="text-[11px] text-slate-400 block truncate">{u.email}</span>
                          </div>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase shrink-0 ${
                          u.role === 'admin'
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                            : 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/40'
                        }`}>
                          {u.role}
                        </span>
                      </div>

                      {/* Wallet / Total / 10k Views + Quick -₹10 / +₹10 */}
                      <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800 flex items-center justify-between gap-2">
                        <div className="space-y-0.5 font-mono text-xs">
                          <div className="text-emerald-400 font-bold">Wallet: ₹{walletVal.toFixed(2)}</div>
                          <div className="text-indigo-300 text-[11px]">Total: ₹{totalVal.toFixed(2)}</div>
                          <div className="text-cyan-300 text-[11px]">10k Views: ₹{rate10k.toFixed(2)}</div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy || walletVal <= 0}
                                onClick={() => handleQuickAdjustUserEarnings(u, -10)}
                                className="px-2.5 py-1.5 rounded-lg bg-rose-950/70 hover:bg-rose-900 border border-rose-700/50 text-rose-300 text-xs font-bold font-mono cursor-pointer disabled:opacity-40"
                              >
                                -₹10
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleQuickAdjustUserEarnings(u, 10)}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-950/70 hover:bg-emerald-900 border border-emerald-700/50 text-emerald-300 text-xs font-bold font-mono cursor-pointer disabled:opacity-40"
                              >
                                +₹10
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Earning +/- & 10k Rate + ON/OFF (Super Admin Controls) */}
                      {isAdmin && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setOpenAdjustOnModal(true);
                              setSelectedMonetizeUser(u);
                            }}
                            className="flex-1 py-2 px-3 rounded-xl bg-emerald-950/50 hover:bg-emerald-900/60 border border-emerald-700/50 text-emerald-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Sliders className="w-3.5 h-3.5" />
                            <span>Earning +/- & 10k Rate</span>
                          </button>

                          <button
                            type="button"
                            onClick={async () => {
                              const nextVal = !isUserMonetized;
                              try {
                                const res = await api.updateMonetizationControl(u.id, {
                                  isEnabled: nextVal,
                                  monetizationStatus: nextVal ? 'active' : 'disabled'
                                });
                                if (res.success && res.data) {
                                  setUsers(prev => prev.map(item => item.id === u.id ? { ...item, monetization: res.data } : item));
                                  showToast('success', 'Monetization Updated', `${u.name} Monetization is now ${nextVal ? 'ON (Active)' : 'OFF (Disabled)'}`);
                                } else {
                                  showToast('error', 'Failed', res.error || 'Could not update monetization');
                                }
                              } catch (err: any) {
                                showToast('error', 'Error', err.message);
                              }
                            }}
                            className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer shrink-0 ${
                              isUserMonetized
                                ? 'bg-emerald-600/20 text-emerald-300 border-emerald-500/50'
                                : 'bg-slate-900 text-slate-400 border-slate-700'
                            }`}
                          >
                            {isUserMonetized ? 'ON' : 'OFF'}
                          </button>

                          <button
                            type="button"
                            onClick={() => setDeletingUser(u)}
                            className="p-2 rounded-xl bg-rose-950/50 hover:bg-rose-900/60 border border-rose-800/40 text-rose-300 cursor-pointer shrink-0"
                            title="Delete User"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table View */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-300">
                  <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider border-b border-slate-800">
                    <tr>
                      <th className="p-3.5">User</th>
                      <th className="p-3.5">Email</th>
                      <th className="p-3.5">Role</th>
                      <th className="p-3.5">Media Assets</th>
                      <th className="p-3.5">Earnings</th>
                      <th className="p-3.5">Monetize Status</th>
                      <th className="p-3.5">Blue Tick</th>
                      <th className="p-3.5">Joined Date</th>
                      {isAdmin && <th className="p-3.5 text-right">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {displayedUsers.map(u => {
                      const isUserMonetized = Boolean(
                        u.monetization?.isEnabled === true ||
                        u.monetization?.monetizationStatus === 'active' ||
                        u.monetization?.monetizationStatus === 'approved'
                      );
                      const walletVal = Number(u.monetization?.walletBalance ?? 0);
                      const totalVal = Number(u.monetization?.totalEarnings ?? 0);
                      const rate10k = Number(u.monetization?.rpm ?? 1) * 10;
                      const isBusy = adjustingUserId === u.id;

                      return (
                      <tr key={u.id} className="hover:bg-slate-800/40 transition-colors">
                        <td className="p-3.5 font-bold text-white flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-center text-xs text-indigo-400 overflow-hidden shrink-0">
                            {u.avatarUrl ? (
                              <img
                                src={u.avatarUrl}
                                alt={u.name}
                                className="w-full h-full object-cover"
                                onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }}
                              />
                            ) : (
                              u.name.charAt(0).toUpperCase()
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate">{u.name}</span>
                              {u.isVerified && (
                                <span className="w-4 h-4 rounded-full bg-blue-500 text-white flex items-center justify-center text-[10px] shrink-0" title="Verified Blue Tick">✓</span>
                              )}
                            </div>
                            <span className="text-[10px] font-mono text-amber-400/90 block truncate">ID: {u.id}</span>
                          </div>
                        </td>
                        <td className="p-3.5 font-mono text-slate-400">{u.email}</td>
                        <td className="p-3.5">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              u.role === 'admin'
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                : 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/40'
                            }`}
                          >
                            {u.role}
                          </span>
                        </td>
                        <td className="p-3.5 font-bold text-white">{u.totalUploads} files</td>
                        <td className="p-3.5 text-[11px] font-mono text-slate-300">
                          <div className="flex flex-col gap-1">
                            <span className="flex items-center gap-1 text-emerald-400 font-semibold">
                              <IndianRupee className="w-3 h-3" />
                              Wallet: ₹{walletVal.toFixed(2)}
                            </span>
                            <span className="flex items-center gap-1 text-indigo-400">
                              <TrendingUp className="w-3 h-3" />
                              Total: ₹{totalVal.toFixed(2)} • 10k: ₹{rate10k.toFixed(0)}
                            </span>
                            {isAdmin && (
                              <div className="flex items-center gap-1 pt-0.5">
                                <button
                                  type="button"
                                  disabled={isBusy || walletVal <= 0}
                                  onClick={() => handleQuickAdjustUserEarnings(u, -10)}
                                  className="px-2 py-0.5 rounded bg-rose-950/70 hover:bg-rose-900 border border-rose-700/50 text-rose-300 text-[10px] font-bold cursor-pointer disabled:opacity-40"
                                >
                                  -₹10
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleQuickAdjustUserEarnings(u, 10)}
                                  className="px-2 py-0.5 rounded bg-emerald-950/70 hover:bg-emerald-900 border border-emerald-700/50 text-emerald-300 text-[10px] font-bold cursor-pointer disabled:opacity-40"
                                >
                                  +₹10
                                </button>
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="p-3.5">
                          <button
                            type="button"
                            disabled={!isAdmin}
                            onClick={async () => {
                              if (!isAdmin) return;
                              const nextVal = !isUserMonetized;
                              try {
                                const res = await api.updateMonetizationControl(u.id, {
                                  isEnabled: nextVal,
                                  monetizationStatus: nextVal ? 'active' : 'disabled'
                                });
                                if (res.success && res.data) {
                                  setUsers(prev => prev.map(item => item.id === u.id ? { ...item, monetization: res.data } : item));
                                  showToast('success', 'Monetization Updated', `${u.name} Monetization is now ${nextVal ? 'ON (Active)' : 'OFF (Disabled)'}`);
                                } else {
                                  showToast('error', 'Failed', res.error || 'Could not update monetization');
                                }
                              } catch (err: any) {
                                showToast('error', 'Error', err.message);
                              }
                            }}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold transition-all border shrink-0 disabled:cursor-default ${
                              isUserMonetized
                                ? 'bg-emerald-600/20 text-emerald-300 border-emerald-500/50 hover:bg-emerald-600/30'
                                : 'bg-slate-950 text-slate-400 border-slate-800 hover:bg-slate-800 hover:text-slate-200'
                            }`}
                            title={isAdmin ? 'Click to toggle Monetization on/off' : 'Managed by Super Admin'}
                          >
                            <span className={`w-2 h-2 rounded-full ${isUserMonetized ? 'bg-emerald-400 animate-pulse' : 'bg-slate-600'}`}></span>
                            <span>{isUserMonetized ? 'ACTIVE (ON)' : 'DISABLED (OFF)'}</span>
                          </button>
                        </td>
                        <td className="p-3.5">
                          <button
                            type="button"
                            disabled={!isAdmin}
                            onClick={async () => {
                              if (!isAdmin) return;
                              const nextVal = !u.isVerified;
                              try {
                                const res = await api.updateUserVerification(u.id, nextVal);
                                if (res.success) {
                                  setUsers(prev => prev.map(item => item.id === u.id ? { ...item, isVerified: nextVal } : item));
                                  showToast('success', 'Verification Updated', `${u.name} Blue Tick is now ${nextVal ? 'ON (Verified)' : 'OFF (Unverified)'}`);
                                } else {
                                  showToast('error', 'Failed', res.error || 'Could not update verification');
                                }
                              } catch (err: any) {
                                showToast('error', 'Error', err.message);
                              }
                            }}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold transition-all border disabled:cursor-default ${
                              u.isVerified
                                ? 'bg-blue-600/20 text-blue-300 border-blue-500/50 hover:bg-blue-600/30'
                                : 'bg-slate-950 text-slate-400 border-slate-800 hover:bg-slate-800 hover:text-slate-200'
                            }`}
                            title={isAdmin ? 'Click to toggle Blue Tick badge on/off' : 'Managed by Super Admin'}
                          >
                            <span className={`w-2 h-2 rounded-full ${u.isVerified ? 'bg-blue-400 animate-pulse' : 'bg-slate-600'}`}></span>
                            <span>{u.isVerified ? 'VERIFIED (ON)' : 'UNVERIFIED (OFF)'}</span>
                          </button>
                        </td>
                        <td className="p-3.5 text-slate-400">{formatDate(u.createdAt)}</td>
                        {isAdmin && (
                          <td className="p-3.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenAdjustOnModal(true);
                                  setSelectedMonetizeUser(u);
                                }}
                                className="p-1.5 px-2.5 rounded-lg bg-emerald-950/40 hover:bg-emerald-900/60 border border-emerald-800/40 text-emerald-300 hover:text-white transition-all inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
                                title="Open earning +/- & 10k views rate controls"
                              >
                                <Sliders className="w-3 h-3" />
                                <span>Earning +/-</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => setDeletingUser(u)}
                                className="p-1.5 px-2 rounded-lg bg-rose-950/40 hover:bg-rose-900/60 border border-rose-800/40 text-rose-300 hover:text-white transition-all inline-flex items-center gap-1 text-[11px] cursor-pointer"
                                title="Delete User"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Remove</span>
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          );
        })()}
      </div>

      {/* Promotion Requests Section (Super Admin Only) */}
      {isAdmin && (
      <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
        <h3 className="text-base font-bold text-white flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-purple-400" />
          Video Promotion Requests
        </h3>
        {promotionRequests.length === 0 ? (
          <p className="text-sm text-slate-500">No pending promotion requests.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider border-b border-slate-800">
                <tr>
                  <th className="p-3.5">User</th>
                  <th className="p-3.5">Media Title</th>
                  <th className="p-3.5">Amount</th>
                  <th className="p-3.5">Duration</th>
                  <th className="p-3.5">Status</th>
                  <th className="p-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {promotionRequests.map(p => (
                  <tr key={p.id} className="hover:bg-slate-800/40">
                    <td className="p-3.5">{p.userName}</td>
                    <td className="p-3.5">{p.mediaTitle}</td>
                    <td className="p-3.5 font-mono text-emerald-400">₹{p.amount}</td>
                    <td className="p-3.5">{p.durationDays} days</td>
                    <td className="p-3.5">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        p.status === 'pending' ? 'bg-amber-500/20 text-amber-300' :
                        p.status === 'approved' ? 'bg-emerald-500/20 text-emerald-300' :
                        'bg-rose-500/20 text-rose-300'
                      }`}>
                        {p.status}
                      </span>
                    </td>
                    <td className="p-3.5 text-right flex gap-2 justify-end">
                      {p.status === 'pending' && (
                        <>
                          <button onClick={async () => {
                             const res = await api.updatePromotionRequest(p.id, 'approved');
                             if (res.success) {
                               loadAdminData();
                               showToast('success', 'Approved', 'Promotion request approved.');
                             } else {
                               showToast('error', 'Error', res.error || 'Failed to approve');
                             }
                          }} className="text-emerald-400 hover:text-emerald-300">Approve</button>
                          <button onClick={async () => {
                             const res = await api.updatePromotionRequest(p.id, 'rejected');
                             if (res.success) {
                               loadAdminData();
                               showToast('success', 'Rejected', 'Promotion request rejected.');
                             } else {
                               showToast('error', 'Error', res.error || 'Failed to reject');
                             }
                          }} className="text-rose-400 hover:text-rose-300">Reject</button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      )}

      {/* User Monetization Control Modal */}
      {selectedMonetizeUser && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-2xl bg-slate-900 border border-emerald-500/30 p-3.5 sm:p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <IndianRupee className="w-5 h-5 text-emerald-400" />
                <h3 className="text-sm sm:text-base font-bold text-white">
                  Masti Video App Monetization Control
                </h3>
              </div>
              <button
                onClick={() => setSelectedMonetizeUser(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-white">{selectedMonetizeUser.name}</span>
                    {selectedMonetizeUser.isVerified && (
                      <span className="w-3.5 h-3.5 rounded-full bg-blue-500 text-white flex items-center justify-center text-[9px]" title="Verified">✓</span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-400 block">{selectedMonetizeUser.email}</span>
                </div>
                <span className="text-[11px] font-mono text-purple-300 bg-purple-950/50 px-2 py-0.5 rounded border border-purple-800/40">
                  UID: {selectedMonetizeUser.id}
                </span>
              </div>

              {/* Blue Tick Control Switch */}
              <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className={`w-4 h-4 ${selectedMonetizeUser.isVerified ? 'text-blue-400' : 'text-slate-500'}`} />
                  <div>
                    <span className="text-xs font-bold text-slate-200 block">Blue Tick (Verified Badge)</span>
                    <span className="text-[10px] text-slate-400">Give verified badge on profile and uploads</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const nextVal = !selectedMonetizeUser.isVerified;
                    try {
                      const res = await api.updateUserVerification(selectedMonetizeUser.id, nextVal);
                      if (res.success) {
                        setSelectedMonetizeUser(prev => prev ? { ...prev, isVerified: nextVal } : null);
                        setUsers(prev => prev.map(item => item.id === selectedMonetizeUser.id ? { ...item, isVerified: nextVal } : item));
                        showToast('success', 'Verification Updated', `${selectedMonetizeUser.name} Blue Tick is now ${nextVal ? 'ON (Verified)' : 'OFF (Unverified)'}`);
                      } else {
                        showToast('error', 'Failed', res.error || 'Could not update verification');
                      }
                    } catch (err: any) {
                      showToast('error', 'Error', err.message);
                    }
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border inline-flex items-center gap-1.5 ${
                    selectedMonetizeUser.isVerified
                      ? 'bg-blue-600 text-white border-blue-500 shadow-lg shadow-blue-600/30'
                      : 'bg-slate-900 text-slate-400 border-slate-800 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${selectedMonetizeUser.isVerified ? 'bg-white animate-pulse' : 'bg-slate-600'}`}></span>
                  <span>{selectedMonetizeUser.isVerified ? 'VERIFIED (ON)' : 'UNVERIFIED (OFF)'}</span>
                </button>
              </div>
            </div>

            <UserMonetizationCard
              userId={selectedMonetizeUser.id}
              userName={selectedMonetizeUser.name}
              userEmail={selectedMonetizeUser.email}
              userAvatar={(selectedMonetizeUser as any).avatarUrl}
              initialData={selectedMonetizeUser.monetization}
              defaultOpenEdit={openAdjustOnModal}
              onUpdate={(updated) => {
                setSelectedMonetizeUser(prev => prev ? { ...prev, monetization: updated } : null);
                setUsers(prev => prev.map(u => u.id === selectedMonetizeUser.id ? { ...u, monetization: updated } : u));
              }}
              canControl={true}
            />

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedMonetizeUser(null);
                  setOpenAdjustOnModal(false);
                }}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition-all"
              >
                Done
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Delete User Confirmation Modal */}
      {deletingUser && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-rose-500/30 p-5 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-rose-400" />
              <span>Delete User Account?</span>
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Kya aap <strong className="text-white">{deletingUser.name}</strong> ({deletingUser.email}) ko permanently delete karna chahte hain?
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingUser(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = deletingUser;
                  setDeletingUser(null);
                  try {
                    const res = await api.deleteUser(target.id);
                    if (res.success) {
                      showToast('success', 'User Deleted', `${target.name} account has been removed.`);
                      loadAdminData();
                    } else {
                      showToast('error', 'Error', res.error || 'Failed to delete user');
                    }
                  } catch (e: any) {
                    showToast('error', 'Error', e.message);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
              >
                Yes, Delete
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
