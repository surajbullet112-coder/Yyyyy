// @ts-nocheck
import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext.js';
import { useToast } from './Toast.js';
import {
  X,
  Lock,
  Mail,
  User as UserIcon,
  ShieldCheck,
  Sparkles,
  ArrowRight,
  Eye,
  EyeOff,
  RotateCcw,
  AlertTriangle
} from 'lucide-react';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: 'login' | 'register';
}

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose, initialMode = 'login' }) => {
  const [mode, setMode] = useState<'login' | 'register' | 'recover'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const {
    login,
    register,
    recoverDeletedFirebaseAccount,
    sendPasswordReset,
    signInWithFirebaseGoogle
  } = useAuth();
  const { showToast } = useToast();

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setRecoveryNotice(null);
    }
  }, [isOpen, initialMode]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setRecoveryNotice(null);

    if (mode === 'login') {
      const res = await login(email, password);
      if (res.success) {
        showToast(
          'success',
          res.recoveredAccount ? 'Account & Data Recovered!' : 'Welcome back!',
          res.recoveredAccount
            ? 'Aapka Gmail Firebase se re-link ho gaya aur sara purana data wapas aa gaya.'
            : 'Successfully signed in via Firebase Auth. Only your own data is shown.'
        );
        onClose();
      } else if (res.needsRecovery) {
        setMode('recover');
        setPassword('');
        setRecoveryNotice(
          res.error ||
            'Agar aapka Gmail Firebase se delete ho gaya tha, toh naya password set karke re-register karein. Aapka sara data recover ho jayega.'
        );
        showToast('info', 'Account Recovery Ready', 'Naya password set karke apna purana data recover karein.');
      } else {
        showToast('error', 'Login Failed', res.error || 'Invalid email or password.');
      }
    } else if (mode === 'register') {
      const res = await register(name, email, password);
      if (res.success) {
        showToast(
          'success',
          res.recoveredAccount ? 'Account Recovered!' : 'Account Created!',
          res.recoveredAccount
            ? 'Gmail Firebase par save ho gaya aur purana data recover ho gaya!'
            : 'Gmail Firebase par save ho gaya aur aapki apni API key generate ho gayi.'
        );
        onClose();
      } else {
        showToast('error', 'Registration Failed', res.error || 'Could not create account.');
      }
    } else {
      const res = await recoverDeletedFirebaseAccount(email, password, name);
      if (res.success) {
        showToast(
          'success',
          'Account Re-registered & Data Recovered!',
          'Aapka naya password Firebase par save ho gaya aur sara purana data wapas mil gaya!'
        );
        onClose();
      } else {
        setRecoveryNotice(res.error || 'Recovery failed.');
        showToast('error', 'Recovery Notice', res.error || 'Could not re-register.');
      }
    }

    setLoading(false);
  };

  const handleFirebaseGoogleSignIn = async () => {
    setLoading(true);
    const res = await signInWithFirebaseGoogle();
    if (res.success) {
      showToast(
        'success',
        res.recoveredAccount ? 'Google Connected & Data Recovered!' : 'Firebase Google Connected!',
        'Signed in securely with Google via Firebase Auth. Your personal workspace is ready.'
      );
      onClose();
    } else {
      showToast('error', 'Google Sign In Failed', res.error || 'Could not complete Firebase Google sign-in.');
    }
    setLoading(false);
  };

  const handleSendPasswordReset = async () => {
    if (!email.trim()) {
      showToast('error', 'Email Required', 'Pehle apna Gmail address daalein.');
      return;
    }
    setLoading(true);
    const res = await sendPasswordReset(email);
    if (res.success) {
      showToast('success', 'Reset Link Sent', `Password reset email ${email.trim()} par bhej diya gaya hai.`);
    } else {
      showToast('error', 'Reset Failed', res.error || 'Could not send reset email.');
    }
    setLoading(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden p-6 sm:p-8">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Brand Header */}
        <div className="text-center mb-5">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-gradient-to-tr from-indigo-600 to-cyan-500 text-white shadow-lg shadow-indigo-500/25 mb-3">
            <Sparkles className="w-6 h-6" />
          </div>
          <h2 className="text-2xl font-bold text-white tracking-tight">
            MastiBase Firebase Login
          </h2>
          <p className="text-xs text-slate-400 mt-1 flex items-center justify-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Har account ka data aur API key alag-alag aur secure rehta hai.</span>
          </p>
        </div>

        {/* Firebase Google Sign-In */}
        <button
          type="button"
          onClick={handleFirebaseGoogleSignIn}
          disabled={loading}
          className="w-full mb-4 py-3 px-4 rounded-xl bg-white hover:bg-slate-100 text-slate-900 font-bold text-xs flex items-center justify-center gap-2 shadow-lg transition-all cursor-pointer disabled:opacity-50"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
          </svg>
          <span>Continue with Google (Firebase)</span>
        </button>

        <div className="relative flex py-1.5 items-center mb-4">
          <div className="flex-grow border-t border-slate-800" />
          <span className="flex-shrink mx-3 text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
            Or with Gmail & Password
          </span>
          <div className="flex-grow border-t border-slate-800" />
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-3 gap-1 p-1 bg-slate-950 rounded-xl border border-slate-800/80 mb-4">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setRecoveryNotice(null);
            }}
            className={`py-1.5 text-xs font-semibold rounded-lg transition-all ${
              mode === 'login' ? 'bg-slate-800 text-white shadow' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setRecoveryNotice(null);
            }}
            className={`py-1.5 text-xs font-semibold rounded-lg transition-all ${
              mode === 'register' ? 'bg-slate-800 text-white shadow' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Register
          </button>
          <button
            type="button"
            onClick={() => setMode('recover')}
            className={`py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center justify-center gap-1 ${
              mode === 'recover' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <RotateCcw className="w-3 h-3" />
            <span>Recover</span>
          </button>
        </div>

        {mode === 'recover' && (
          <div className="mb-4 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-amber-300">Deleted Firebase Account Recovery</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-amber-100/90">
                {recoveryNotice ||
                  'Agar aapka Gmail Firebase se delete ho gaya tha, toh wahi Gmail aur apna naya password daal kar re-register karein. Aapka sara purana data aur API key recover ho jayega.'}
              </p>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {(mode === 'register' || mode === 'recover') && (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Full Name {mode === 'recover' ? '(Optional)' : ''}
              </label>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required={mode === 'register'}
                  placeholder="Apna naam likhein"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-950/70 border border-slate-700/80 rounded-xl text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Gmail Address</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                placeholder="your-name@gmail.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 bg-slate-950/70 border border-slate-700/80 rounded-xl text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-medium text-slate-300">
                {mode === 'recover' ? 'New Password (Min 6 characters)' : 'Password'}
              </label>
              {(mode === 'login' || mode === 'recover') && (
                <button
                  type="button"
                  onClick={handleSendPasswordReset}
                  className="text-[11px] text-indigo-400 hover:underline font-medium"
                >
                  Reset Password Email
                </button>
              )}
            </div>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full pl-10 pr-10 py-2.5 bg-slate-950/70 border border-slate-700/80 rounded-xl text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full mt-3 py-3 px-4 bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 text-white font-semibold text-sm rounded-xl shadow-lg shadow-indigo-600/20 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {loading ? (
              <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
              <>
                <span>
                  {mode === 'login'
                    ? 'Sign In with Firebase'
                    : mode === 'register'
                    ? 'Register & Save on Firebase'
                    : 'Set New Password & Recover Data'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
