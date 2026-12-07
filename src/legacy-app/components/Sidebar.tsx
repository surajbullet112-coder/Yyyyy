// @ts-nocheck
import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext.js';
import {
  LayoutDashboard,
  FolderKanban,
  UploadCloud,
  Code2,
  Shield,
  X,
  Radio,
  Sparkles,
  ExternalLink,
  MessageCircle,
  Mail,
  Zap,
  IndianRupee,
  Wallet,
  DollarSign,
  LogIn,
  LogOut,
  Key,
  CheckCircle2,
  Sliders
} from 'lucide-react';

export type ActiveTab = 'overview' | 'connect' | 'library' | 'upload' | 'social' | 'monetize' | 'wallet' | 'account' | 'payouts' | 'admob' | 'admin' | 'easyconnect' | 'api';

interface SidebarProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  isOpen: boolean;
  onClose: () => void;
  totalMediaCount: number;
  onOpenAuth?: (mode?: 'login' | 'register') => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onTabChange,
  isOpen,
  onClose,
  totalMediaCount,
  onOpenAuth
}) => {
  const { isAdmin, isAuthenticated, user, logout } = useAuth();

  const baseNavItems = [
    {
      id: 'overview' as ActiveTab,
      label: 'Overview',
      icon: LayoutDashboard
    },
    {
      id: 'connect' as ActiveTab,
      label: 'Connect Masti Video',
      icon: Zap,
      tag: 'Full 360°'
    },
    {
      id: 'library' as ActiveTab,
      label: 'Media Library',
      icon: FolderKanban,
      badge: totalMediaCount > 0 ? String(totalMediaCount) : undefined
    },
    {
      id: 'upload' as ActiveTab,
      label: 'Upload Hub',
      icon: UploadCloud
    },
    {
      id: 'social' as ActiveTab,
      label: 'Community & Chat',
      icon: MessageCircle,
      tag: 'Live DMs'
    },
    {
      id: 'account' as ActiveTab,
      label: 'Gmail & Login Hub',
      icon: Mail,
      tag: 'Firebase Auth'
    },
    {
      id: 'monetize' as ActiveTab,
      label: 'Monetize Tool',
      icon: IndianRupee,
      tag: 'Creator Hub'
    },
    {
      id: 'wallet' as ActiveTab,
      label: 'My Wallet & Payouts',
      icon: IndianRupee,
      tag: 'Secure & Fast'
    },
    {
      id: 'payouts' as ActiveTab,
      label: 'Withdrawal Request',
      icon: IndianRupee,
      tag: 'Payouts'
    },
    {
      id: 'admob' as ActiveTab,
      label: 'AdMob Tool',
      icon: Sliders,
      tag: 'Ads Engine'
    }
  ];

  const navItems = isAuthenticated
    ? [
        ...baseNavItems,
        {
          id: 'admin' as ActiveTab,
          label: 'Admin Console',
          icon: Shield,
          tag: isAdmin ? 'Super Admin' : 'My Panel'
        }
      ]
    : baseNavItems;

  const handleSelect = (tab: ActiveTab) => {
    onTabChange(tab);
    if (window.innerWidth < 1024) {
      onClose();
    }
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          onClick={onClose}
          className="fixed inset-0 z-40 bg-slate-950/80 backdrop-blur-sm lg:hidden animate-in fade-in"
        />
      )}

      {/* Sidebar Container */}
      <aside
        className={`fixed top-0 bottom-0 left-0 z-50 w-64 bg-slate-950 border-r border-slate-800/80 flex flex-col transition-transform duration-300 ease-in-out lg:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Sidebar Header */}
        <div className="h-16 px-6 border-b border-slate-800/80 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-indigo-600 to-cyan-400 flex items-center justify-center text-white shadow-md shadow-indigo-600/30">
              <Sparkles className="w-4 h-4" />
            </div>
            <span className="font-extrabold text-sm tracking-tight text-white font-['Outfit']">
              MASTI BASH
            </span>
          </div>

          <button
            onClick={onClose}
            className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-900 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation List */}
        <div className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto">
          <div className="px-3 pb-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Navigation
          </div>

          {navItems.map(item => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                  isActive
                    ? 'bg-gradient-to-r from-indigo-600 to-indigo-700 text-white shadow-lg shadow-indigo-600/20'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Icon className={`w-4 h-4 ${isActive ? 'text-white' : item.id === 'admin' ? 'text-amber-400' : 'text-slate-400'}`} />
                  <span>{item.label}</span>
                </div>

                {item.badge && (
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold ${
                      isActive ? 'bg-indigo-800 text-indigo-100' : 'bg-slate-900 text-slate-400'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}

                {item.tag && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-bold tracking-tight uppercase ${
                      isActive
                        ? 'bg-indigo-900 text-indigo-200'
                        : item.id === 'admin' && !isAdmin
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                        : 'bg-amber-500/10 text-amber-300 border border-amber-500/20'
                    }`}
                  >
                    {item.tag}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Desktop Side: Direct Admin & User Login Station */}
        <div className="p-3 border-t border-slate-800/80 bg-slate-950/80 shrink-0">
          {isAuthenticated && user ? (
            <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-amber-500 to-indigo-600 text-white font-black text-xs flex items-center justify-center shrink-0 shadow-md">
                    {user.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1">
                      <span className="text-xs font-bold text-white truncate">{user.name}</span>
                      {isAdmin && (
                        <span className="px-1.5 py-0.2 rounded text-[9px] font-black uppercase bg-amber-500 text-slate-950 shrink-0">
                          Admin
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] text-slate-400 font-mono truncate block">{user.email}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={logout}
                  className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-slate-800 rounded-lg transition-colors shrink-0"
                  title="Sign Out"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center justify-between pt-1 border-t border-slate-800/80 text-[10px]">
                <span className="text-emerald-400 font-semibold flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                  {isAdmin ? 'Admin Active' : 'My Console Ready'}
                </span>
                <button
                  type="button"
                  onClick={() => handleSelect('admin')}
                  className="text-amber-400 hover:underline font-bold"
                >
                  Open Console →
                </button>
              </div>
            </div>
          ) : (
            <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-300 flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5" />
                  <span>Firebase Account</span>
                </span>
                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-indigo-500/20 text-indigo-300">
                  Private
                </span>
              </div>

              <p className="text-[10px] text-slate-400 leading-snug">
                Apne Gmail se Sign In karein. Har account ka media, wallet aur API key alag rahega.
              </p>

              <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => onOpenAuth?.('login')}
                  className="flex items-center justify-center gap-1 py-2 px-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign In</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth?.('register')}
                  className="flex items-center justify-center gap-1 py-2 px-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition-all cursor-pointer"
                >
                  <Mail className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Register</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Integration Status Widget */}
        <div className="p-3 border-t border-slate-800/80 shrink-0">
          <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold text-white flex items-center gap-1.5">
                <Radio className="w-3 h-3 text-emerald-400 animate-pulse" />
                <span>Masti Video Ready</span>
              </span>
              <span className="text-[10px] text-emerald-400 font-semibold uppercase">Active</span>
            </div>
            <p className="text-[9px] text-slate-400 leading-tight">
              Universal CORS & REST API endpoints ready for high-speed streaming.
            </p>
          </div>
        </div>
      </aside>
    </>
  );
};
