// @ts-nocheck
import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { User } from '../types.js';
import { apiUrl, fetchWithOriginFallback } from '../utils/apiUrl.js';
import { setInMemoryAuthCredentials, getInMemoryApiKey, getInMemoryAuthToken } from '../services/api.js';

export interface AuthActionResult {
  success: boolean;
  error?: string;
  needsRecovery?: boolean;
  recoveredAccount?: boolean;
  alreadyExistsOnFirebase?: boolean;
  code?: string;
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  loading: boolean;
  login: (email: string, password: string) => Promise<AuthActionResult>;
  register: (name: string, email: string, password: string) => Promise<AuthActionResult>;
  recoverDeletedFirebaseAccount: (email: string, newPassword: string, name?: string, otpCode?: string) => Promise<AuthActionResult>;
  sendPasswordReset: (email: string) => Promise<AuthActionResult>;
  loginWithFirebase: (
    firebaseIdToken: string,
    email?: string,
    name?: string,
    avatarUrl?: string,
    phoneNumber?: string
  ) => Promise<AuthActionResult>;
  signInWithFirebaseGoogle: () => Promise<AuthActionResult>;
  updateSessionUser: (updatedUser: User, nextToken?: string) => void;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const explicitLogoutRef = useRef(false);
  const userRef = useRef<User | null>(null);
  const tokenRef = useRef<string | null>(null);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  const persistSession = (authToken: string, sessionUser: User) => {
    explicitLogoutRef.current = false;
    setInMemoryAuthCredentials(authToken, sessionUser?.apiKey || null);
    if (typeof window !== 'undefined') {
      // Remove any legacy localStorage JWT artifacts so session relies on HttpOnly cookie + memory
      localStorage.removeItem('mb_token');
      localStorage.removeItem('mb_api_key');
    }
    tokenRef.current = authToken;
    userRef.current = sessionUser;
    setToken(authToken);
    setUser(sessionUser);
  };

  const clearSession = () => {
    setInMemoryAuthCredentials(null, null);
    if (typeof window !== 'undefined') {
      localStorage.removeItem('mb_token');
      localStorage.removeItem('mb_api_key');
      localStorage.removeItem('mb_user');
    }
    tokenRef.current = null;
    userRef.current = null;
    setToken(null);
    setUser(null);
  };

  const updateSessionUser = (updatedUser: User, nextToken?: string) => {
    const resolvedToken = nextToken || tokenRef.current || getInMemoryAuthToken();
    setInMemoryAuthCredentials(resolvedToken || null, updatedUser?.apiKey ?? getInMemoryApiKey());
    if (nextToken) {
      tokenRef.current = nextToken;
      setToken(nextToken);
    }
    userRef.current = updatedUser;
    setUser(updatedUser);
  };

  const parseJsonResponse = async (res: Response): Promise<any> => {
    const text = await res.text().catch(() => '');
    try {
      return text ? JSON.parse(text) : {};
    } catch {
      return {
        success: false,
        error: `Server returned non-JSON response (HTTP ${res.status})`
      };
    }
  };

  const fetchCurrentUserStatus = async (
    authToken?: string | null,
    options: { silent?: boolean } = {}
  ): Promise<'ok' | 'unauthorized' | 'error'> => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return 'error';
    }
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId =
      controller && typeof window !== 'undefined'
        ? window.setTimeout(() => controller.abort(), 10000)
        : null;

    try {
      const activeToken = authToken || tokenRef.current || getInMemoryAuthToken();
      const activeApiKey = getInMemoryApiKey();
      const headers: Record<string, string> = {
        'X-Requested-With': 'XMLHttpRequest',
      };
      if (activeToken) headers['Authorization'] = `Bearer ${activeToken}`;
      if (activeApiKey) headers['x-api-key'] = activeApiKey;

      const res = await fetchWithOriginFallback('/api/auth/me', {
        signal: controller?.signal,
        credentials: 'include',
        headers,
      });
      if (res.ok) {
        const data = await parseJsonResponse(res);
        if (data.success && data.user) {
          persistSession(data.token || activeToken || '', data.user);
          return 'ok';
        }
      }
      if (res.status === 401 || res.status === 403) {
        return 'unauthorized';
      }
    } catch (err: any) {
      if (!options.silent && err?.name !== 'AbortError') {
        console.warn('Session validation paused due to network state:', err?.message || err);
      }
    } finally {
      if (timeoutId !== null && typeof window !== 'undefined') {
        window.clearTimeout(timeoutId);
      }
    }
    return 'error';
  };

  const fetchCurrentUser = async (authToken?: string | null): Promise<boolean> => {
    const status = await fetchCurrentUserStatus(authToken);
    return status === 'ok';
  };

  useEffect(() => {
    let active = true;

    const initAuth = async () => {
      if (!active || explicitLogoutRef.current) return;
      let status = await fetchCurrentUserStatus(null, { silent: true });

      // Retry once on transient network/5xx server restart error before deciding
      if (status === 'error' && active) {
        await new Promise(resolve => setTimeout(resolve, 900));
        if (active) {
          status = await fetchCurrentUserStatus(null, { silent: true });
        }
      }

      if (status === 'unauthorized' && active) {
        clearSession();
      }

      if (active) {
        setLoading(false);
      }
    };

    initAuth();

    const handleSessionRefreshEvent = (event: Event) => {
      const detail = (event as CustomEvent)?.detail;
      if (detail?.token && detail?.user) {
        persistSession(detail.token, detail.user);
      }
    };

    let lastSilentRefreshAt = 0;
    const refreshLiveSessionUser = () => {
      if (!active || explicitLogoutRef.current) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      if (!userRef.current) return;
      const now = Date.now();
      if (now - lastSilentRefreshAt < 4000) return;
      lastSilentRefreshAt = now;
      fetchCurrentUserStatus(tokenRef.current, { silent: true }).catch(() => {});
    };

    const handleWindowFocus = () => refreshLiveSessionUser();
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') refreshLiveSessionUser();
    };
    const refreshTimer = typeof window !== 'undefined' ? window.setInterval(refreshLiveSessionUser, 25000) : null;

    if (typeof window !== 'undefined') {
      window.addEventListener('mb-session-refreshed', handleSessionRefreshEvent);
      window.addEventListener('focus', handleWindowFocus);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      active = false;
      if (refreshTimer !== null && typeof window !== 'undefined') {
        window.clearInterval(refreshTimer);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('mb-session-refreshed', handleSessionRefreshEvent);
        window.removeEventListener('focus', handleWindowFocus);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, []);

  // Compatible bridge for Firebase/Mobile token login
  const loginWithFirebase = async (
    firebaseIdToken: string,
    email?: string,
    name?: string,
    avatarUrl?: string,
    phoneNumber?: string
  ): Promise<AuthActionResult> => {
    try {
      const res = await fetch(apiUrl('/api/auth/firebase-login'), {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          firebaseIdToken,
          email,
          name,
          avatarUrl,
          phoneNumber
        })
      });

      const data = await parseJsonResponse(res);
      if (res.ok && data.success && data.token && data.user) {
        persistSession(data.token, data.user);
        return {
          success: true,
          recoveredAccount: Boolean(data.recoveredAccount)
        };
      }
      return { success: false, error: data.error || `Authentication failed (HTTP ${res.status})` };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error during login' };
    }
  };

  // Self-Hosted Email & Password Sign In + JWT HttpOnly Cookie
  const login = async (email: string, password: string): Promise<AuthActionResult> => {
    const cleanEmail = email.trim().toLowerCase();
    try {
      const res = await fetch(apiUrl('/api/auth/login'), {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ email: cleanEmail, password }),
      });
      const data = await parseJsonResponse(res);
      if (res.ok && data.success && data.token && data.user) {
        persistSession(data.token, data.user);
        return { success: true };
      }
      return {
        success: false,
        error: data.error || `Login failed (HTTP ${res.status})`,
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Network error during login' };
    }
  };

  // Self-Hosted Email & Password Registration + JWT HttpOnly Cookie
  const register = async (name: string, email: string, password: string): Promise<AuthActionResult> => {
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = name.trim() || cleanEmail.split('@')[0];
    try {
      const res = await fetch(apiUrl('/api/auth/register'), {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ name: cleanName, email: cleanEmail, password }),
      });
      const data = await parseJsonResponse(res);
      if (res.ok && data.success && data.token && data.user) {
        persistSession(data.token, data.user);
        return { success: true };
      }
      return {
        success: false,
        error: data.error || `Registration failed (HTTP ${res.status})`,
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Network error during registration' };
    }
  };

  const recoverDeletedFirebaseAccount = async (
    email: string,
    newPassword: string,
    _name?: string,
    otpCode?: string
  ): Promise<AuthActionResult> => {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return { success: false, error: 'Please enter a valid email address.' };
    }

    if (otpCode && otpCode.trim()) {
      try {
        const res = await fetch(apiUrl('/api/auth/reset-password'), {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({ email: cleanEmail, otp: otpCode.trim(), newPassword }),
        });
        const data = await parseJsonResponse(res);
        if (res.ok && data.success && data.token && data.user) {
          persistSession(data.token, data.user);
          return { success: true, recoveredAccount: true };
        }
        return { success: false, error: data.error || `Recovery failed (HTTP ${res.status})` };
      } catch (err: any) {
        return { success: false, error: err?.message || 'Network error during password recovery' };
      }
    }

    const otpReq = await sendPasswordReset(cleanEmail);
    if (otpReq.success) {
      return {
        success: false,
        needsRecovery: true,
        error: 'Verification OTP issued for your email. Complete reset via /api/auth/reset-password or sign in with your password.'
      };
    }
    return otpReq;
  };

  const sendPasswordReset = async (email: string): Promise<AuthActionResult> => {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return { success: false, error: 'Please enter a valid email address.' };
    }
    try {
      const res = await fetch(apiUrl('/api/auth/forgot-password'), {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ email: cleanEmail }),
      });
      const data = await parseJsonResponse(res);
      if (res.ok && data.success) {
        return { success: true };
      }
      return {
        success: false,
        error: data.error || `Password reset failed (HTTP ${res.status})`
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Network error sending password reset OTP' };
    }
  };

  const signInWithFirebaseGoogle = async (): Promise<AuthActionResult> => {
    return {
      success: false,
      error: 'Self-Hosted mode mein web Google popup disable hai — kripya Email aur Password se Sign In karein. Mobile app ka Firebase Login API chalu hai.'
    };
  };

  const logout = () => {
    explicitLogoutRef.current = true;
    clearSession();
    fetch(apiUrl('/api/auth/logout'), {
      method: 'POST',
      credentials: 'include',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    }).catch(() => {});
  };

  const refreshUser = async () => {
    await fetchCurrentUser(tokenRef.current);
  };

  const isAdmin = user?.role === 'admin';
  const isAuthenticated = !!user && !!token;

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated,
        isAdmin,
        loading,
        login,
        register,
        recoverDeletedFirebaseAccount,
        sendPasswordReset,
        loginWithFirebase,
        signInWithFirebaseGoogle,
        updateSessionUser,
        logout,
        refreshUser
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
