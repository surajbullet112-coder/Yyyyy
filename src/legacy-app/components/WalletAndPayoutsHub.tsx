// @ts-nocheck
import React, { useState, useEffect } from 'react';
import { User, MonetizationData } from '../types.js';
import { api } from '../services/api.js';
import { useAuth } from '../context/AuthContext.js';
import { UserMonetizationCard } from './UserMonetizationCard.js';
import {
  Wallet,
  IndianRupee,
  Smartphone,
  Zap,
  RefreshCw,
  Search,
  CheckCircle2,
  AlertTriangle,
  ArrowDownToLine,
  Sliders,
  Users,
  ShieldCheck,
  Building2,
  QrCode
} from 'lucide-react';

export const WalletAndPayoutsHub: React.FC = () => {
  const { user, isAdmin, isAuthenticated } = useAuth();
  const [usersList, setUsersList] = useState<User[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const isUserMonetized = (u: any): boolean => {
    const status = u?.monetization?.monetizationStatus;
    return Boolean(u?.monetization?.isEnabled === true || status === 'active' || status === 'approved');
  };

  // Fetch registered creators/users (Admin gets all monetized accounts; regular user gets ONLY their own wallet)
  const loadUsers = async () => {
    if (!isAuthenticated || !user) {
      setUsersList([]);
      setSelectedUserId('');
      setSelectedUser(null);
      setLoadingUsers(false);
      return;
    }

    setLoadingUsers(true);
    if (!isAdmin) {
      try {
        const res = await api.getMonetization(user.id);
        const selfUser: User = {
          ...user,
          monetization: res?.success && res.data ? res.data : user.monetization
        };
        setUsersList([selfUser]);
        setSelectedUserId(selfUser.id);
        setSelectedUser(selfUser);
      } catch (err) {
        console.error('Failed to load personal wallet:', err);
        setUsersList([user]);
        setSelectedUserId(user.id);
        setSelectedUser(user);
      } finally {
        setLoadingUsers(false);
      }
      return;
    }

    try {
      const res = await api.getAdminUsers();
      if (res.success && res.data && Array.isArray(res.data) && res.data.length > 0) {
        const monetizedOnly = res.data.filter(isUserMonetized);
        setUsersList(monetizedOnly);
        if (!selectedUserId) {
          const current = user ? monetizedOnly.find((u: any) => u.id === user.id || u.email === user.email) : null;
          const chosen = current || monetizedOnly[0] || null;
          setSelectedUserId(chosen ? chosen.id : '');
          setSelectedUser(chosen);
        } else {
          const matched = monetizedOnly.find((u: any) => u.id === selectedUserId) || monetizedOnly[0] || null;
          setSelectedUserId(matched ? matched.id : '');
          setSelectedUser(matched);
        }
      } else {
        setUsersList([]);
        setSelectedUserId('');
        setSelectedUser(null);
      }
    } catch (err) {
      console.error('Admin users fetch failed:', err);
      setUsersList([]);
      setSelectedUserId('');
      setSelectedUser(null);
    } finally {
      setLoadingUsers(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, [refreshKey, isAuthenticated, isAdmin, user?.id]);

  const handleSelectUser = (u: User) => {
    if (!isAdmin && u.id !== user?.id) return;
    setSelectedUserId(u.id);
    setSelectedUser(u);
  };

  const filteredUsers = usersList.filter(u => {
    if (!isUserMonetized(u)) return false;
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.id.toLowerCase().includes(q)
    );
  });

  if (!isAuthenticated || !user) {
    return (
      <div className="p-8 text-center rounded-3xl bg-slate-900 border border-slate-800 space-y-3">
        <Wallet className="w-10 h-10 text-emerald-400 mx-auto" />
        <h2 className="text-lg font-bold text-white">Sign In Required</h2>
        <p className="text-xs text-slate-400 max-w-md mx-auto">
          Apna wallet balance, earnings aur withdrawal details dekhne ke liye pehle apne account se login karein.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* ---------------- BANNER HEADER ---------------- */}
      <div className="p-5 sm:p-6 rounded-3xl bg-gradient-to-r from-emerald-950/60 via-slate-900 to-indigo-950/50 border border-emerald-500/30 shadow-xl space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-emerald-600 to-cyan-500 flex items-center justify-center text-white shadow-lg shadow-emerald-600/30">
                <Wallet className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight flex items-center gap-2">
                  <span>{isAdmin ? 'Total Earnings & Payouts Hub' : 'My Total Earnings & Payouts'}</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] bg-emerald-500 text-slate-950 font-extrabold uppercase">
                    {isAdmin ? 'Monetized Only' : 'Personal Account'}
                  </span>
                </h1>
                <p className="text-xs text-slate-300">
                  {isAdmin
                    ? 'Har monetize creator ki Masti Video App earning unke same User ID ke Total Earnings mein add hoti hai'
                    : 'Yahan sirf aapke apne User ID ki Total Earnings aur withdrawal history dikhti hai'}
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-center">
            <button
              type="button"
              onClick={() => setRefreshKey(prev => prev + 1)}
              className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer shadow-sm active:scale-95"
            >
              <RefreshCw className="w-3.5 h-3.5 text-cyan-400" />
              <span>{isAdmin ? 'Refresh All Earnings' : 'Refresh My Earnings'}</span>
            </button>
          </div>
        </div>

        {/* Feature Explainer Notice */}
        <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-emerald-500/20 text-xs text-slate-300 space-y-2">
          <div className="flex items-center gap-2 font-bold text-emerald-300">
            <Zap className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{isAdmin ? 'Per-User Total Earnings Sync (Masti Video App User ID Match)' : 'Private & Secure Creator Earnings'}</span>
          </div>
          <p className="text-[11px] leading-relaxed text-slate-300">
            {isAdmin
              ? <>Yahan har creator ki alag-alag earning unke <strong>Masti Video App User ID</strong> ke hisaab se seedha unki <strong>Total Earnings</strong> mein add hokar dikhti hai.</>
              : 'Aapki Total Earnings sirf aapke login User ID se linked hai. Kisi aur user ka data yahan access nahi kiya ja sakta.'}
          </p>
        </div>
      </div>

      {/* ---------------- CREATOR SELECTOR BAR (ADMIN ONLY) ---------------- */}
      {isAdmin && (
        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-indigo-400" />
              <span className="text-xs font-bold text-white uppercase tracking-wider">
                Monetized Creators ({filteredUsers.length})
              </span>
            </div>

            {/* Search box */}
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search by name, email, UID..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {/* User Horizontal Chips */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-thin">
            {filteredUsers.map((u) => {
              const isSelected = u.id === selectedUserId;
              const earningsTotal = u.monetization?.totalEarnings ?? 0;
              const isMonetized = isUserMonetized(u);

              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => handleSelectUser(u)}
                  className={`p-2 px-3 rounded-xl border shrink-0 transition-all text-left flex items-center gap-2.5 cursor-pointer active:scale-95 ${
                    isSelected
                      ? 'bg-emerald-950/70 border-emerald-500 shadow-md shadow-emerald-950/50 text-white'
                      : 'bg-slate-950/60 border-slate-800 hover:border-slate-700 text-slate-300'
                  }`}
                >
                  <div className="w-7 h-7 rounded-lg bg-indigo-600/30 text-indigo-300 flex items-center justify-center text-xs font-bold shrink-0">
                    {u.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold truncate max-w-[120px]">{u.name}</span>
                      <span className={`w-2 h-2 rounded-full ${isMonetized ? 'bg-emerald-400' : 'bg-rose-500'}`} />
                    </div>
                    <div className="flex items-center gap-1 text-[10px] font-mono text-emerald-400">
                      <IndianRupee className="w-2.5 h-2.5" />
                      <span>₹{earningsTotal.toFixed(2)}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ---------------- LIVE USER MONETIZATION & WITHDRAWAL CARD ---------------- */}
      {selectedUser ? (
        <div className="space-y-3">
          <div className="px-1 flex items-center justify-between text-xs text-slate-400">
            <span>
              {isAdmin ? 'Active Creator:' : 'Signed In Account:'} <strong className="text-white font-bold">{selectedUser.name}</strong> ({selectedUser.email})
            </span>
            <span className="font-mono text-purple-300 bg-slate-900 px-2 py-0.5 rounded border border-slate-800">
              UID: {selectedUser.id}
            </span>
          </div>

          <UserMonetizationCard
            key={selectedUser.id}
            userId={selectedUser.id}
            userName={selectedUser.name}
            userEmail={selectedUser.email}
            userAvatar={selectedUser.avatarUrl}
            initialData={selectedUser.monetization}
            onUpdate={(updated) => {
              if (isAdmin) {
                const stillMonetized = updated?.isEnabled === true || updated?.monetizationStatus === 'active' || updated?.monetizationStatus === 'approved';
                if (!stillMonetized) {
                  const next = usersList.filter(u => u.id !== selectedUser.id);
                  setUsersList(next);
                  setSelectedUser(next[0] || null);
                  setSelectedUserId(next[0]?.id || '');
                } else {
                  setSelectedUser(prev => prev ? { ...prev, monetization: updated } : null);
                  setUsersList(prev => prev.map(u => u.id === selectedUser.id ? { ...u, monetization: updated } : u));
                }
              } else {
                setSelectedUser(prev => prev ? { ...prev, monetization: updated } : null);
                setUsersList(prev => prev.map(u => u.id === selectedUser.id ? { ...u, monetization: updated } : u));
              }
            }}
            canControl={isAdmin}
          />
        </div>
      ) : (
        <div className="p-8 text-center rounded-2xl bg-slate-900 border border-slate-800 text-slate-400 text-xs">
          {loadingUsers
            ? 'Loading wallet data...'
            : 'Abhi kisi user ka Masti Video App par Monetization ENABLE nahi hai. Sirf monetize enable accounts yahan dikhenge.'}
        </div>
      )}
    </div>
  );
};
