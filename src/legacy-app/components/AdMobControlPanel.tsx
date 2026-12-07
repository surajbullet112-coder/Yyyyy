// @ts-nocheck
import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../services/api.js';
import { useAuth } from '../context/AuthContext.js';
import { useToast } from './Toast.js';
import {
  Sliders,
  CheckCircle2,
  RefreshCw,
  Plus,
  Trash2,
  Shield
} from 'lucide-react';
import { CustomAdMobUnit } from '../types.js';

const PRESET_AD_FREQUENCIES = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20];

interface AdMobControlPanelProps {
  standalone?: boolean;
  refreshTrigger?: number;
  onOpenAuth?: (mode?: 'login' | 'register') => void;
}

export const AdMobControlPanel: React.FC<AdMobControlPanelProps> = ({
  standalone = false,
  refreshTrigger = 0,
  onOpenAuth
}) => {
  const { isAuthenticated, isAdmin } = useAuth();
  const { showToast } = useToast();

  const [admobConfig, setAdmobConfig] = useState<any>({
    isAdMobEnabled: true,
    isMonetizationEnabled: true,
    appId: 'ca-app-pub-3940256099942544~3347511713',
    bannerAdUnitId: 'ca-app-pub-3940256099942544/6300978111',
    interstitialAdUnitId: 'ca-app-pub-3940256099942544/1033173712',
    rewardedAdUnitId: 'ca-app-pub-3940256099942544/5224354917',
    nativeAdUnitId: 'ca-app-pub-3940256099942544/2247696110',
    appOpenAdUnitId: 'ca-app-pub-3940256099942544/9257395921',
    customAdUnits: [] as CustomAdMobUnit[],
    adFrequency: 4,
    reelsAdFrequency: 4,
    testMode: true
  });
  const [useCustomFrequency, setUseCustomFrequency] = useState(false);
  const [newUnitName, setNewUnitName] = useState('');
  const [newUnitType, setNewUnitType] = useState<CustomAdMobUnit['adType']>('banner');
  const [newUnitId, setNewUnitId] = useState('');
  const [savingAdmob, setSavingAdmob] = useState(false);
  const [hasUnsavedAdmob, setHasUnsavedAdmob] = useState(false);
  const [lastSavedAdmobAt, setLastSavedAdmobAt] = useState<string | null>(null);

  const normalizeLoadedAdmob = (raw: any) => {
    const freq = Math.max(1, Math.floor(Number(raw?.adFrequency ?? raw?.reelsAdFrequency ?? 4) || 4));
    return {
      ...raw,
      adFrequency: freq,
      reelsAdFrequency: freq,
      appOpenAdUnitId: raw?.appOpenAdUnitId ?? '',
      customAdUnits: Array.isArray(raw?.customAdUnits) ? raw.customAdUnits : [],
    };
  };

  const loadAdmobConfig = useCallback(async () => {
    try {
      const admobRes = await api.getAdMobConfig().catch(() => ({ success: false }));
      if (admobRes && (admobRes.success || admobRes.data)) {
        const loaded = normalizeLoadedAdmob(admobRes.data || admobRes);
        setAdmobConfig(loaded);
        setUseCustomFrequency(!PRESET_AD_FREQUENCIES.includes(loaded.adFrequency));
        setHasUnsavedAdmob(false);
      }
    } catch (err) {
      console.error('Failed to load AdMob config:', err);
    }
  }, []);

  useEffect(() => {
    if (isAuthenticated && isAdmin) {
      void loadAdmobConfig();
    }
  }, [isAuthenticated, isAdmin, refreshTrigger, loadAdmobConfig]);

  const saveAdmobConfigPayload = async (
    payload: any,
    title = 'AdMob & Monetization Saved',
    message = 'AdMob units aur ad frequency save ho gayi hai!'
  ) => {
    setSavingAdmob(true);
    try {
      const freq = Math.max(1, Math.min(100, Math.floor(Number(payload?.adFrequency ?? payload?.reelsAdFrequency ?? 4) || 4)));
      const units: CustomAdMobUnit[] = Array.isArray(payload?.customAdUnits) ? payload.customAdUnits : [];
      const firstEnabled = (t: CustomAdMobUnit['adType']) =>
        units.find((u) => u.adType === t && u.enabled)?.unitId || '';
      const res = await api.updateAdMobConfig({
        ...payload,
        bannerAdUnitId: firstEnabled('banner'),
        interstitialAdUnitId: firstEnabled('interstitial'),
        rewardedAdUnitId: firstEnabled('rewarded'),
        nativeAdUnitId: firstEnabled('native'),
        appOpenAdUnitId: firstEnabled('app_open'),
        customAdUnits: units,
        adFrequency: freq,
        reelsAdFrequency: freq,
      });
      if (res.success) {
        const saved = normalizeLoadedAdmob(res.data || { ...payload, adFrequency: freq, reelsAdFrequency: freq });
        setAdmobConfig(saved);
        setUseCustomFrequency(!PRESET_AD_FREQUENCIES.includes(saved.adFrequency));
        setHasUnsavedAdmob(false);
        setLastSavedAdmobAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        showToast('success', title, message);
        return true;
      } else {
        showToast('error', 'Update Failed', res.error || 'Failed to save AdMob configuration');
        return false;
      }
    } catch (err: any) {
      showToast('error', 'Error', err.message || 'Failed to save AdMob configuration');
      return false;
    } finally {
      setSavingAdmob(false);
    }
  };

  const handleSaveAdmob = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    await saveAdmobConfigPayload(admobConfig);
  };

  const handleAddCustomUnit = async () => {
    const trimmedId = newUnitId.trim();
    if (!trimmedId) {
      showToast('error', 'Ad Unit ID Required', 'Please enter a valid AdMob Unit ID (ca-app-pub-...)');
      return;
    }
    const existingUnits: CustomAdMobUnit[] = Array.isArray(admobConfig.customAdUnits) ? admobConfig.customAdUnits : [];
    const unitToAdd: CustomAdMobUnit = {
      id: `unit_${Date.now()}`,
      name: newUnitName.trim() || `${newUnitType.replace('_', ' ').toUpperCase()} Unit ${existingUnits.length + 1}`,
      adType: newUnitType,
      unitId: trimmedId,
      enabled: true,
    };
    const nextConfig = {
      ...admobConfig,
      customAdUnits: [...existingUnits, unitToAdd],
    };
    setAdmobConfig(nextConfig);
    const saved = await saveAdmobConfigPayload(
      nextConfig,
      'AdMob Unit Added & Saved',
      `"${unitToAdd.name}" permanently save ho gaya hai.`
    );
    if (saved) {
      setNewUnitName('');
      setNewUnitId('');
    }
  };

  const handleRemoveCustomUnit = async (unitId: string) => {
    const existingUnits: CustomAdMobUnit[] = Array.isArray(admobConfig.customAdUnits) ? admobConfig.customAdUnits : [];
    const nextConfig = {
      ...admobConfig,
      customAdUnits: existingUnits.filter((u) => u.id !== unitId),
    };
    setAdmobConfig(nextConfig);
    await saveAdmobConfigPayload(nextConfig, 'AdMob Unit Removed', 'Updated AdMob units saved.');
  };

  const handleToggleCustomUnit = async (unitId: string) => {
    const existingUnits: CustomAdMobUnit[] = Array.isArray(admobConfig.customAdUnits) ? admobConfig.customAdUnits : [];
    const nextConfig = {
      ...admobConfig,
      customAdUnits: existingUnits.map((u) => (u.id === unitId ? { ...u, enabled: !u.enabled } : u)),
    };
    setAdmobConfig(nextConfig);
    await saveAdmobConfigPayload(nextConfig, 'AdMob Unit Updated', 'Unit status saved.');
  };

  if (standalone && !isAuthenticated) {
    return (
      <div className="max-w-xl mx-auto p-6 sm:p-8 bg-slate-900 border border-amber-500/30 rounded-3xl text-center space-y-6 shadow-2xl mt-4">
        <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mx-auto text-amber-400 shadow-lg shadow-amber-500/10">
          <Sliders className="w-8 h-8" />
        </div>
        <div>
          <span className="px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs font-bold uppercase tracking-wider">
            Sign In Required
          </span>
          <h3 className="text-xl sm:text-2xl font-black text-white mt-3">
            Google AdMob &amp; Monetization Master Control
          </h3>
          <p className="text-xs sm:text-sm text-slate-400 mt-2 leading-relaxed">
            AdMob App ID, Ad Units aur Video Ad Frequency manage karne ke liye Admin Gmail se sign in karein.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onOpenAuth?.('login')}
          className="w-full py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition-all cursor-pointer"
        >
          Sign In with Gmail
        </button>
      </div>
    );
  }

  if (standalone && !isAdmin) {
    return (
      <div className="max-w-xl mx-auto p-6 sm:p-8 bg-slate-900 border border-amber-500/30 rounded-3xl text-center space-y-4 shadow-2xl mt-4">
        <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mx-auto text-amber-400">
          <Shield className="w-8 h-8" />
        </div>
        <h3 className="text-xl font-black text-white">Super Admin Access Required</h3>
        <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
          Google AdMob &amp; Monetization Master Control sirf Super Admin account ke liye available hai.
        </p>
      </div>
    );
  }

  if (!isAdmin) return null;

  const panelContent = (
    <form
      onSubmit={handleSaveAdmob}
      className="p-4 sm:p-6 rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950/40 border border-indigo-500/30 shadow-xl space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center shrink-0">
            <Sliders className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-white">Google AdMob &amp; Monetization Master Control</h3>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                admobConfig.isAdMobEnabled ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-slate-800 text-slate-400'
              }`}>
                {admobConfig.isAdMobEnabled ? 'AdMob: ACTIVE' : 'AdMob: DISABLED'}
              </span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                admobConfig.isMonetizationEnabled ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30' : 'bg-slate-800 text-slate-400'
              }`}>
                {admobConfig.isMonetizationEnabled ? 'Monetization: ON' : 'Monetization: OFF'}
              </span>
              {hasUnsavedAdmob ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  Unsaved Changes
                </span>
              ) : lastSavedAdmobAt ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  Saved ✓ {lastSavedAdmobAt}
                </span>
              ) : null}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Controls all ads, banner/interstitial units, and video view earnings directly in Masti Video Mobile App in real-time.
            </p>
          </div>
        </div>

        <button
          type="submit"
          disabled={savingAdmob}
          className="flex items-center justify-center gap-2 px-4 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold rounded-xl text-xs shadow-lg shadow-emerald-600/30 transition-all w-full sm:w-auto shrink-0 disabled:opacity-50"
        >
          {savingAdmob ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
          <span>{savingAdmob ? 'Saving...' : 'Save & Sync Live'}</span>
        </button>
      </div>

      {/* Toggles Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-2">
          <div>
            <span className="text-xs font-bold text-white block">AdMob Ads Engine</span>
            <span className="text-[10px] text-slate-400">Show Google Ads in Masti Video App</span>
          </div>
          <button
            type="button"
            disabled={savingAdmob}
            onClick={() => {
              const next = { ...admobConfig, isAdMobEnabled: !admobConfig.isAdMobEnabled };
              setAdmobConfig(next);
              saveAdmobConfigPayload(next, 'AdMob Engine Updated', `AdMob Ads ${next.isAdMobEnabled ? 'ENABLED' : 'DISABLED'} & saved.`);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all border shrink-0 ${
              admobConfig.isAdMobEnabled
                ? 'bg-emerald-600 text-white border-emerald-500'
                : 'bg-slate-900 text-slate-400 border-slate-800'
            }`}
          >
            {admobConfig.isAdMobEnabled ? 'ENABLED' : 'DISABLED'}
          </button>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-2">
          <div>
            <span className="text-xs font-bold text-white block">Creator Monetization</span>
            <span className="text-[10px] text-slate-400">Track views &amp; calculate RPM revenue</span>
          </div>
          <button
            type="button"
            disabled={savingAdmob}
            onClick={() => {
              const next = { ...admobConfig, isMonetizationEnabled: !admobConfig.isMonetizationEnabled };
              setAdmobConfig(next);
              saveAdmobConfigPayload(next, 'Monetization Updated', `Creator Monetization ${next.isMonetizationEnabled ? 'ENABLED' : 'DISABLED'} & saved.`);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all border shrink-0 ${
              admobConfig.isMonetizationEnabled
                ? 'bg-purple-600 text-white border-purple-500'
                : 'bg-slate-900 text-slate-400 border-slate-800'
            }`}
          >
            {admobConfig.isMonetizationEnabled ? 'ENABLED' : 'DISABLED'}
          </button>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-2">
          <div>
            <span className="text-xs font-bold text-white block">Test Ads Mode</span>
            <span className="text-[10px] text-slate-400">Use official Google Test Ad IDs</span>
          </div>
          <button
            type="button"
            disabled={savingAdmob}
            onClick={() => {
              const next = { ...admobConfig, testMode: !admobConfig.testMode };
              setAdmobConfig(next);
              saveAdmobConfigPayload(next, 'Ad Mode Updated', `Switched to ${next.testMode ? 'TEST MODE' : 'PRODUCTION'} & saved.`);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all border shrink-0 ${
              admobConfig.testMode
                ? 'bg-amber-600 text-white border-amber-500'
                : 'bg-slate-900 text-slate-400 border-slate-800'
            }`}
          >
            {admobConfig.testMode ? 'TEST MODE' : 'PRODUCTION'}
          </button>
        </div>
      </div>

      {/* Google AdMob App ID & Video Frequency */}
      <div className="space-y-3">
        <div>
          <label className="text-[11px] font-semibold text-slate-300 block mb-1">Google AdMob App ID</label>
          <input
            type="text"
            value={admobConfig.appId || ''}
            onChange={(e) => {
              setAdmobConfig((prev: any) => ({ ...prev, appId: e.target.value }));
              setHasUnsavedAdmob(true);
            }}
            placeholder="ca-app-pub-3940256099942544~3347511713"
            className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs font-mono text-white focus:outline-none focus:border-indigo-500"
          />
        </div>

        <div className="p-3.5 rounded-xl bg-slate-950/70 border border-indigo-500/25 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <label className="text-xs font-bold text-white block">
                Show Ad After Every N Videos (Kitne Video Ke Baad Ad Dikhana Hai)
              </label>
              <span className="text-[11px] text-slate-400">
                Abhi set hai: har <strong className="text-emerald-400">{admobConfig.adFrequency || 4}</strong> video ke baad ad dikhega.
              </span>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:min-w-[260px]">
              <select
                value={useCustomFrequency ? 'custom' : String(PRESET_AD_FREQUENCIES.includes(Number(admobConfig.adFrequency)) ? Number(admobConfig.adFrequency) : 'custom')}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === 'custom') {
                    setUseCustomFrequency(true);
                    setHasUnsavedAdmob(true);
                  } else {
                    const nextFreq = parseInt(val, 10) || 4;
                    setUseCustomFrequency(false);
                    const nextConfig = { ...admobConfig, adFrequency: nextFreq, reelsAdFrequency: nextFreq };
                    setAdmobConfig(nextConfig);
                    saveAdmobConfigPayload(
                      nextConfig,
                      'Ad Frequency Saved',
                      `Har ${nextFreq} ${nextFreq === 1 ? 'video' : 'videos'} ke baad ad dikhega.`
                    );
                  }
                }}
                className="px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs font-semibold text-white focus:outline-none focus:border-indigo-500"
              >
                {PRESET_AD_FREQUENCIES.map((n) => (
                  <option key={n} value={String(n)}>
                    After Every {n} {n === 1 ? 'Video' : 'Videos'}{n === 4 ? ' (Default)' : ''}
                  </option>
                ))}
                <option value="custom">Custom Number...</option>
              </select>

              {(useCustomFrequency || !PRESET_AD_FREQUENCIES.includes(Number(admobConfig.adFrequency))) && (
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={admobConfig.adFrequency ?? 4}
                  onChange={(e) => {
                    const raw = parseInt(e.target.value, 10);
                    const nextFreq = Number.isFinite(raw) && raw >= 1 ? Math.min(100, raw) : 1;
                    setAdmobConfig((prev: any) => ({ ...prev, adFrequency: nextFreq, reelsAdFrequency: nextFreq }));
                    setHasUnsavedAdmob(true);
                  }}
                  placeholder="Enter videos count"
                  className="w-full sm:w-28 px-3 py-2 bg-slate-900 border border-indigo-500/50 rounded-xl text-xs font-mono text-white focus:outline-none focus:border-indigo-400"
                />
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Unified AdMob Ad Units Section */}
      <div className="p-3.5 sm:p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-bold text-white">AdMob Ad Units (Jo Unit Add Karenge Wo Save Hoga)</h4>
            <p className="text-[11px] text-slate-400">
              Banner, Interstitial, Rewarded, Native, ya App Open unit ID daalkar Add &amp; Save karein.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <input
            type="text"
            value={newUnitName}
            onChange={(e) => setNewUnitName(e.target.value)}
            placeholder="Unit Name (e.g. Home Banner)"
            className="sm:col-span-3 px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:border-indigo-500"
          />
          <select
            value={newUnitType}
            onChange={(e) => setNewUnitType(e.target.value as CustomAdMobUnit['adType'])}
            className="sm:col-span-3 px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:border-indigo-500"
          >
            <option value="banner">Banner Ad</option>
            <option value="interstitial">Interstitial Ad</option>
            <option value="rewarded">Rewarded Ad</option>
            <option value="native">Native Ad</option>
            <option value="app_open">App Open Ad</option>
          </select>
          <input
            type="text"
            value={newUnitId}
            onChange={(e) => setNewUnitId(e.target.value)}
            placeholder="ca-app-pub-xxxxxxxxxxxxxxxx/xxxxxxxxxx"
            className="sm:col-span-4 px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs font-mono text-white focus:outline-none focus:border-indigo-500"
          />
          <button
            type="button"
            disabled={savingAdmob}
            onClick={handleAddCustomUnit}
            className="sm:col-span-2 flex items-center justify-center gap-1.5 px-3 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition-all disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add &amp; Save</span>
          </button>
        </div>

        {Array.isArray(admobConfig.customAdUnits) && admobConfig.customAdUnits.length > 0 && (
          <div className="space-y-2 pt-1">
            {admobConfig.customAdUnits.map((unit: CustomAdMobUnit) => (
              <div
                key={unit.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-white">{unit.name}</span>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                      {unit.adType.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-slate-400 break-all mt-0.5">{unit.unitId}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={savingAdmob}
                    onClick={() => handleToggleCustomUnit(unit.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all ${
                      unit.enabled
                        ? 'bg-emerald-600/20 text-emerald-300 border-emerald-500/40'
                        : 'bg-slate-950 text-slate-400 border-slate-800'
                    }`}
                  >
                    {unit.enabled ? 'ACTIVE' : 'PAUSED'}
                  </button>
                  <button
                    type="button"
                    disabled={savingAdmob}
                    onClick={() => handleRemoveCustomUnit(unit.id)}
                    className="p-1.5 rounded-lg bg-rose-950/50 hover:bg-rose-900/70 text-rose-300 border border-rose-800/40 transition-all"
                    title="Delete AdMob unit"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bottom Save Action for Mobile/Easy Reach */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-800">
        <span className="text-[11px] text-slate-400">
          {hasUnsavedAdmob
            ? 'Changes pending — click Save to persist AdMob units and video frequency.'
            : 'All AdMob units and video ad frequency settings are saved and live.'}
        </span>
        <button
          type="submit"
          disabled={savingAdmob}
          className="flex items-center justify-center gap-2 px-5 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold rounded-xl text-xs shadow-lg shadow-emerald-600/30 transition-all w-full sm:w-auto disabled:opacity-50"
        >
          {savingAdmob ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
          <span>{savingAdmob ? 'Saving Settings...' : 'Save AdMob Units & Frequency'}</span>
        </button>
      </div>
    </form>
  );

  if (standalone) {
    return <div className="max-w-5xl mx-auto overflow-x-hidden">{panelContent}</div>;
  }

  return panelContent;
};
