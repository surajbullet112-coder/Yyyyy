// @ts-nocheck
import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { api, formatDate } from '../services/api.js';
import { useAuth } from '../context/AuthContext.js';
import { PayoutTransaction, TransactionHistoryEntry } from '../types.js';
import {
  IndianRupee,
  CheckCircle2,
  XCircle,
  Clock,
  RefreshCw,
  Search,
  AlertCircle,
  Smartphone,
  CreditCard,
  TrendingUp,
  Building2,
  Check,
  X,
  Copy,
  ExternalLink,
  ShieldCheck,
  QrCode,
  FileText,
  Trash2,
  Calendar,
  Lock,
  Users,
  History
} from 'lucide-react';

export const WithdrawalRequests: React.FC = () => {
  const { isAdmin, isAuthenticated, user } = useAuth();
  const [requests, setRequests] = useState<(PayoutTransaction & { userName?: string; userEmail?: string; avatarUrl?: string })[]>([]);
  const [transactionHistory, setTransactionHistory] = useState<TransactionHistoryEntry[]>([]);
  const [viewMode, setViewMode] = useState<'requests' | 'history'>('requests');
  const [selectedHistoryGroupKey, setSelectedHistoryGroupKey] = useState<string>('ALL');
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<'all' | 'pending' | 'completed' | 'rejected' | 'bank' | 'upi'>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  
  // Modal state for approving
  const [approvingItem, setApprovingItem] = useState<(PayoutTransaction & { userName?: string }) | null>(null);
  const [txnRef, setTxnRef] = useState('');
  const [processingAction, setProcessingAction] = useState(false);
  
  // State for rejection
  const [rejectingItem, setRejectingItem] = useState<(PayoutTransaction & { userName?: string }) | null>(null);

  // State for full detail modal
  const [selectedReceipt, setSelectedReceipt] = useState<(PayoutTransaction & { userName?: string; userEmail?: string; avatarUrl?: string }) | null>(null);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; title: string; message: string } | null>(null);

  const showToast = (type: 'success' | 'error', title: string, message: string) => {
    setToast({ type, title, message });
    setTimeout(() => setToast(null), 4000);
  };

  const copyToClipboard = (text: string, label: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedKey(label);
    showToast('success', 'Copied!', `${label} clipboard par copy ho gaya.`);
    setTimeout(() => setCopiedKey(null), 2500);
  };

  const copyAllDetails = (r: PayoutTransaction) => {
    const isBank = r.method === 'bank_transfer' || r.method === 'bank';
    const panStatusLabel = r.panVerified || r.panVerificationStatus === 'verified'
      ? 'VERIFIED'
      : (r.panVerificationStatus || (r.panNumber ? 'PENDING' : 'UNVERIFIED')).toUpperCase();
    const lines = [
      `[Masti Video Payout Request]`,
      `Amount: ₹${Number(r.amount || 0).toFixed(2)}`,
      `Original Name: ${r.originalName || r.accountHolderName || r.userName || 'Creator'}`,
      `Account Holder: ${r.accountHolderName || r.originalName || r.userName || 'Creator'}`,
    ];
    if (isBank || r.bankName || r.accountNumber || r.ifsc) {
      lines.push(`Bank Name: ${r.bankName || 'N/A'}`);
      lines.push(`Account Number: ${r.accountNumber || 'N/A'}`);
      lines.push(`IFSC Code: ${r.ifsc || 'N/A'}`);
    }
    if (r.phonepeUpiId || r.upiId) {
      if (r.phonepeUpiId) lines.push(`PhonePe UPI ID: ${r.phonepeUpiId}`);
      if (r.upiId && r.upiId !== r.phonepeUpiId) lines.push(`UPI ID: ${r.upiId}`);
    } else if (!isBank) {
      lines.push(`UPI ID: ${r.accountInfo}`);
    }
    lines.push(`PAN Number: ${r.panNumber || 'Not Provided'}`);
    if (r.panHolderName) lines.push(`PAN Holder Name: ${r.panHolderName}`);
    lines.push(`PAN Verification: ${panStatusLabel}`);
    if (r.country || r.state || r.district || r.post || r.zipCode) {
      lines.push(`Address: ${[r.post ? `Post: ${r.post}` : '', r.district ? `District: ${r.district}` : '', r.state ? `State: ${r.state}` : '', r.country || '', r.zipCode ? `ZIP: ${r.zipCode}` : ''].filter(Boolean).join(', ')}`);
    }
    if (r.mobileNumber) lines.push(`Mobile Number: ${r.mobileNumber}`);
    if (r.gmailAddress || r.userEmail) lines.push(`Gmail Address: ${r.gmailAddress || r.userEmail}`);
    lines.push(`User ID: ${r.userId}`);
    lines.push(`Ref / UTR: ${r.transactionRef}`);

    navigator.clipboard.writeText(lines.join('\n'));
    showToast('success', 'All Details Copied', 'Bank, PhonePe UPI, PAN Verification, Address, Mobile aur Gmail details copy ho gaya hai.');
  };

  const loadRequests = async () => {
    if (!isAuthenticated || !user) {
      setRequests([]);
      setTransactionHistory([]);
      setSelectedIds([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [res, histRes] = await Promise.all([
        api.getPayoutRequests(),
        api.getTransactionHistory().catch(() => ({ success: false, data: [] }))
      ]);
      if (res.success && res.data) {
        setRequests(res.data);
      } else {
        setRequests([]);
        showToast('error', 'Failed to fetch', res.error || 'Unable to load withdrawal requests.');
      }
      if (histRes && histRes.success && Array.isArray(histRes.data)) {
        setTransactionHistory(histRes.data);
      }
    } catch (err: any) {
      showToast('error', 'Error', err.message || 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRequests();
  }, [isAuthenticated, user?.id]);

  const handleApprove = async () => {
    if (!approvingItem) return;
    setProcessingAction(true);
    try {
      const ref = txnRef.trim() || 'MB_REF_' + Math.floor(100000000 + Math.random() * 900000000);
      const res = await api.updatePayoutStatus(approvingItem.id, 'completed', ref);
      if (res.success && res.data) {
        setRequests(prev => prev.map(r => r.id === approvingItem.id ? { ...r, ...res.data } : r));
        // Refresh permanent transaction history immediately so user's named ledger updates
        api.getTransactionHistory().then(h => {
          if (h?.success && Array.isArray(h.data)) {
            setTransactionHistory(h.data);
          }
        }).catch(() => {});
        showToast('success', 'Request Approved', `Payout request for ₹${approvingItem.amount.toFixed(2)} approved aur permanent Transaction History me save ho gaya!`);
        setApprovingItem(null);
        setTxnRef('');
      } else {
        showToast('error', 'Approval Failed', res.error || 'Could not approve.');
      }
    } catch (err: any) {
      showToast('error', 'Error', err.message);
    } finally {
      setProcessingAction(false);
    }
  };

  const handleReject = async () => {
    if (!rejectingItem) return;
    setProcessingAction(true);
    try {
      const res = await api.updatePayoutStatus(rejectingItem.id, 'rejected');
      if (res.success && res.data) {
        setRequests(prev => prev.map(r => r.id === rejectingItem.id ? { ...r, ...res.data } : r));
        showToast('success', 'Request Rejected', `Payout request for ₹${rejectingItem.amount.toFixed(2)} has been rejected. Refund sent to creator's wallet.`);
        setRejectingItem(null);
      } else {
        showToast('error', 'Rejection Failed', res.error || 'Could not reject.');
      }
    } catch (err: any) {
      showToast('error', 'Error', err.message);
    } finally {
      setProcessingAction(false);
    }
  };

  const handleDeletePayout = async (id: string) => {
    try {
      const res = await api.deletePayoutRequest(id);
      if (res.success) {
        setRequests(prev => prev.filter(r => r.id !== id));
        showToast('success', 'Deleted', 'Withdrawal request successfully delete ho gayi.');
      } else {
        showToast('error', 'Error', res.error || 'Could not delete.');
      }
    } catch (err: any) {
      showToast('error', 'Error', err.message);
    }
  };

  const handleVerifyPan = async (payoutId: string, verified: boolean) => {
    setProcessingAction(true);
    try {
      const status = verified ? 'verified' : 'rejected';
      const res = await api.verifyPayoutPan(payoutId, verified, status);
      if (res.success && res.data) {
        setRequests(prev => prev.map(r => r.id === payoutId ? { ...r, ...res.data } : r));
        if (selectedReceipt && selectedReceipt.id === payoutId) {
          setSelectedReceipt(prev => prev ? { ...prev, ...res.data } : prev);
        }
        api.getTransactionHistory().then(h => {
          if (h?.success && Array.isArray(h.data)) {
            setTransactionHistory(h.data);
          }
        }).catch(() => {});
        showToast('success', verified ? 'PAN Verified' : 'PAN Rejected', res.message || 'PAN verification updated.');
      } else {
        showToast('error', 'Error', res.error || 'Could not update PAN verification.');
      }
    } catch (err: any) {
      showToast('error', 'Error', err.message || 'Failed to update PAN status.');
    } finally {
      setProcessingAction(false);
    }
  };

  // Filters and search
  const filteredRequests = requests.filter(r => {
    let matchesFilter = true;
    if (activeFilter === 'pending' || activeFilter === 'completed' || activeFilter === 'rejected') {
      matchesFilter = r.status === activeFilter;
    } else if (activeFilter === 'bank') {
      matchesFilter = r.method === 'bank_transfer' || r.method === 'bank';
    } else if (activeFilter === 'upi') {
      matchesFilter = r.method === 'upi' || r.method === 'paytm' || r.method === 'phonepe';
    }

    const searchLower = searchQuery.toLowerCase().trim();
    if (!searchLower) return matchesFilter;

    const matchesSearch = 
      (r.userName || '').toLowerCase().includes(searchLower) ||
      (r.originalName || '').toLowerCase().includes(searchLower) ||
      (r.accountHolderName || '').toLowerCase().includes(searchLower) ||
      (r.bankName || '').toLowerCase().includes(searchLower) ||
      (r.accountNumber || '').toLowerCase().includes(searchLower) ||
      (r.ifsc || '').toLowerCase().includes(searchLower) ||
      (r.upiId || '').toLowerCase().includes(searchLower) ||
      (r.phonepeUpiId || '').toLowerCase().includes(searchLower) ||
      (r.panNumber || '').toLowerCase().includes(searchLower) ||
      (r.panHolderName || '').toLowerCase().includes(searchLower) ||
      (r.mobileNumber || '').toLowerCase().includes(searchLower) ||
      (r.gmailAddress || '').toLowerCase().includes(searchLower) ||
      (r.country || '').toLowerCase().includes(searchLower) ||
      (r.state || '').toLowerCase().includes(searchLower) ||
      (r.district || '').toLowerCase().includes(searchLower) ||
      (r.post || '').toLowerCase().includes(searchLower) ||
      (r.zipCode || '').toLowerCase().includes(searchLower) ||
      (r.userEmail || '').toLowerCase().includes(searchLower) ||
      (r.accountInfo || '').toLowerCase().includes(searchLower) ||
      r.id.toLowerCase().includes(searchLower) ||
      (r.userId || '').toLowerCase().includes(searchLower) ||
      (r.transactionRef || '').toLowerCase().includes(searchLower);
    
    return matchesFilter && matchesSearch;
  });

  const totalPendingAmount = requests
    .filter(r => r.status === 'pending')
    .reduce((sum, r) => sum + r.amount, 0);

  const totalApprovedAmount = transactionHistory.length > 0
    ? transactionHistory.reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0)
    : requests.filter(r => r.status === 'completed').reduce((sum, r) => sum + r.amount, 0);

  // Build separate Name-wise Transaction History Lists ("har user ke naam se alag-alag list")
  const filteredHistory = transactionHistory.filter(tx => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      (tx.userName || '').toLowerCase().includes(q) ||
      (tx.originalName || '').toLowerCase().includes(q) ||
      (tx.accountHolderName || '').toLowerCase().includes(q) ||
      (tx.userEmail || '').toLowerCase().includes(q) ||
      (tx.gmailAddress || '').toLowerCase().includes(q) ||
      (tx.mobileNumber || '').toLowerCase().includes(q) ||
      (tx.phonepeUpiId || '').toLowerCase().includes(q) ||
      (tx.panNumber || '').toLowerCase().includes(q) ||
      (tx.district || '').toLowerCase().includes(q) ||
      (tx.state || '').toLowerCase().includes(q) ||
      (tx.zipCode || '').toLowerCase().includes(q) ||
      (tx.transactionRef || '').toLowerCase().includes(q) ||
      (tx.fullDateLabel || '').toLowerCase().includes(q) ||
      (tx.month || '').toLowerCase().includes(q) ||
      (tx.year || '').toLowerCase().includes(q)
    );
  });

  const historyGroupsMap = new Map<string, {
    key: string;
    userId: string;
    displayName: string;
    userEmail: string;
    avatarUrl: string;
    totalPaid: number;
    items: TransactionHistoryEntry[];
  }>();

  for (const tx of filteredHistory) {
    const mastiAppName = (tx.userName && tx.userName.trim()) || tx.accountHolderName || 'Masti Creator';
    const key =
      tx.accountKey ||
      ((tx.userId && tx.userId !== 'usr_anonymous')
        ? tx.userId.toLowerCase()
        : (tx.userEmail ? `email:${tx.userEmail.toLowerCase()}` : `name:${mastiAppName.toLowerCase()}`));

    const existing = historyGroupsMap.get(key);
    if (existing) {
      existing.items.push(tx);
      existing.totalPaid += Number(tx.amount) || 0;
      if (!existing.avatarUrl && tx.avatarUrl) existing.avatarUrl = tx.avatarUrl;
      if (!existing.userEmail && tx.userEmail) existing.userEmail = tx.userEmail;
    } else {
      historyGroupsMap.set(key, {
        key,
        userId: tx.userId,
        displayName: mastiAppName,
        userEmail: tx.userEmail || '',
        avatarUrl: tx.avatarUrl || '',
        totalPaid: Number(tx.amount) || 0,
        items: [tx]
      });
    }
  }
  const historyGroups = Array.from(historyGroupsMap.values());
  const visibleHistoryGroups = selectedHistoryGroupKey === 'ALL'
    ? historyGroups
    : historyGroups.filter(g => g.key === selectedHistoryGroupKey);

  return (
    <div className="w-full max-w-full min-w-0 space-y-4 sm:space-y-6">
      {/* Toast Notification */}
      {toast && (
        <div className={`fixed top-5 right-5 z-[250] flex items-center gap-3 px-4 py-3 rounded-2xl border shadow-2xl animate-in slide-in-from-top-4 duration-300 ${
          toast.type === 'success' 
            ? 'bg-emerald-950/95 text-emerald-300 border-emerald-500/40' 
            : 'bg-rose-950/95 text-rose-300 border-rose-500/40'
        }`}>
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <div>
            <h4 className="font-bold text-xs text-white">{toast.title}</h4>
            <p className="text-[11px] leading-snug mt-0.5">{toast.message}</p>
          </div>
        </div>
      )}

      {/* Header Banner */}
      <div className="p-4 sm:p-6 rounded-2xl sm:rounded-3xl bg-gradient-to-r from-violet-950/70 via-slate-900 to-indigo-950/70 border border-violet-500/30 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-tr from-violet-500 to-indigo-500 flex items-center justify-center text-white shadow-lg shadow-violet-500/25 font-black shrink-0">
              <IndianRupee className="w-6 h-6 stroke-[2.5]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-lg sm:text-2xl font-black text-white tracking-tight">
                  {isAdmin ? 'Creator Withdrawal Requests' : 'My Withdrawal Requests'}
                </h1>
                <span className="hidden sm:inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-violet-500/20 text-violet-300 border border-violet-500/30">
                  {isAdmin ? 'Bank & UPI Live' : 'Personal Payout History'}
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-slate-300 mt-0.5">
                {isAdmin
                  ? <>Masti Video App ke users ke paise nikaalne ke sabhi requests: <strong>Amount, Naam, Bank Name, Account Number, IFSC (FCI) aur UPI ID</strong> yahan real-time dikhte hain.</>
                  : 'Yahan sirf aapke apne account ke withdrawal requests aur unka status dikhta hai. Approve/Delete sirf Admin kar sakta hai.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={loadRequests}
            disabled={loading}
            className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer self-start sm:self-auto shrink-0 shadow-sm active:scale-95"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-indigo-400 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Requests</span>
          </button>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-950/60 border border-slate-800 flex items-center justify-between gap-2">
            <div>
              <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">Pending Requests</span>
              <span className="text-xl sm:text-2xl font-black text-amber-400 mt-0.5 block">
                {requests.filter(r => r.status === 'pending').length} Requests
              </span>
            </div>
            <div className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-400 text-xs font-bold border border-amber-500/30 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              <span>Review</span>
            </div>
          </div>

          <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-950/60 border border-slate-800 flex items-center justify-between gap-2">
            <div>
              <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">Total Pending Amount</span>
              <span className="text-xl sm:text-2xl font-black text-rose-400 mt-0.5 block">
                ₹{totalPendingAmount.toFixed(2)}
              </span>
            </div>
            <div className="w-8 h-8 rounded-xl bg-rose-500/10 flex items-center justify-center text-rose-400 font-black text-xs border border-rose-500/20">
              ⏳
            </div>
          </div>

          <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-950/60 border border-slate-800 flex items-center justify-between gap-2">
            <div>
              <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">Total Paid Out Amount</span>
              <span className="text-xl sm:text-2xl font-black text-emerald-400 mt-0.5 block">
                ₹{totalApprovedAmount.toFixed(2)}
              </span>
            </div>
            <div className="w-8 h-8 rounded-xl bg-emerald-500/10 flex items-center justify-center text-emerald-400 font-black text-xs border border-emerald-500/20">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
        </div>
        {/* Mode Switcher: Withdrawal Requests vs Permanent Named Transaction History */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-violet-500/20">
          <button
            type="button"
            onClick={() => setViewMode('requests')}
            className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all flex items-center gap-2 cursor-pointer ${
              viewMode === 'requests'
                ? 'bg-violet-600 text-white border-violet-400 shadow-lg shadow-violet-600/25'
                : 'bg-slate-950/70 text-slate-300 border-slate-800 hover:bg-slate-900'
            }`}
          >
            <IndianRupee className="w-3.5 h-3.5" />
            <span>Withdrawal Requests</span>
            <span className="px-1.5 py-0.5 rounded bg-black/30 text-[10px] font-mono">{requests.length}</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode('history')}
            className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all flex items-center gap-2 cursor-pointer ${
              viewMode === 'history'
                ? 'bg-emerald-600 text-slate-950 border-emerald-400 shadow-lg shadow-emerald-600/25'
                : 'bg-slate-950/70 text-emerald-300 border-emerald-500/30 hover:bg-emerald-950/40'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Transaction History (By Name • Permanent)</span>
            <span className="px-1.5 py-0.5 rounded bg-black/25 text-[10px] font-mono">{transactionHistory.length}</span>
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-3.5 sm:p-4 rounded-2xl bg-slate-900 border border-slate-800">
        {viewMode === 'requests' ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'all', label: 'All Requests' },
              { id: 'pending', label: 'Pending' },
              { id: 'completed', label: 'Approved (Paid)' },
              { id: 'rejected', label: 'Rejected' },
              { id: 'bank', label: '🏦 Bank' },
              { id: 'upi', label: '⚡ UPI' },
            ].map(tab => {
              const isActive = activeFilter === tab.id;
              const count = requests.filter(r => {
                if (tab.id === 'all') return true;
                if (tab.id === 'bank') return r.method === 'bank_transfer' || r.method === 'bank';
                if (tab.id === 'upi') return r.method === 'upi' || r.method === 'paytm' || r.method === 'phonepe';
                return r.status === tab.id;
              }).length;
              
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveFilter(tab.id as any)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border cursor-pointer ${
                    isActive
                      ? 'bg-violet-600 text-white border-violet-500 shadow-md shadow-violet-600/20'
                      : 'bg-slate-950 text-slate-400 border-slate-800 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className={`ml-1.5 px-1.5 py-0.2 rounded-md text-[9px] font-mono font-black ${
                    isActive ? 'bg-violet-800 text-violet-100' : 'bg-slate-900 text-slate-500'
                  }`}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
            <Lock className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Permanent Ledger — Approved transactions kabhi delete nahi ho sakte ({historyGroups.length} User Lists)</span>
          </div>
        )}

        {/* Search */}
        <div className="relative md:max-w-sm w-full">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Name, PAN Card, A/C No, IFSC, UPI, Month..."
            className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-4 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-violet-500 focus:ring-1 focus:ring-violet-500 transition-all font-mono"
          />
        </div>
      </div>

      {/* Main Table / Mobile Responsive List */}
      {!isAuthenticated ? (
        <div className="p-8 sm:p-12 text-center rounded-2xl border border-slate-800 bg-slate-950 text-slate-400">
          <div className="flex flex-col items-center justify-center gap-2 max-w-sm mx-auto">
            <ShieldCheck className="w-9 h-9 text-violet-400" />
            <p className="font-bold text-white text-sm">Sign In Required</p>
            <p className="text-xs text-slate-400 leading-relaxed">
              Apne withdrawal requests aur payout status dekhne ke liye pehle login karein.
            </p>
          </div>
        </div>
      ) : viewMode === 'history' ? (
        <div className="space-y-4">
          {/* Name-Wise Grouped Folders / Lists Selector */}
          <div className="p-4 rounded-2xl bg-slate-900 border border-emerald-500/25 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-emerald-400" />
                <span>Approved User Transaction Lists (Masti App ID Naam + DP)</span>
              </h3>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 self-start sm:self-auto">
                <Lock className="w-3 h-3" />
                <span>Permanent • Delete Blocked</span>
              </span>
            </div>

            {historyGroups.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedHistoryGroupKey('ALL')}
                  className={`px-3 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    selectedHistoryGroupKey === 'ALL'
                      ? 'bg-emerald-600 text-slate-950 border-emerald-400'
                      : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  All Accounts ({historyGroups.length})
                </button>
                {historyGroups.map(group => (
                  <button
                    key={group.key}
                    type="button"
                    onClick={() => setSelectedHistoryGroupKey(group.key)}
                    className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-all flex items-center gap-2 cursor-pointer ${
                      selectedHistoryGroupKey === group.key
                        ? 'bg-emerald-600 text-slate-950 border-emerald-400'
                        : 'bg-slate-950 text-slate-200 border-slate-800 hover:border-emerald-500/40'
                    }`}
                  >
                    <span className="w-5 h-5 rounded-lg overflow-hidden bg-slate-800 border border-white/15 flex items-center justify-center text-[10px] font-black shrink-0">
                      {group.avatarUrl ? (
                        <img
                          src={group.avatarUrl}
                          alt={group.displayName}
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(group.displayName)}`;
                          }}
                        />
                      ) : (
                        group.displayName.charAt(0).toUpperCase()
                      )}
                    </span>
                    <span>{group.displayName}</span>
                    <span className="px-1.5 py-0.5 rounded bg-black/25 text-[10px] font-mono">
                      {group.items.length} • ₹{group.totalPaid.toFixed(0)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {visibleHistoryGroups.length === 0 ? (
            <div className="p-10 text-center rounded-2xl border border-slate-800 bg-slate-950 text-slate-400 space-y-2">
              <History className="w-9 h-9 text-slate-600 mx-auto" />
              <p className="font-bold text-slate-200 text-sm">Abhi Koi Approved Transaction History Nahi Hai</p>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Jab koi Masti Video withdrawal request Approve hogi, us user ke Masti Video App ID ke Naam aur DP ke sath Date, Month, Year aur PAN Card wali permanent history list yahan automatically ban jayegi.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {visibleHistoryGroups.map(group => (
                <div key={group.key} className="rounded-2xl border border-emerald-500/25 bg-slate-950 overflow-hidden shadow-xl">
                  {/* Group User Name & Masti Video App DP Header */}
                  <div className="p-4 bg-gradient-to-r from-emerald-950/50 via-slate-900 to-slate-900 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-12 rounded-2xl border-2 border-emerald-500/40 overflow-hidden bg-slate-950 flex items-center justify-center font-black text-emerald-300 shrink-0 shadow-md">
                        {group.avatarUrl ? (
                          <img
                            src={group.avatarUrl}
                            alt={group.displayName}
                            className="w-full h-full object-cover"
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).src = `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(group.displayName)}`;
                            }}
                          />
                        ) : (
                          group.displayName.charAt(0).toUpperCase()
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-black text-white text-sm sm:text-base truncate">{group.displayName}</h4>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                            {group.items.length} Approved
                          </span>
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-violet-500/15 text-violet-300 border border-violet-500/30">
                            Masti ID: {group.userId}
                          </span>
                        </div>
                        {group.userEmail && (
                          <span className="text-[11px] font-mono text-slate-400 block truncate">{group.userEmail}</span>
                        )}
                      </div>
                    </div>

                    <div className="text-left sm:text-right shrink-0">
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">Total Approved Paid</span>
                      <span className="text-lg font-black text-emerald-400 font-mono">₹{group.totalPaid.toFixed(2)}</span>
                    </div>
                  </div>

                  {/* Permanent Entries List */}
                  <div className="divide-y divide-slate-800/80">
                    {group.items.map(tx => (
                      <div key={tx.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs hover:bg-slate-900/40 transition-colors">
                        <div className="space-y-1.5 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-black text-emerald-400 text-sm">₹{Number(tx.amount).toFixed(2)}</span>
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                              <Calendar className="w-3 h-3" />
                              <span>Date: {tx.day} | Month: {tx.month} | Year: {tx.year}</span>
                            </span>
                            {tx.panNumber && (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                PAN: {tx.panNumber}{tx.panHolderName ? ` (${tx.panHolderName})` : ''}
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold bg-slate-900 text-emerald-300 border border-emerald-500/30">
                              <Lock className="w-2.5 h-2.5" />
                              <span>Permanent Record</span>
                            </span>
                          </div>

                          <div className="text-[11px] text-slate-300 font-mono break-all">
                            {tx.accountInfo}
                          </div>

                          <div className="flex flex-wrap items-center gap-3 text-[10px] text-slate-400">
                            <span>Approved On: <strong className="text-slate-200">{tx.fullDateLabel}</strong></span>
                            {tx.originalName && <span>Original Naam: <strong className="text-white">{tx.originalName}</strong></span>}
                            {tx.phonepeUpiId && <span>PhonePe UPI: <strong className="text-violet-300 font-mono">{tx.phonepeUpiId}</strong></span>}
                            {tx.panVerificationStatus && (
                              <span className={`font-bold uppercase ${tx.panVerified ? 'text-emerald-400' : 'text-amber-300'}`}>
                                PAN {tx.panVerified ? 'Verified ✓' : tx.panVerificationStatus}
                              </span>
                            )}
                            {tx.mobileNumber && <span>Mobile: <strong className="text-slate-200 font-mono">{tx.mobileNumber}</strong></span>}
                            {(tx.gmailAddress || tx.userEmail) && <span>Gmail: <strong className="text-cyan-300">{tx.gmailAddress || tx.userEmail}</strong></span>}
                            {(tx.district || tx.state || tx.post || tx.zipCode || tx.country) && (
                              <span>Address: <strong className="text-slate-200">{[tx.post, tx.district, tx.state, tx.country, tx.zipCode].filter(Boolean).join(', ')}</strong></span>
                            )}
                            <span>Method: <strong className="uppercase text-slate-200">{tx.method.replace('_', ' ')}</strong></span>
                            <span>UTR / Ref: <strong className="font-mono text-cyan-300 select-all">{tx.transactionRef}</strong></span>
                            <span>UID: <strong className="font-mono text-violet-300">{tx.userId}</strong></span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => copyToClipboard(
                              `[${group.displayName}]\nMasti ID: ${tx.userId}\nAmount: ₹${Number(tx.amount).toFixed(2)}\nDate: ${tx.day} ${tx.month} ${tx.year}\nPAN: ${tx.panNumber || 'N/A'}\nAccount: ${tx.accountInfo}\nUTR: ${tx.transactionRef}`,
                              'Transaction Record'
                            )}
                            className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
                          >
                            <Copy className="w-3 h-3 text-indigo-400" />
                            <span>Copy</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
      <div className="rounded-2xl border border-slate-800 bg-slate-950 overflow-hidden shadow-xl">
        {filteredRequests.length === 0 ? (
          <div className="p-8 sm:p-12 text-center text-slate-500">
            <div className="flex flex-col items-center justify-center gap-2 max-w-sm mx-auto">
              <AlertCircle className="w-9 h-9 text-slate-600" />
              <p className="font-bold text-slate-300 text-sm">Koi Withdrawal Request Nahi Mili</p>
              <p className="text-xs text-slate-400 leading-relaxed">
                {isAdmin
                  ? 'Masti Video App par jab koi user Bank ya UPI se withdraw karega, to unka Amount, Naam, Account Number, Bank Name, IFSC aur UPI yahan aa jayega.'
                  : 'Abhi aapke account me koi withdrawal request nahi hai.'}
              </p>
            </div>
          </div>
        ) : (
          <>
            {/* Mobile View: High-Density Card with Labeled Fields */}
            <div className="lg:hidden divide-y divide-slate-800/80">
              {filteredRequests.map(r => {
                const isBank = r.method === 'bank_transfer' || r.method === 'bank';
                const holderName = r.accountHolderName || r.userName || 'Masti Creator';
                const mastiAppName = (r.userName && r.userName.trim()) || holderName;
                const bankName = r.bankName || (isBank ? 'Bank Transfer' : undefined);

                return (
                  <div key={r.id} className="p-4 space-y-3 text-xs bg-slate-950">
                    {/* Top Row: User + Amount */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="relative w-10 h-10 rounded-2xl border-2 border-violet-500/40 overflow-hidden bg-slate-900 shrink-0">
                          {r.avatarUrl ? (
                            <img
                              src={r.avatarUrl}
                              alt={mastiAppName}
                              className="w-full h-full object-cover"
                              onError={(e) => {
                                (e.currentTarget as HTMLImageElement).src = `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(mastiAppName)}`;
                              }}
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-violet-600 to-indigo-700 text-white font-extrabold text-xs">
                              {mastiAppName.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}
                            </div>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="font-extrabold text-white text-sm truncate flex items-center gap-1.5">
                            <span>{mastiAppName}</span>
                          </div>
                          <div className="text-[10px] text-violet-400 font-mono font-bold truncate">
                            UID: {r.userId}
                          </div>
                          {r.userEmail && (
                            <div className="text-[10px] text-slate-500 truncate">
                              {r.userEmail}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Amount & Status */}
                      <div className="text-right shrink-0 space-y-1">
                        <div className="inline-flex items-center gap-0.5 font-black text-emerald-400 text-base">
                          <IndianRupee className="w-4 h-4" />
                          <span>{r.amount.toFixed(2)}</span>
                        </div>
                        <div>
                          <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase border ${
                            r.status === 'pending'
                              ? 'bg-amber-500/15 text-amber-300 border-amber-500/30 animate-pulse'
                              : r.status === 'completed'
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                          }`}>
                            {r.status === 'completed' ? 'APPROVED / PAID' : r.status === 'pending' ? 'PENDING' : 'REJECTED'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Detailed Payment Block (All required fields visibly labeled) */}
                    <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
                      <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
                        <span className="font-bold text-[10px] uppercase text-slate-300 flex items-center gap-1.5">
                          {isBank ? <Building2 className="w-3.5 h-3.5 text-blue-400" /> : <QrCode className="w-3.5 h-3.5 text-indigo-400" />}
                          <span>{isBank ? '🏦 Bank Transfer' : '⚡ UPI Payment'}</span>
                        </span>
                        <span className="text-[10px] text-slate-400">{formatDate(r.createdAt)}</span>
                      </div>

                      {/* Original Naam & Holder */}
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-[11px] text-slate-400">Original Naam / Holder:</span>
                        <span className="font-bold text-white text-right">
                          {r.originalName || holderName}
                          {r.originalName && r.accountHolderName && r.originalName !== r.accountHolderName ? ` (${r.accountHolderName})` : ''}
                        </span>
                      </div>

                      {(isBank || r.accountNumber || r.ifsc || r.bankName) && (
                        <>
                          {/* Bank Name */}
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="text-[11px] text-slate-400">Bank Name (Bank Ka Naam):</span>
                            <span className="font-bold text-indigo-300 text-right">{bankName || 'State Bank of India'}</span>
                          </div>

                          {/* Account Number */}
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="text-[11px] text-slate-400">Account Number:</span>
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-bold text-white bg-slate-950 px-2 py-0.5 rounded border border-slate-800 select-all">
                                {r.accountNumber || r.accountInfo}
                              </span>
                              {r.accountNumber && (
                                <button
                                  type="button"
                                  onClick={() => copyToClipboard(r.accountNumber!, 'Account Number')}
                                  className="p-1 text-slate-400 hover:text-white rounded bg-slate-800"
                                  title="Copy Account Number"
                                >
                                  {copiedKey === 'Account Number' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                                </button>
                              )}
                            </div>
                          </div>

                          {/* IFSC Code */}
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="text-[11px] text-slate-400">IFSC Code (FCI / IFSC):</span>
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-bold text-amber-300 bg-slate-950 px-2 py-0.5 rounded border border-slate-800 select-all">
                                {r.ifsc || 'N/A'}
                              </span>
                              {r.ifsc && (
                                <button
                                  type="button"
                                  onClick={() => copyToClipboard(r.ifsc!, 'IFSC Code')}
                                  className="p-1 text-slate-400 hover:text-white rounded bg-slate-800"
                                  title="Copy IFSC Code"
                                >
                                  {copiedKey === 'IFSC Code' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                                </button>
                              )}
                            </div>
                          </div>
                        </>
                      )}

                      {(r.phonepeUpiId || r.upiId || !isBank) && (
                        /* PhonePe / UPI ID */
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-[11px] text-slate-400">
                            {r.phonepeUpiId || r.method === 'phonepe' ? 'PhonePe UPI ID:' : 'UPI ID:'}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-bold text-violet-300 bg-slate-950 px-2 py-0.5 rounded border border-slate-800 select-all break-all">
                              {r.phonepeUpiId || r.upiId || r.accountInfo}
                            </span>
                            <button
                              type="button"
                              onClick={() => copyToClipboard(r.phonepeUpiId || r.upiId || r.accountInfo, 'PhonePe / UPI ID')}
                              className="p-1 text-slate-400 hover:text-white rounded bg-slate-800 shrink-0"
                              title="Copy PhonePe / UPI ID"
                            >
                              {copiedKey === 'PhonePe / UPI ID' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                            </button>
                          </div>
                        </div>
                      )}

                      {/* PAN Card Detail + Verification */}
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-[11px] text-slate-400">PAN Card & Status:</span>
                        <div className="flex items-center gap-1.5 flex-wrap justify-end">
                          <span className="font-mono font-bold text-amber-300 bg-slate-950 px-2 py-0.5 rounded border border-amber-500/30 select-all">
                            {r.panNumber || 'Not Provided'}
                            {r.panHolderName ? ` (${r.panHolderName})` : ''}
                          </span>
                          <span className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase border ${
                            r.panVerified || r.panVerificationStatus === 'verified'
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                              : r.panVerificationStatus === 'rejected'
                              ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                              : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          }`}>
                            {r.panVerified || r.panVerificationStatus === 'verified' ? 'Verified ✓' : (r.panVerificationStatus || 'Pending')}
                          </span>
                          {r.panNumber && (
                            <button
                              type="button"
                              onClick={() => copyToClipboard(r.panNumber!, 'PAN Number')}
                              className="p-1 text-slate-400 hover:text-white rounded bg-slate-800"
                              title="Copy PAN Number"
                            >
                              {copiedKey === 'PAN Number' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Mobile, Gmail & Full Address */}
                      {(r.mobileNumber || r.gmailAddress || r.userEmail || r.country || r.state || r.district || r.post || r.zipCode) && (
                        <div className="pt-1.5 border-t border-slate-800/80 space-y-1 text-[11px]">
                          {r.mobileNumber && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-slate-400">Mobile Number:</span>
                              <span className="font-mono font-bold text-emerald-300 select-all">{r.mobileNumber}</span>
                            </div>
                          )}
                          {(r.gmailAddress || r.userEmail) && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-slate-400">Gmail Address:</span>
                              <span className="font-mono text-cyan-300 select-all break-all text-right">{r.gmailAddress || r.userEmail}</span>
                            </div>
                          )}
                          {(r.country || r.state || r.district || r.post || r.zipCode) && (
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-slate-400 shrink-0">KYC Address:</span>
                              <span className="text-slate-200 text-right">
                                {[r.post ? `Post: ${r.post}` : '', r.district ? `Dist: ${r.district}` : '', r.state, r.country, r.zipCode ? `ZIP: ${r.zipCode}` : ''].filter(Boolean).join(', ')}
                              </span>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Transaction Reference / UTR */}
                      <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400 pt-1 border-t border-slate-800/80">
                        <span>Ref / UTR:</span>
                        <span className="font-mono text-slate-300 select-all">{r.transactionRef || 'Pending'}</span>
                      </div>
                    </div>

                    {/* Action Bar */}
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => copyAllDetails(r)}
                        className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                        title="Copy All Payment Details"
                      >
                        <Copy className="w-3 h-3 text-indigo-400" />
                        <span>Copy All</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setSelectedReceipt(r)}
                        className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
                        title="View Full Receipt"
                      >
                        <FileText className="w-3 h-3 text-cyan-400" />
                        <span>Details</span>
                      </button>

                      {isAdmin && r.status === 'pending' && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setApprovingItem(r);
                              setTxnRef('');
                            }}
                            className="flex-1 py-1.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-bold text-xs flex items-center justify-center gap-1 cursor-pointer transition-all shadow-md shadow-emerald-600/20"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Approve & Pay</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setRejectingItem(r)}
                            className="p-1.5 px-2.5 rounded-xl bg-rose-950/60 hover:bg-rose-900 border border-rose-800/50 text-rose-300 font-bold text-xs flex items-center justify-center gap-1 cursor-pointer"
                            title="Reject and Refund"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {isAdmin && selectedIds.length > 0 && (
              <div className="flex items-center justify-between bg-slate-900 border border-violet-500/30 px-5 py-3 rounded-2xl mb-4">
                <span className="text-xs font-bold text-violet-300">
                  {selectedIds.length} request(s) selected
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    if (!window.confirm(`Kya aap select kiye gaye ${selectedIds.length} withdrawal requests ko delete karna chahte hain?`)) return;
                    try {
                      for (const id of selectedIds) {
                        await api.deletePayoutRequest(id);
                      }
                      setRequests(prev => prev.filter(r => !selectedIds.includes(r.id)));
                      setSelectedIds([]);
                      showToast('success', 'Bulk Deleted', 'Selected withdrawal requests successfully delete ho gayi.');
                    } catch (err: any) {
                      showToast('error', 'Error', err.message);
                    }
                  }}
                  className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-lg shadow-rose-600/20 transition-all"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Selected ({selectedIds.length})</span>
                </button>
              </div>
            )}

            {/* Desktop Full Table */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-900/60 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {isAdmin && (
                      <th className="p-4 w-10 text-center">
                        <input
                          type="checkbox"
                          checked={filteredRequests.length > 0 && selectedIds.length === filteredRequests.length}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedIds(filteredRequests.map(r => r.id));
                            } else {
                              setSelectedIds([]);
                            }
                          }}
                          className="rounded bg-slate-950 border-slate-700 text-violet-600 focus:ring-violet-500 cursor-pointer"
                        />
                      </th>
                    )}
                    <th className="p-4">Creator / User ID</th>
                    <th className="p-4">Withdraw Amount</th>
                    <th className="p-4">Payment Method</th>
                    <th className="p-4">Bank / UPI Details</th>
                    <th className="p-4">Request Date</th>
                    <th className="p-4">Ref / UTR</th>
                    <th className="p-4 text-center">Status</th>
                    <th className="p-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-xs">
                  {filteredRequests.map(r => {
                    const isBank = r.method === 'bank_transfer' || r.method === 'bank';
                    const holderName = r.accountHolderName || r.userName || 'Masti Creator';
                    const mastiAppName = (r.userName && r.userName.trim()) || holderName;
                    const bankName = r.bankName || (isBank ? 'State Bank of India' : undefined);

                    return (
                      <tr key={r.id} className="hover:bg-slate-900/40 transition-colors">
                        {/* Checkbox (Admin only) */}
                        {isAdmin && (
                          <td className="p-4 text-center">
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(r.id)}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedIds(prev => [...prev, r.id]);
                                } else {
                                  setSelectedIds(prev => prev.filter(id => id !== r.id));
                                }
                              }}
                              className="rounded bg-slate-950 border-slate-700 text-violet-600 focus:ring-violet-500 cursor-pointer"
                            />
                          </td>
                        )}
                        {/* Creator */}
                        <td className="p-4">
                          <div className="flex items-center gap-3">
                            <div className="relative w-10 h-10 rounded-2xl border-2 border-violet-500/40 overflow-hidden bg-slate-900 shrink-0">
                              {r.avatarUrl ? (
                                <img
                                  src={r.avatarUrl}
                                  alt={mastiAppName}
                                  className="w-full h-full object-cover"
                                  onError={(e) => {
                                    (e.currentTarget as HTMLImageElement).src = `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(mastiAppName)}`;
                                  }}
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-violet-600 to-indigo-700 text-white font-extrabold text-xs">
                                  {mastiAppName.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}
                                </div>
                              )}
                            </div>
                            <div className="flex flex-col gap-0.5">
                              <span className="font-extrabold text-white text-xs sm:text-sm">
                                {mastiAppName}
                              </span>
                              <span className="text-[10px] text-violet-400 font-mono font-bold">
                                UID: {r.userId}
                              </span>
                              {r.userEmail && (
                                <span className="text-[10px] text-slate-500 truncate max-w-[140px]">
                                  {r.userEmail}
                                </span>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Amount */}
                        <td className="p-4">
                          <div className="inline-flex items-center gap-1 font-black text-emerald-400 text-base">
                            <IndianRupee className="w-4 h-4" />
                            <span>{r.amount.toFixed(2)}</span>
                          </div>
                          <span className="text-[10px] text-slate-400 block font-medium">INR (₹)</span>
                        </td>

                        {/* Method */}
                        <td className="p-4">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold border ${
                            isBank
                              ? 'bg-blue-500/10 text-blue-400 border-blue-500/20'
                              : 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20'
                          }`}>
                            {isBank ? <Building2 className="w-3.5 h-3.5" /> : <QrCode className="w-3.5 h-3.5" />}
                            <span>{isBank ? 'Bank Transfer' : 'UPI Pay'}</span>
                          </span>
                        </td>

                        {/* Detailed Bank / PhonePe UPI / PAN / Address KYC Breakdown */}
                        <td className="p-4">
                          <div className="space-y-1.5 min-w-[300px] max-w-[380px] bg-slate-900/80 p-2.5 rounded-xl border border-slate-800">
                            {/* Original Naam / Holder */}
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="text-slate-400 font-medium">Original Naam:</span>
                              <span className="font-bold text-white text-right">{r.originalName || holderName}</span>
                            </div>

                            {(isBank || r.accountNumber || r.ifsc || r.bankName) && (
                              <>
                                <div className="flex items-center justify-between gap-2 text-[11px]">
                                  <span className="text-slate-400 font-medium">Bank Name:</span>
                                  <span className="font-semibold text-indigo-300 text-right">{bankName || 'Bank Account'}</span>
                                </div>

                                <div className="flex items-center justify-between gap-2 text-[11px]">
                                  <span className="text-slate-400 font-medium">Account No:</span>
                                  <div className="flex items-center gap-1">
                                    <span className="font-mono font-bold text-white bg-slate-950 px-1.5 py-0.5 rounded border border-slate-800 select-all">
                                      {r.accountNumber || r.accountInfo}
                                    </span>
                                    {r.accountNumber && (
                                      <button
                                        type="button"
                                        onClick={() => copyToClipboard(r.accountNumber!, 'Account Number')}
                                        className="p-1 text-slate-400 hover:text-white"
                                        title="Copy A/C No"
                                      >
                                        <Copy className="w-3 h-3" />
                                      </button>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center justify-between gap-2 text-[11px]">
                                  <span className="text-slate-400 font-medium">IFSC (FCI):</span>
                                  <div className="flex items-center gap-1">
                                    <span className="font-mono font-bold text-amber-300 bg-slate-950 px-1.5 py-0.5 rounded border border-slate-800 select-all">
                                      {r.ifsc || 'N/A'}
                                    </span>
                                    {r.ifsc && (
                                      <button
                                        type="button"
                                        onClick={() => copyToClipboard(r.ifsc!, 'IFSC Code')}
                                        className="p-1 text-slate-400 hover:text-white"
                                        title="Copy IFSC"
                                      >
                                        <Copy className="w-3 h-3" />
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </>
                            )}

                            {(r.phonepeUpiId || r.upiId || !isBank) && (
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="text-slate-400 font-medium">{r.phonepeUpiId || r.method === 'phonepe' ? 'PhonePe UPI:' : 'UPI ID:'}</span>
                                <div className="flex items-center gap-1">
                                  <span className="font-mono font-bold text-violet-300 bg-slate-950 px-1.5 py-0.5 rounded border border-slate-800 select-all">
                                    {r.phonepeUpiId || r.upiId || r.accountInfo}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => copyToClipboard(r.phonepeUpiId || r.upiId || r.accountInfo, 'PhonePe / UPI ID')}
                                    className="p-1 text-slate-400 hover:text-white"
                                    title="Copy PhonePe / UPI ID"
                                  >
                                    <Copy className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            )}

                            {/* PAN Card Detail + Verification Badge */}
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="text-slate-400 font-medium">PAN Card:</span>
                              <div className="flex items-center gap-1">
                                <span className="font-mono font-bold text-amber-300 bg-slate-950 px-1.5 py-0.5 rounded border border-amber-500/30 select-all">
                                  {r.panNumber || 'Not Provided'}
                                </span>
                                <span className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase border ${
                                  r.panVerified || r.panVerificationStatus === 'verified'
                                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                    : r.panVerificationStatus === 'rejected'
                                    ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                                    : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                }`}>
                                  {r.panVerified || r.panVerificationStatus === 'verified' ? 'Verified' : (r.panVerificationStatus || 'Pending')}
                                </span>
                                {r.panNumber && (
                                  <button
                                    type="button"
                                    onClick={() => copyToClipboard(r.panNumber!, 'PAN Number')}
                                    className="p-1 text-slate-400 hover:text-white"
                                    title="Copy PAN Card"
                                  >
                                    <Copy className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            </div>

                            {r.panHolderName && (
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="text-slate-400 font-medium">PAN Name:</span>
                                <span className="font-semibold text-amber-200">{r.panHolderName}</span>
                              </div>
                            )}

                            {r.mobileNumber && (
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="text-slate-400 font-medium">Mobile:</span>
                                <span className="font-mono font-bold text-emerald-300 select-all">{r.mobileNumber}</span>
                              </div>
                            )}

                            {(r.gmailAddress || r.userEmail) && (
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="text-slate-400 font-medium">Gmail:</span>
                                <span className="font-mono text-cyan-300 truncate max-w-[200px] select-all">{r.gmailAddress || r.userEmail}</span>
                              </div>
                            )}

                            {(r.country || r.state || r.district || r.post || r.zipCode) && (
                              <div className="flex items-start justify-between gap-2 text-[10px]">
                                <span className="text-slate-400 font-medium shrink-0">Address:</span>
                                <span className="text-slate-300 text-right">
                                  {[r.post, r.district, r.state, r.country, r.zipCode].filter(Boolean).join(', ')}
                                </span>
                              </div>
                            )}

                            <div className="pt-1 border-t border-slate-800 flex justify-end">
                              <button
                                type="button"
                                onClick={() => copyAllDetails(r)}
                                className="text-[10px] text-indigo-400 hover:text-indigo-300 font-bold flex items-center gap-1"
                              >
                                <Copy className="w-2.5 h-2.5" />
                                <span>Copy Full Details</span>
                              </button>
                            </div>
                          </div>
                        </td>

                        {/* Created At */}
                        <td className="p-4 text-slate-400 whitespace-nowrap text-[11px]">
                          {formatDate(r.createdAt)}
                        </td>

                        {/* Ref/Transaction ID */}
                        <td className="p-4 font-mono text-[11px] text-slate-300 select-all">
                          {r.transactionRef || 'N/A'}
                        </td>

                        {/* Status */}
                        <td className="p-4 text-center">
                          <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black uppercase border ${
                            r.status === 'pending'
                              ? 'bg-amber-500/15 text-amber-300 border-amber-500/30 animate-pulse'
                              : r.status === 'completed'
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                          }`}>
                            {r.status === 'pending' && <Clock className="w-3 h-3" />}
                            {r.status === 'completed' && <CheckCircle2 className="w-3 h-3" />}
                            {r.status === 'rejected' && <XCircle className="w-3 h-3" />}
                            <span>{r.status === 'completed' ? 'APPROVED' : r.status === 'pending' ? 'PENDING' : 'REJECTED'}</span>
                          </span>
                        </td>

                        {/* Actions */}
                        <td className="p-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedReceipt(r)}
                              className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800"
                              title="Full Receipt"
                            >
                              <FileText className="w-3.5 h-3.5" />
                            </button>
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => handleDeletePayout(r.id)}
                                className="p-1.5 rounded-lg bg-rose-950/40 hover:bg-rose-900/80 text-rose-400 hover:text-white border border-rose-900/50"
                                title="Delete Request"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}

                            {isAdmin && r.status === 'pending' ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setApprovingItem(r);
                                    setTxnRef('');
                                  }}
                                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-bold text-xs transition-all flex items-center gap-1 cursor-pointer shadow-md shadow-emerald-600/20 active:scale-95"
                                  title="Approve Payout"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>APPROVE</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRejectingItem(r)}
                                  className="px-2.5 py-1.5 rounded-xl bg-rose-950/60 hover:bg-rose-900 border border-rose-800/50 text-rose-300 font-bold text-xs transition-all flex items-center gap-1 cursor-pointer"
                                  title="Reject & Refund"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  <span>REJECT</span>
                                </button>
                              </>
                            ) : (
                              <span className="text-[10px] font-bold text-slate-500 px-2">
                                {r.status === 'pending' ? 'Awaiting Admin' : 'Processed'}
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
      )}

      {/* APPROVAL MODAL */}
      {approvingItem && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md">
          <div className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-3 text-emerald-400">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 flex items-center justify-center border border-emerald-500/20">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-white text-base">Approve & Mark Payout Completed</h3>
                  <p className="text-xs text-slate-400">Creator ko paise transfer karne ke baad yahan se approve karein.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setApprovingItem(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Structured Details Preview */}
            <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-2.5 text-xs">
              <div className="flex items-center justify-between text-slate-300">
                <span>Withdrawal Amount:</span>
                <span className="font-black text-emerald-400 text-base">₹{approvingItem.amount.toFixed(2)}</span>
              </div>
              <div className="flex items-center justify-between text-slate-300">
                <span>Original Naam / Holder:</span>
                <span className="font-bold text-white">{approvingItem.originalName || approvingItem.accountHolderName || approvingItem.userName}</span>
              </div>
              <div className="flex items-center justify-between text-slate-300">
                <span>User ID:</span>
                <span className="font-mono text-violet-300">{approvingItem.userId}</span>
              </div>
              <div className="flex items-center justify-between text-slate-300">
                <span>Method:</span>
                <span className="font-semibold text-white capitalize">{approvingItem.method.replace('_', ' ')}</span>
              </div>

              {((approvingItem.method === 'bank_transfer' || approvingItem.method === 'bank') || approvingItem.accountNumber || approvingItem.ifsc) && (
                <>
                  <div className="flex items-center justify-between text-slate-300">
                    <span>Bank Name:</span>
                    <span className="font-bold text-indigo-300">{approvingItem.bankName || 'State Bank of India'}</span>
                  </div>
                  <div className="flex items-center justify-between text-slate-300">
                    <span>Bank Account Number:</span>
                    <span className="font-mono font-bold text-white bg-slate-900 px-2 py-0.5 rounded border border-slate-800 select-all">
                      {approvingItem.accountNumber || approvingItem.accountInfo}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-300">
                    <span>IFSC Code (FCI):</span>
                    <span className="font-mono font-bold text-amber-300 bg-slate-900 px-2 py-0.5 rounded border border-slate-800 select-all">
                      {approvingItem.ifsc || 'N/A'}
                    </span>
                  </div>
                </>
              )}
              {(approvingItem.phonepeUpiId || approvingItem.upiId || !(approvingItem.method === 'bank_transfer' || approvingItem.method === 'bank')) && (
                <div className="flex items-center justify-between text-slate-300">
                  <span>{approvingItem.phonepeUpiId || approvingItem.method === 'phonepe' ? 'PhonePe UPI ID:' : 'UPI ID:'}</span>
                  <span className="font-mono font-bold text-violet-300 bg-slate-900 px-2 py-0.5 rounded border border-slate-800 select-all">
                    {approvingItem.phonepeUpiId || approvingItem.upiId || approvingItem.accountInfo}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between text-slate-300 pt-1 border-t border-slate-800/80">
                <span>PAN Card Detail & Status:</span>
                <span className="font-mono font-bold text-amber-300 bg-slate-900 px-2 py-0.5 rounded border border-amber-500/30 select-all">
                  {approvingItem.panNumber || 'Not Provided'}
                  {approvingItem.panHolderName ? ` (${approvingItem.panHolderName})` : ''}
                  {` • ${approvingItem.panVerified ? 'VERIFIED' : (approvingItem.panVerificationStatus || 'PENDING').toUpperCase()}`}
                </span>
              </div>
              {approvingItem.mobileNumber && (
                <div className="flex items-center justify-between text-slate-300">
                  <span>Mobile Number:</span>
                  <span className="font-mono text-emerald-300">{approvingItem.mobileNumber}</span>
                </div>
              )}
              {(approvingItem.gmailAddress || approvingItem.userEmail) && (
                <div className="flex items-center justify-between text-slate-300">
                  <span>Gmail Address:</span>
                  <span className="font-mono text-cyan-300">{approvingItem.gmailAddress || approvingItem.userEmail}</span>
                </div>
              )}
              {(approvingItem.country || approvingItem.state || approvingItem.district || approvingItem.post || approvingItem.zipCode) && (
                <div className="flex items-start justify-between gap-2 text-slate-300">
                  <span className="shrink-0">KYC Address:</span>
                  <span className="text-right text-slate-200">
                    {[approvingItem.post, approvingItem.district, approvingItem.state, approvingItem.country, approvingItem.zipCode].filter(Boolean).join(', ')}
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-300 block">Bank UTR / Transaction Reference ID</label>
              <input
                type="text"
                value={txnRef}
                onChange={(e) => setTxnRef(e.target.value)}
                placeholder="e.g. UTR1234567890 ya UPI_9823..."
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-emerald-500 transition-all font-mono"
              />
              <span className="text-[10px] text-slate-500 block">Khali chhodne par automatic system reference number create ho jayega.</span>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setApprovingItem(null)}
                disabled={processingAction}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white hover:bg-slate-800/50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleApprove}
                disabled={processingAction}
                className="px-5 py-2.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-slate-950 cursor-pointer flex items-center gap-1.5 active:scale-95 transition-all shadow-lg shadow-emerald-600/20"
              >
                {processingAction ? 'Processing...' : 'Confirm & Mark Paid'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* REJECTION MODAL */}
      {rejectingItem && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center gap-3 text-rose-400">
              <div className="w-10 h-10 rounded-xl bg-rose-500/10 flex items-center justify-center border border-rose-500/20">
                <XCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-extrabold text-white text-base">Reject Withdrawal Request?</h3>
                <p className="text-xs text-slate-400">Paisa user ke wallet balance me automatic refund ho jayega.</p>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-950 border border-rose-500/20 space-y-2 text-xs">
              <p className="text-slate-300 leading-relaxed">
                Is request ko reject karne par <strong>₹{rejectingItem.amount.toFixed(2)}</strong> ki rashi <strong>{rejectingItem.accountHolderName || rejectingItem.userName}</strong> ke wallet me turant refund kar di jayegi.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setRejectingItem(null)}
                disabled={processingAction}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white hover:bg-slate-800/50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleReject}
                disabled={processingAction}
                className="px-5 py-2.5 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white cursor-pointer flex items-center gap-1.5 active:scale-95 transition-all"
              >
                {processingAction ? 'Processing...' : 'Yes, Reject & Refund to Wallet'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* FULL RECEIPT / DETAILS MODAL */}
      {selectedReceipt && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md">
          <div className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2.5 text-white">
                <FileText className="w-5 h-5 text-indigo-400" />
                <h3 className="font-extrabold text-base">Withdrawal Request Receipt</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReceipt(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between p-3.5 rounded-2xl bg-slate-950 border border-slate-800">
                <span className="text-xs text-slate-400">Withdraw Amount:</span>
                <span className="text-xl font-black text-emerald-400 font-mono">₹{selectedReceipt.amount.toFixed(2)}</span>
              </div>

              <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-2 text-xs max-h-[55vh] overflow-y-auto">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Original Naam:</span>
                  <span className="font-bold text-white">{selectedReceipt.originalName || selectedReceipt.accountHolderName || selectedReceipt.userName}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Account Holder Name:</span>
                  <span className="font-bold text-white">{selectedReceipt.accountHolderName || selectedReceipt.userName}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">User ID:</span>
                  <span className="font-mono text-violet-300">{selectedReceipt.userId}</span>
                </div>
                {(selectedReceipt.gmailAddress || selectedReceipt.userEmail) && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Gmail Address:</span>
                    <span className="font-mono text-cyan-300 select-all">{selectedReceipt.gmailAddress || selectedReceipt.userEmail}</span>
                  </div>
                )}
                {selectedReceipt.mobileNumber && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Mobile Number:</span>
                    <span className="font-mono font-bold text-emerald-300 select-all">{selectedReceipt.mobileNumber}</span>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Payment Method:</span>
                  <span className="font-semibold text-white capitalize">{selectedReceipt.method.replace('_', ' ')}</span>
                </div>
                {((selectedReceipt.method === 'bank_transfer' || selectedReceipt.method === 'bank') || selectedReceipt.accountNumber || selectedReceipt.ifsc) && (
                  <>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Bank Name (Bank Ka Naam):</span>
                      <span className="font-bold text-indigo-300">{selectedReceipt.bankName || 'State Bank of India'}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Account Number:</span>
                      <span className="font-mono font-bold text-white select-all">{selectedReceipt.accountNumber || selectedReceipt.accountInfo}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">IFSC Code (FCI / IFSC):</span>
                      <span className="font-mono font-bold text-amber-300 select-all">{selectedReceipt.ifsc || 'N/A'}</span>
                    </div>
                  </>
                )}
                {(selectedReceipt.phonepeUpiId || selectedReceipt.upiId || !(selectedReceipt.method === 'bank_transfer' || selectedReceipt.method === 'bank')) && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">{selectedReceipt.phonepeUpiId ? 'PhonePe UPI ID:' : 'UPI ID:'}</span>
                    <span className="font-mono font-bold text-violet-300 select-all">{selectedReceipt.phonepeUpiId || selectedReceipt.upiId || selectedReceipt.accountInfo}</span>
                  </div>
                )}
                <div className="flex items-center justify-between pt-1.5 border-t border-slate-800/80">
                  <span className="text-slate-400">Permanent Account Number (PAN):</span>
                  <span className="font-mono font-bold text-amber-300 select-all">
                    {selectedReceipt.panNumber || 'Not Provided'}
                  </span>
                </div>
                {selectedReceipt.panHolderName && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">PAN Card Name:</span>
                    <span className="font-bold text-amber-200">{selectedReceipt.panHolderName}</span>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">PAN Card Verification:</span>
                  <div className="flex items-center gap-2">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase border ${
                      selectedReceipt.panVerified || selectedReceipt.panVerificationStatus === 'verified'
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                        : selectedReceipt.panVerificationStatus === 'rejected'
                        ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                        : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                    }`}>
                      {selectedReceipt.panVerified || selectedReceipt.panVerificationStatus === 'verified'
                        ? 'Verified ✓'
                        : (selectedReceipt.panVerificationStatus || 'Pending')}
                    </span>
                    {isAdmin && selectedReceipt.panNumber && !(selectedReceipt.panVerified || selectedReceipt.panVerificationStatus === 'verified') && (
                      <button
                        type="button"
                        disabled={processingAction}
                        onClick={() => handleVerifyPan(selectedReceipt.id, true)}
                        className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-extrabold text-[10px] cursor-pointer"
                      >
                        Verify PAN ✓
                      </button>
                    )}
                  </div>
                </div>
                {(selectedReceipt.country || selectedReceipt.state || selectedReceipt.district || selectedReceipt.post || selectedReceipt.zipCode) && (
                  <div className="pt-1.5 border-t border-slate-800/80 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Country:</span>
                      <span className="text-slate-200">{selectedReceipt.country || '—'}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">State:</span>
                      <span className="text-slate-200">{selectedReceipt.state || '—'}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">District:</span>
                      <span className="text-slate-200">{selectedReceipt.district || '—'}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Post:</span>
                      <span className="text-slate-200">{selectedReceipt.post || '—'}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">ZIP Code:</span>
                      <span className="font-mono text-slate-200">{selectedReceipt.zipCode || '—'}</span>
                    </div>
                  </div>
                )}
                <div className="flex items-center justify-between pt-1.5 border-t border-slate-800/80">
                  <span className="text-slate-400">Transaction Ref / UTR:</span>
                  <span className="font-mono text-slate-300 select-all">{selectedReceipt.transactionRef}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Request Date:</span>
                  <span className="text-slate-300">{formatDate(selectedReceipt.createdAt)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Current Status:</span>
                  <span className="font-extrabold uppercase text-white">{selectedReceipt.status}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => copyAllDetails(selectedReceipt)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5 text-indigo-400" />
                <span>Copy Full Details</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedReceipt(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold"
              >
                Close
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
