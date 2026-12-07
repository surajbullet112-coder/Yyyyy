// @ts-nocheck
import React, { useState, useEffect } from 'react';
import { 
  X, Globe, Server, CheckCircle2, AlertCircle, RefreshCw, 
  Copy, Check, ShieldCheck, ArrowRight, Zap, ExternalLink,
  Laptop, Smartphone, Heart, Sparkles
} from 'lucide-react';
import { useToast } from './Toast.js';
import { 
  getApiBaseUrl, 
  setCustomServerUrl, 
  getEffectiveApiBaseUrl, 
  testServerConnection 
} from '../utils/apiUrl.js';

interface ServerConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  onServerChanged?: () => void;
}

export const ServerConfigModal: React.FC<ServerConfigModalProps> = ({
  isOpen,
  onClose,
  onServerChanged
}) => {
  const { showToast } = useToast();
  const [currentSavedUrl, setCurrentSavedUrl] = useState<string>('');
  const [inputUrl, setInputUrl] = useState<string>('');
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    success?: boolean;
    latencyMs?: number;
    error?: string;
  } | null>(null);
  const [copiedSnippet, setCopiedSnippet] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      const saved = getApiBaseUrl();
      setCurrentSavedUrl(saved);
      setInputUrl(saved || (typeof window !== 'undefined' ? window.location.origin : ''));
      setTestResult(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleTestConnection = async () => {
    const urlToTest = inputUrl.trim();
    setIsTesting(true);
    setTestResult(null);

    try {
      const res = await testServerConnection(urlToTest);
      setTestResult(res);
      if (res.success) {
        showToast('success', 'Connection Successful', `Server responded in ${res.latencyMs || 0}ms!`);
      } else {
        showToast('error', 'Connection Failed', res.error || 'Server is not reachable.');
      }
    } catch (err: any) {
      setTestResult({ success: false, error: err?.message || 'Network error' });
    } finally {
      setIsTesting(false);
    }
  };

  const handleSave = () => {
    let clean = inputUrl.trim().replace(/\/+$/, '');
    if (clean && !clean.startsWith('http://') && !clean.startsWith('https://')) {
      clean = `https://${clean}`;
    }
    setCustomServerUrl(clean);
    setCurrentSavedUrl(clean);
    setInputUrl(clean);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('masti_server_url_changed'));
    }
    showToast('success', 'Server URL Saved!', clean ? `Connected to ${clean}` : 'Reset to default built-in server.');
    if (onServerChanged) onServerChanged();
    setTimeout(() => {
      onClose();
    }, 600);
  };

  const handleResetDefault = () => {
    setCustomServerUrl('');
    setCurrentSavedUrl('');
    setInputUrl(typeof window !== 'undefined' ? window.location.origin : '');
    setTestResult(null);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('masti_server_url_changed'));
    }
    showToast('success', 'Reset to Default', 'Using default built-in MastiBase server.');
    if (onServerChanged) onServerChanged();
  };

  const copyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedSnippet(label);
    showToast('success', 'Copied!', `${label} copied to clipboard.`);
    setTimeout(() => setCopiedSnippet(null), 2000);
  };

  const effectiveUrl = inputUrl.trim() || getEffectiveApiBaseUrl();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in">
      <div 
        className="w-full max-w-xl bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-800 bg-slate-950/70 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-cyan-600 to-indigo-600 flex items-center justify-center text-white shadow-lg shadow-indigo-500/20">
              <Server className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-white">Custom Server URL Settings</h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                  Dual-Host Sync
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Apna khud ka custom backend server URL set karein aur test karein.
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-all"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {/* Active Status Card */}
          <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800/80 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className={`w-3 h-3 rounded-full shrink-0 ${currentSavedUrl ? 'bg-indigo-400 animate-pulse' : 'bg-emerald-400'}`} />
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">
                  {currentSavedUrl ? 'Custom Server Active' : 'Default Built-in Server Active'}
                </p>
                <p className="text-[10px] font-mono text-slate-400 truncate">
                  {getEffectiveApiBaseUrl()}
                </p>
              </div>
            </div>
            {currentSavedUrl && (
              <button
                onClick={handleResetDefault}
                className="px-2.5 py-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-[11px] font-semibold transition-all shrink-0"
              >
                Reset Default
              </button>
            )}
          </div>

          {/* Server URL Input */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-200 flex items-center justify-between">
              <span>Backend Server URL (BASE_URL)</span>
              <span className="text-[10px] text-slate-400 font-normal">HTTP / HTTPS supported</span>
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                <Globe className="w-4 h-4" />
              </div>
              <input
                type="text"
                value={inputUrl}
                onChange={(e) => {
                  setInputUrl(e.target.value);
                  setTestResult(null);
                }}
                placeholder="e.g. https://my-backend-server.com or http://192.168.1.5:3000"
                className="w-full pl-10 pr-4 py-2.5 bg-slate-950 border border-slate-700/80 rounded-xl text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-500 font-mono"
              />
            </div>
            <p className="text-[11px] text-slate-400">
              Agar aap kisi dusre server (jaise Replit, Render, Railway, VPS ya Local IP) par MastiBase API run kar rahe hain, to uska URL yahan paste karein.
            </p>
          </div>

          {/* Test Status Banner */}
          {testResult && (
            <div className={`p-3 rounded-xl border flex items-center justify-between gap-3 text-xs ${
              testResult.success 
                ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-300' 
                : 'bg-rose-950/40 border-rose-500/30 text-rose-300'
            }`}>
              <div className="flex items-center gap-2">
                {testResult.success ? <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /> : <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />}
                <span>
                  {testResult.success 
                    ? `Connected! Server responded in ${testResult.latencyMs}ms.`
                    : (testResult.error || 'Server is not responding. Check CORS and URL.')
                  }
                </span>
              </div>
              {testResult.latencyMs && (
                <span className="font-mono text-[10px] bg-emerald-500/20 px-2 py-0.5 rounded-full font-bold">
                  {testResult.latencyMs} ms
                </span>
              )}
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={isTesting || !inputUrl.trim()}
              className="flex-1 min-w-[130px] py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 text-xs font-bold transition-all flex items-center justify-center gap-2 shadow-sm"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isTesting ? 'animate-spin' : ''}`} />
              <span>{isTesting ? 'Testing...' : 'Test Connection'}</span>
            </button>

            <button
              type="button"
              onClick={handleSave}
              className="flex-1 min-w-[140px] py-2.5 px-4 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 text-white text-xs font-bold transition-all flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/30"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Save & Connect</span>
            </button>
          </div>

          {/* Quick Integration Snippet for Mobile App */}
          <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800/80 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-indigo-400" />
                Masti Video Android App BASE_URL:
              </span>
              <button
                onClick={() => copyText(effectiveUrl, 'App BASE_URL')}
                className="text-[10px] text-indigo-400 hover:text-indigo-300 flex items-center gap-1 font-semibold"
              >
                {copiedSnippet === 'App BASE_URL' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copiedSnippet === 'App BASE_URL' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <div className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-[11px] font-mono text-cyan-300 break-all select-all">
              val BASE_URL = "{effectiveUrl}"
            </div>
          </div>

          {/* Lovable.dev Integration Guide & 1-Click Prompt */}
          <div className="p-4 rounded-2xl bg-gradient-to-br from-pink-950/30 via-slate-950 to-purple-950/30 border border-pink-500/30 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-pink-500/20 text-pink-400 flex items-center justify-center font-bold text-xs">
                  <Heart className="w-4 h-4 fill-pink-400" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                    <span>Lovable.dev Integration & URL Guide</span>
                    <span className="px-1.5 py-0.5 rounded text-[9px] bg-pink-500/20 text-pink-300 font-semibold">
                      lovable.app
                    </span>
                  </h4>
                  <p className="text-[10px] text-slate-400">
                    Lovable से ऐप बनाकर यहाँ URL कनेक्ट करें या MastiBase को Lovable से जोड़ें
                  </p>
                </div>
              </div>

              <a
                href="https://lovable.dev"
                target="_blank"
                rel="noreferrer"
                className="text-[10px] text-pink-400 hover:text-pink-300 flex items-center gap-1 px-2 py-1 rounded-lg bg-pink-500/10 border border-pink-500/20"
              >
                <span>Open Lovable</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            <div className="text-[11px] text-slate-300 space-y-1.5 bg-slate-900/80 p-3 rounded-xl border border-slate-800">
              <p className="font-semibold text-pink-300">Lovable से URL कनेक्ट करने के 2 आसान तरीके:</p>
              <div className="space-y-1 text-slate-400 text-[10px] leading-relaxed">
                <p>1️⃣ <strong className="text-white">अगर Lovable पर नया ऐप बनाया है:</strong> Lovable का पब्लिश URL (जैसे <code className="text-cyan-300">https://xyz.lovable.app</code>) ऊपर बॉक्स में पेस्ट करके <strong>"Save & Connect"</strong> दबाएँ।</p>
                <p>2️⃣ <strong className="text-white">अगर Lovable में MastiBase जोड़ना है:</strong> नीचे दिया गया प्रॉम्प्ट कॉपी करके Lovable AI में पेस्ट करें।</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => copyText(
                `Build a complete Masti Video streaming and community frontend that connects to our live MastiBase backend API:\n\nBackend API Base URL: ${effectiveUrl}\nKey Endpoints:\n- Video Feeds: GET ${effectiveUrl}/api/videos/feed\n- Video Upload: POST ${effectiveUrl}/api/v1/media/upload\n- Stream Video: GET ${effectiveUrl}/api/v1/media/stream/:id\n- Likes: POST ${effectiveUrl}/api/v1/social/like\n- Comments: POST ${effectiveUrl}/api/v1/social/comment\n- Chat: GET/POST ${effectiveUrl}/api/v1/social/chat\n- Health: GET ${effectiveUrl}/api/v1/health\n\nPlease create Reels player, Direct Chat with user DP, and dark theme UI.`,
                'Lovable Prompt'
              )}
              className="w-full py-2 px-3 rounded-xl bg-pink-600/20 hover:bg-pink-600 text-pink-300 hover:text-white border border-pink-500/30 text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{copiedSnippet === 'Lovable Prompt' ? '✓ Copied Lovable Prompt!' : '📋 Copy Ready-to-Use Prompt for Lovable.dev'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
