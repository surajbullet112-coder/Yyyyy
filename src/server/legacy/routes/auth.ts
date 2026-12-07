// @ts-nocheck
import { Router, Response } from '../shims/express';
import bcrypt from 'bcryptjs';
import jwt from '../shims/jsonwebtoken';
import { db } from '../db';
import {
  AuthenticatedRequest,
  authenticate,
  optionalAuth,
  getJwtSecret,
  getTrustedBaseUrl,
  buildSessionCookieHeader,
  buildClearSessionCookieHeader,
} from '../middleware/auth';
import { verifyFirebaseIdToken } from '../services/firebaseVerify';
import {
  issueOtp,
  verifyAndConsumeOtp,
  normalizeOtpIdentifier,
  type OtpPurpose,
  type OtpChannel,
} from '../services/otpService';
import { deliverOtpMessage } from '../services/mailer';

const router = Router();

function attachSessionCookie(req: any, res: any, token: string) {
  const proto = String(req?.headers?.['x-forwarded-proto'] || req?.protocol || 'http').toLowerCase();
  const isSecure = proto === 'https';
  if (res?.headers?.append) {
    res.headers.append('Set-Cookie', buildSessionCookieHeader(token, isSecure));
  } else if (res?.setHeader) {
    res.setHeader('Set-Cookie', buildSessionCookieHeader(token, isSecure));
  }
}

function clearSessionCookie(req: any, res: any) {
  const proto = String(req?.headers?.['x-forwarded-proto'] || req?.protocol || 'http').toLowerCase();
  const isSecure = proto === 'https';
  if (res?.headers?.append) {
    res.headers.append('Set-Cookie', buildClearSessionCookieHeader(isSecure));
  } else if (res?.setHeader) {
    res.setHeader('Set-Cookie', buildClearSessionCookieHeader(isSecure));
  }
}

// Register new user with Self-Hosted Email/Password + bcrypt + JWT
router.post('/register', (req, res) => {
  try {
    const { name, email, password, username, phoneNumber } = req.body || {};

    if (!name || !email || !password) {
      return res.status(400).json({
        success: false,
        error: 'Name, email, and password are required.'
      });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    if (!cleanEmail.includes('@')) {
      return res.status(400).json({
        success: false,
        error: 'Please enter a valid email address.'
      });
    }

    if (String(password).length < 6) {
      return res.status(400).json({
        success: false,
        error: 'Password must be at least 6 characters long.'
      });
    }

    const existingUser = db.findUserByEmail(cleanEmail);
    if (existingUser) {
      return res.status(409).json({
        success: false,
        error: 'An account with this email already exists. Please sign in.'
      });
    }

    db.assertUniqueNonEmailIdentityFields({
      username: typeof username === 'string' ? username : undefined,
      phoneNumber: typeof phoneNumber === 'string' ? phoneNumber.trim() : undefined,
    });

    const configuredAdminEmail = process.env['ADMIN_EMAIL']?.trim().toLowerCase();
    const role: 'admin' | 'user' =
      configuredAdminEmail && configuredAdminEmail === cleanEmail ? 'admin' : 'user';

    const user = db.createUser({
      name: String(name).trim(),
      email: cleanEmail,
      password: String(password),
      username: typeof username === 'string' && username.trim() ? username.trim() : undefined,
      phoneNumber: typeof phoneNumber === 'string' && phoneNumber.trim() ? phoneNumber.trim() : undefined,
      authProvider: 'email',
      role,
    });

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      getJwtSecret(),
      { expiresIn: '365d' }
    );
    attachSessionCookie(req, res, token);

    return res.status(201).json({
      success: true,
      message: 'Account registered successfully.',
      token,
      user: {
        id: user.id,
        username: user.username,
        name: user.name,
        email: user.email,
        avatarUrl: (user as any).avatarUrl || '',
        bio: (user as any).bio || '',
        role: user.role,
        apiKey: user.apiKey,
        createdAt: user.createdAt,
      }
    });
  } catch (err: any) {
    const status = Number(err?.statusCode) || 500;
    if (status === 409) {
      return res.status(409).json({
        success: false,
        error: err.message || 'Email, username, or phone number is already in use.'
      });
    }
    if (status >= 500) {
      console.error('Registration error:', err);
    }
    return res.status(status).json({
      success: false,
      error: status >= 500 ? 'Server error during registration' : 'Unable to complete registration with the provided details.'
    });
  }
});

// Login (requires valid bcrypt passwordHash; never matches empty/placeholder hashes)
router.post('/login', (req, res) => {
  try {
    const { email, password } = req.body || {};

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        error: 'Email and password are required.'
      });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const user = db.findUserByEmail(cleanEmail);
    if (!user || !user.passwordHash || !String(user.passwordHash).startsWith('$2')) {
      return res.status(401).json({
        success: false,
        error: 'Invalid email or password.'
      });
    }

    const isMatch = bcrypt.compareSync(String(password), user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        error: 'Invalid email or password.'
      });
    }

    const synced = db.getUserSyncedProfile(user.id);
    const syncedUser = synced?.user;
    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      getJwtSecret(),
      { expiresIn: '365d' }
    );
    attachSessionCookie(req, res, token);

    return res.json({
      success: true,
      message: 'Login successful',
      token,
      user: {
        id: user.id,
        firebaseUid: user.firebaseUid,
        username: user.username,
        name: user.name,
        email: user.email,
        phoneNumber: user.phoneNumber,
        avatarUrl: (user as any).avatarUrl || '',
        bio: (user as any).bio || '',
        socialLinks: (user as any).socialLinks || {},
        role: user.role,
        apiKey: user.apiKey,
        followersCount: syncedUser?.followersCount ?? user.followersCount ?? 0,
        followingCount: syncedUser?.followingCount ?? user.followingCount ?? 0,
        totalLikes: syncedUser?.totalLikesReceived ?? user.totalLikes ?? 0,
        totalVideos: syncedUser?.totalUploads ?? user.totalVideos ?? 0,
        isVerified: user.isVerified || false,
        createdAt: user.createdAt,
      }
    });
  } catch (err: any) {
    console.error('Login error:', err);
    return res.status(500).json({
      success: false,
      error: err.message || 'Server error during login'
    });
  }
});

// Google Authentication Route (Requires verified Firebase ID Token — no passwordless email spoofing)
router.post('/google', async (req, res) => {
  try {
    const rawToken = req.body?.firebaseIdToken || req.body?.token;
    if (!rawToken || typeof rawToken !== 'string') {
      return res.status(401).json({
        success: false,
        error: 'Verified Firebase Google token is required.'
      });
    }

    const verified = await verifyFirebaseIdToken(rawToken);
    const firebaseUid = verified.user_id || verified.sub;
    const email = verified.email;
    if (!email) {
      return res.status(400).json({
        success: false,
        error: 'Google email missing from verified token.'
      });
    }

    const user = db.createUserWithFirebase({
      firebaseUid,
      email,
      emailVerified: verified.email_verified === true,
      name: verified.name || verified.display_name || req.body?.name,
      avatarUrl: verified.picture || verified.avatar_url,
      phoneNumber: verified.phone_number
    });

    const token = jwt.sign(
      { id: user.id, firebaseUid: user.firebaseUid, email: user.email, role: user.role },
      getJwtSecret(),
      { expiresIn: '365d' }
    );

    return res.json({
      success: true,
      message: 'Google sign-in successful',
      token,
      user: {
        id: user.id,
        firebaseUid: user.firebaseUid,
        name: user.name,
        email: user.email,
        phoneNumber: user.phoneNumber,
        authProvider: user.authProvider || 'google',
        role: user.role,
        apiKey: user.apiKey,
        createdAt: user.createdAt
      }
    });
  } catch (err: any) {
    const status = Number(err?.statusCode) || 401;
    return res.status(status).json({
      success: false,
      error: err?.message || 'Invalid Google Firebase token'
    });
  }
});

// Phone Number Authentication Route (Requires verified Firebase Phone Auth ID Token)
router.post('/phone', async (req, res) => {
  try {
    const rawToken = req.body?.firebaseIdToken || req.body?.token;
    if (!rawToken || typeof rawToken !== 'string') {
      return res.status(401).json({
        success: false,
        error: 'Verified Firebase Phone Auth token is required.'
      });
    }

    const verified = await verifyFirebaseIdToken(rawToken);
    const firebaseUid = verified.user_id || verified.sub;
    const cleanPhone = (verified.phone_number || '').trim();
    if (!cleanPhone) {
      return res.status(400).json({
        success: false,
        error: 'Phone number missing from verified Firebase token.'
      });
    }

    const phoneEmail = (verified.email && verified.email_verified === true)
      ? verified.email
      : `phone_${cleanPhone.replace(/\D/g, '')}@mastibash.local`;
    const user = db.createUserWithFirebase({
      firebaseUid,
      email: phoneEmail,
      emailVerified: Boolean(verified.email && verified.email_verified === true),
      name: req.body?.name || verified.name || `User ${cleanPhone.slice(-4)}`,
      phoneNumber: cleanPhone
    });

    const token = jwt.sign(
      { id: user.id, firebaseUid: user.firebaseUid, email: user.email, role: user.role },
      getJwtSecret(),
      { expiresIn: '365d' }
    );

    return res.json({
      success: true,
      message: 'Phone login successful',
      token,
      user: {
        id: user.id,
        firebaseUid: user.firebaseUid,
        name: user.name,
        email: user.email,
        phoneNumber: user.phoneNumber || cleanPhone,
        authProvider: 'phone',
        role: user.role,
        apiKey: user.apiKey,
        createdAt: user.createdAt
      }
    });
  } catch (err: any) {
    const status = Number(err?.statusCode) || 401;
    return res.status(status).json({
      success: false,
      error: err?.message || 'Invalid Firebase phone token'
    });
  }
});

// Seamless Email Authentication & Sync (Requires verified Firebase ID Token OR authenticated caller scoped to self/non-admin)
router.post('/email-sync', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { firebaseIdToken, token: bodyToken, email, name, username, avatarUrl, userAvatar, bio, socialLinks, followersCount, followingCount } = req.body || {};

    let verifiedEmail: string | undefined;
    let verifiedEmailFlag = false;
    let verifiedUid: string | undefined;
    let verifiedName: string | undefined;
    let verifiedAvatar: string | undefined;

    const rawFbToken = firebaseIdToken || bodyToken;
    if (rawFbToken && typeof rawFbToken === 'string') {
      try {
        const verified = await verifyFirebaseIdToken(rawFbToken);
        verifiedEmail = verified.email?.toLowerCase();
        verifiedEmailFlag = verified.email_verified === true;
        verifiedUid = verified.user_id || verified.sub;
        verifiedName = verified.name || verified.display_name;
        verifiedAvatar = verified.picture || verified.avatar_url;
      } catch (verifyErr: any) {
        return res.status(401).json({
          success: false,
          error: verifyErr?.message || 'Invalid Firebase ID token'
        });
      }
    }

    if (!verifiedUid && !req.user) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required. Sign in with Firebase or provide a valid API key.'
      });
    }

    const cleanEmail = verifiedEmail || (email && typeof email === 'string' && email.includes('@') ? email.trim().toLowerCase() : undefined);
    if (!cleanEmail) {
      return res.status(400).json({
        success: false,
        error: 'Valid email address is required.'
      });
    }

    const isAdminCaller = req.user?.role === 'admin';
    const isSelfCaller = req.user?.email?.toLowerCase() === cleanEmail;
    if (!verifiedUid && !isAdminCaller && !isSelfCaller) {
      return res.status(403).json({
        success: false,
        error: 'Permission denied: you can only sync your own account.'
      });
    }

    // Prevent API-key app sync from impersonating or extracting admin credentials
    const existingTarget = db.findUserByEmail(cleanEmail);
    if (existingTarget?.role === 'admin' && !verifiedUid && !(req.authMethod === 'bearer' && isSelfCaller)) {
      return res.status(403).json({
        success: false,
        error: 'Admin accounts require direct Firebase authentication.'
      });
    }

    const displayName = name || verifiedName || cleanEmail.split('@')[0];
    const effectiveAvatar = avatarUrl !== undefined ? avatarUrl : (userAvatar !== undefined ? userAvatar : verifiedAvatar);
    const user = verifiedUid
      ? db.createUserWithFirebase({
          firebaseUid: verifiedUid,
          email: cleanEmail,
          emailVerified: verifiedEmailFlag,
          name: displayName,
          avatarUrl: effectiveAvatar,
          username
        })
      : db.findOrCreateUserByEmail(cleanEmail, displayName, effectiveAvatar);

    db.syncUserFromApp({
      userId: user.id,
      userName: displayName,
      username,
      userAvatar: effectiveAvatar,
      email: cleanEmail,
      bio,
      socialLinks,
      followersCount: followersCount !== undefined && Number.isFinite(Number(followersCount)) ? Number(followersCount) : undefined,
      followingCount: followingCount !== undefined && Number.isFinite(Number(followingCount)) ? Number(followingCount) : undefined,
    });

    const synced = db.getUserSyncedProfile(user.id);
    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      getJwtSecret(),
      { expiresIn: '365d' }
    );

    return res.json({
      success: true,
      message: 'User authenticated and synced by email with Masti Bash Cloud',
      token,
      user: {
        id: user.id,
        username: user.username,
        name: user.name,
        email: user.email,
        phoneNumber: user.phoneNumber,
        avatarUrl: (user as any).avatarUrl || '',
        bio: (user as any).bio || '',
        socialLinks: (user as any).socialLinks || {},
        followersCount: synced.user.followersCount,
        followingCount: synced.user.followingCount,
        role: user.role,
        apiKey: user.apiKey,
        createdAt: user.createdAt
      }
    });
  } catch (err: any) {
    const status = Number(err?.statusCode) || 500;
    if (status >= 500) {
      console.error('Email sync auth error:', err);
    }
    return res.status(status).json({
      success: false,
      error: err.message || 'Server error during email authentication'
    });
  }
});

// Alias: /api/auth/masti-user (Protected)
router.post('/masti-user', authenticate, (req: AuthenticatedRequest, res: Response) => {
  const { email, name, username, avatarUrl, userAvatar, userId, bio, socialLinks, followersCount, followingCount } = req.body || {};
  const effectiveAvatar = avatarUrl !== undefined ? avatarUrl : userAvatar;
  const isAdminCaller = req.user?.role === 'admin';

  if (!email && userId) {
    const targetId = isAdminCaller ? String(userId) : req.user!.id;
    const targetUser = db.findUserByIdentifier(targetId);
    if (targetUser?.role === 'admin' && req.user!.id !== targetUser.id) {
      return res.status(403).json({ success: false, error: 'Cannot sync admin account with this credential.' });
    }
    const synced = db.syncUserFromApp({
      userId: targetId,
      username,
      userName: name || 'Masti User',
      userAvatar: effectiveAvatar,
      email,
      bio,
      socialLinks,
      followersCount: followersCount !== undefined && Number.isFinite(Number(followersCount)) ? Number(followersCount) : undefined,
      followingCount: followingCount !== undefined && Number.isFinite(Number(followingCount)) ? Number(followingCount) : undefined,
    });
    return res.json({ success: true, data: synced, user: synced.user });
  }
  if (!email) {
    return res.status(400).json({ success: false, error: 'Email or userId is required' });
  }
  const cleanEmail = String(email).trim().toLowerCase();
  const isSelf = req.user?.email?.toLowerCase() === cleanEmail;
  if (!isAdminCaller && !isSelf) {
    return res.status(403).json({ success: false, error: 'Permission denied: you can only sync your own email.' });
  }
  const existingTarget = db.findUserByEmail(cleanEmail);
  if (existingTarget?.role === 'admin' && !(req.authMethod === 'bearer' && isSelf)) {
    return res.status(403).json({ success: false, error: 'Admin accounts require direct Firebase sign-in.' });
  }

  const user = db.findOrCreateUserByEmail(cleanEmail, name, effectiveAvatar);
  const synced = db.syncUserFromApp({
    userId: user.id,
    username,
    userName: name || user.name,
    userAvatar: effectiveAvatar,
    email: cleanEmail,
    bio,
    socialLinks,
    followersCount: followersCount !== undefined && Number.isFinite(Number(followersCount)) ? Number(followersCount) : undefined,
    followingCount: followingCount !== undefined && Number.isFinite(Number(followingCount)) ? Number(followingCount) : undefined,
  });
  const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, getJwtSecret(), { expiresIn: '365d' });
  return res.json({
    success: true,
    token,
    data: synced,
    user: {
      id: user.id,
      username: user.username,
      name: user.name,
      email: user.email,
      avatarUrl: (user as any).avatarUrl || '',
      bio: (user as any).bio || '',
      socialLinks: (user as any).socialLinks || {},
      followersCount: synced.user.followersCount,
      followingCount: synced.user.followingCount,
      apiKey: user.apiKey
    }
  });
});

// Check whether an email already has saved MastiBase data (for deleted Firebase account recovery)
router.post('/check-recovery', (req, res) => {
  return res.json({
    success: true,
    message: 'If this email has saved app data, signing in with Firebase using it will reconnect that data.'
  });
});

// Firebase Login & Sync Endpoint (Requires verified Firebase ID Token, or authenticated admin x-api-key for non-admin sync)
router.post('/firebase-login', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { firebaseIdToken, token, firebaseUid, email, name, avatarUrl, phoneNumber, username } = req.body || {};

    let targetUid = firebaseUid;
    let targetEmail = email;
    let targetName = name;
    let targetAvatar = avatarUrl;
    let targetPhone = phoneNumber;
    const targetUsername = username;
    let hasVerifiedFirebaseToken = false;
    let hasVerifiedEmail = false;

    const rawToken = firebaseIdToken || token;
    if (rawToken && typeof rawToken === 'string') {
      try {
        const verifiedPayload = await verifyFirebaseIdToken(rawToken);
        targetUid = verifiedPayload.user_id || verifiedPayload.sub;
        targetEmail = verifiedPayload.email || targetEmail;
        hasVerifiedEmail = Boolean(verifiedPayload.email && verifiedPayload.email_verified === true);
        targetName = verifiedPayload.name || verifiedPayload.display_name || targetName;
        targetAvatar = verifiedPayload.picture || verifiedPayload.avatar_url || targetAvatar;
        targetPhone = verifiedPayload.phone_number || targetPhone;
        hasVerifiedFirebaseToken = true;
      } catch (verifyErr: any) {
        return res.status(401).json({
          success: false,
          error: verifyErr?.message || 'Invalid or expired Firebase ID token.'
        });
      }
    }

    if (!hasVerifiedFirebaseToken) {
      const isTrustedAdminApiKey = req.user?.role === 'admin' && req.authMethod === 'apiKey';
      if (!isTrustedAdminApiKey) {
        return res.status(401).json({
          success: false,
          error: 'Verified Firebase ID token is required to sign in.'
        });
      }
      const existingByEmail = targetEmail ? db.findUserByEmail(String(targetEmail).trim().toLowerCase()) : undefined;
      const existingByUid = targetUid ? db.findUserByIdentifier(String(targetUid).trim()) : undefined;
      if (existingByEmail?.role === 'admin' || existingByUid?.role === 'admin') {
        return res.status(403).json({
          success: false,
          error: 'Admin login requires direct Firebase ID token verification.'
        });
      }
      // Trusted admin API key delegation can explicitly sync non-admin accounts
      hasVerifiedEmail = Boolean(req.body?.emailVerified === true || existingByEmail);
    }

    if (!targetUid && !targetEmail) {
      return res.status(400).json({
        success: false,
        error: 'firebaseUid or email is required for Firebase login & MastiBase sync.'
      });
    }

    const effectiveUid = targetUid || `fb_${(targetEmail || '').replace(/[^a-zA-Z0-9]/g, '_')}`;
    const existingBeforeSync = targetEmail ? db.findUserByEmail(String(targetEmail).trim().toLowerCase()) : undefined;
    const wasRecoveredFromDeletedFirebase = Boolean(
      existingBeforeSync &&
      hasVerifiedEmail &&
      existingBeforeSync.firebaseUid &&
      existingBeforeSync.firebaseUid !== effectiveUid
    );

    const user = db.createUserWithFirebase({
      firebaseUid: effectiveUid,
      email: targetEmail,
      emailVerified: hasVerifiedEmail,
      name: targetName,
      avatarUrl: targetAvatar,
      phoneNumber: targetPhone,
      username: targetUsername
    });

    const synced = db.getUserSyncedProfile(user.id);
    const authToken = jwt.sign(
      { id: user.id, firebaseUid: user.firebaseUid, email: user.email, role: user.role },
      getJwtSecret(),
      { expiresIn: '365d' }
    );

    return res.json({
      success: true,
      recoveredAccount: wasRecoveredFromDeletedFirebase,
      message: wasRecoveredFromDeletedFirebase
        ? 'Welcome back! Your Firebase login was re-linked and all existing MastiBase data was recovered.'
        : 'Firebase user authenticated and mapped to permanent MastiBase identity',
      token: authToken,
      mastiBaseUserId: user.id,
      user: {
        id: user.id,
        firebaseUid: user.firebaseUid,
        username: user.username,
        name: user.name,
        email: user.email,
        phoneNumber: user.phoneNumber,
        avatarUrl: (user as any).avatarUrl || '',
        bio: (user as any).bio || '',
        socialLinks: (user as any).socialLinks || {},
        role: user.role,
        apiKey: user.apiKey,
        followersCount: synced?.user?.followersCount ?? user.followersCount ?? 0,
        followingCount: synced?.user?.followingCount ?? user.followingCount ?? 0,
        totalLikes: synced?.user?.totalLikesReceived ?? user.totalLikes ?? 0,
        totalVideos: synced?.user?.totalUploads ?? user.totalVideos ?? 0,
        isVerified: user.isVerified || false,
        privacySettings: user.privacySettings,
        notificationSettings: user.notificationSettings,
        createdAt: user.createdAt
      }
    });
  } catch (err: any) {
    const status = Number(err?.statusCode) || 500;
    if (status >= 500) {
      console.error('Firebase login error:', err);
    }
    return res.status(status).json({ success: false, error: err.message || 'Failed to authenticate Firebase user' });
  }
});

// Alias: /api/auth/firebase-sync
router.post('/firebase-sync', (req, res) => {
  return (router as any).handle({ ...req, url: '/firebase-login' }, res);
});

// Get personal Quick API Key for the currently authenticated user only
router.get('/quick-key', authenticate, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ success: false, error: 'Unauthorized' });
  }
  const apiKey = req.user.apiKey || '';
  const baseUrl = getTrustedBaseUrl(req) || process.env['APP_URL']?.trim().replace(/\/+$/, '') || 'http://localhost:3000';

  return res.json({
    success: true,
    apiKey,
    baseUrl,
    headerName: 'x-api-key',
    replitSecret: {
      key: 'MASTI_API_KEY',
      value: apiKey
    },
    sampleCurl: `curl -H "x-api-key: ${apiKey}" "${baseUrl}/api/videos/feed"`
  });
});

const ALLOWED_OTP_PURPOSES = new Set<OtpPurpose>(['login', 'reset_password', 'verify_email', 'recovery']);

// Self-hosted Email / Phone OTP issuance
router.post('/send-otp', async (req, res) => {
  try {
    const { email, phoneNumber, purpose: rawPurpose } = req.body || {};
    const purpose: OtpPurpose = ALLOWED_OTP_PURPOSES.has(rawPurpose) ? rawPurpose : 'login';

    let channel: OtpChannel;
    let identifier = '';
    if (typeof email === 'string' && email.trim()) {
      const cleanEmail = normalizeOtpIdentifier(email, 'email');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return res.status(400).json({ success: false, error: 'Please enter a valid email address.' });
      }
      channel = 'email';
      identifier = cleanEmail;
    } else if (typeof phoneNumber === 'string' && phoneNumber.trim()) {
      const cleanPhone = normalizeOtpIdentifier(phoneNumber, 'phone');
      if (cleanPhone.replace(/\D/g, '').length < 6) {
        return res.status(400).json({ success: false, error: 'Please enter a valid phone number.' });
      }
      channel = 'phone';
      identifier = cleanPhone;
    } else {
      return res.status(400).json({ success: false, error: 'Email or phone number is required.' });
    }

    if (purpose === 'reset_password' || purpose === 'recovery') {
      const existing = channel === 'email'
        ? db.findUserByEmail(identifier)
        : db.findUserByPhone(identifier);
      if (!existing) {
        return res.json({
          success: true,
          message: 'If an account matches this contact, a 6-digit verification OTP has been sent.',
          channel,
          expiresInSeconds: 600,
        });
      }
    }

    const { code, expiresInSeconds } = issueOtp({ identifier, channel, purpose });
    const delivery = await deliverOtpMessage({
      recipient: identifier,
      channel,
      purpose,
      code,
      expiresInSeconds,
    });

    return res.json({
      success: true,
      message: channel === 'email'
        ? 'A 6-digit verification OTP has been issued for your email.'
        : 'A 6-digit verification OTP has been issued for your phone number.',
      channel,
      expiresInSeconds,
      transport: delivery.transport,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Failed to issue OTP.' });
  }
});

// Self-hosted OTP verification & JWT sign-in
router.post('/verify-otp', (req, res) => {
  try {
    const { email, phoneNumber, otp, code, purpose: rawPurpose, name } = req.body || {};
    const purpose: OtpPurpose = ALLOWED_OTP_PURPOSES.has(rawPurpose) ? rawPurpose : 'login';
    const submittedCode = String(otp ?? code ?? '').trim();

    let channel: OtpChannel;
    let identifier = '';
    if (typeof email === 'string' && email.trim()) {
      channel = 'email';
      identifier = normalizeOtpIdentifier(email, 'email');
    } else if (typeof phoneNumber === 'string' && phoneNumber.trim()) {
      channel = 'phone';
      identifier = normalizeOtpIdentifier(phoneNumber, 'phone');
    } else {
      return res.status(400).json({ success: false, error: 'Email or phone number is required.' });
    }

    const verified = verifyAndConsumeOtp({
      identifier,
      channel,
      purpose,
      code: submittedCode,
    });
    if (!verified.ok) {
      return res.status(verified.status).json({ success: false, error: verified.error });
    }

    let user = channel === 'email'
      ? db.findUserByEmail(identifier)
      : db.findUserByPhone(identifier);

    if (!user && purpose === 'login') {
      if (channel === 'email') {
        const configuredAdminEmail = process.env['ADMIN_EMAIL']?.trim().toLowerCase();
        const role: 'admin' | 'user' =
          configuredAdminEmail && configuredAdminEmail === identifier ? 'admin' : 'user';
        const displayName = typeof name === 'string' && name.trim() ? name.trim() : identifier.split('@')[0];
        user = db.createUser({
          name: displayName,
          email: identifier,
          authProvider: 'email',
          role,
        });
      } else {
        const digits = identifier.replace(/\D/g, '');
        const phoneEmail = `phone_${digits}@mastibase.local`;
        const displayName = typeof name === 'string' && name.trim() ? name.trim() : `User ${digits.slice(-4)}`;
        user = db.createUser({
          name: displayName,
          email: phoneEmail,
          phoneNumber: identifier,
          authProvider: 'phone',
          role: 'user',
        });
      }
    }

    if (!user) {
      return res.status(404).json({ success: false, error: 'Account not found.' });
    }

    if (channel === 'email') {
      user.emailVerified = true;
      user.isVerified = true;
    } else {
      user.isVerified = true;
      if (!user.phoneNumber) user.phoneNumber = identifier;
    }
    user.updatedAt = new Date().toISOString();
    db.persistChanges();

    const synced = db.getUserSyncedProfile(user.id);
    const syncedUser = synced?.user;
    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      getJwtSecret(),
      { expiresIn: '365d' }
    );
    attachSessionCookie(req, res, token);

    return res.json({
      success: true,
      message: 'OTP verified successfully.',
      token,
      user: {
        id: user.id,
        firebaseUid: user.firebaseUid,
        username: user.username,
        name: user.name,
        email: user.email,
        phoneNumber: user.phoneNumber,
        avatarUrl: (user as any).avatarUrl || '',
        bio: (user as any).bio || '',
        socialLinks: (user as any).socialLinks || {},
        role: user.role,
        apiKey: user.apiKey,
        followersCount: syncedUser?.followersCount ?? user.followersCount ?? 0,
        followingCount: syncedUser?.followingCount ?? user.followingCount ?? 0,
        totalLikes: syncedUser?.totalLikesReceived ?? user.totalLikes ?? 0,
        totalVideos: syncedUser?.totalUploads ?? user.totalVideos ?? 0,
        isVerified: user.isVerified || false,
        createdAt: user.createdAt,
      }
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Failed to verify OTP.' });
  }
});

// Self-hosted forgot-password (anti-enumeration 200 response; sends reset OTP if user exists)
router.post('/forgot-password', async (req, res) => {
  try {
    const cleanEmail = normalizeOtpIdentifier(String(req.body?.email || ''), 'email');
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ success: false, error: 'Please enter a valid email address.' });
    }

    const user = db.findUserByEmail(cleanEmail);
    if (user) {
      const { code, expiresInSeconds } = issueOtp({
        identifier: cleanEmail,
        channel: 'email',
        purpose: 'reset_password',
      });
      await deliverOtpMessage({
        recipient: cleanEmail,
        channel: 'email',
        purpose: 'reset_password',
        code,
        expiresInSeconds,
      });
    }

    return res.json({
      success: true,
      message: 'If an account with this email exists, a 6-digit password reset OTP has been sent.',
      expiresInSeconds: 600,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Failed to initiate password reset.' });
  }
});

// Self-hosted reset-password using verified 6-digit OTP (preserves all user data & wallet/earnings)
router.post('/reset-password', (req, res) => {
  try {
    const { email, otp, code, newPassword } = req.body || {};
    const cleanEmail = normalizeOtpIdentifier(String(email || ''), 'email');
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ success: false, error: 'Please enter a valid email address.' });
    }
    if (!newPassword || String(newPassword).length < 6) {
      return res.status(400).json({ success: false, error: 'New password must be at least 6 characters long.' });
    }

    const verified = verifyAndConsumeOtp({
      identifier: cleanEmail,
      channel: 'email',
      purpose: 'reset_password',
      code: String(otp ?? code ?? '').trim(),
    });
    if (!verified.ok) {
      return res.status(verified.status).json({ success: false, error: verified.error });
    }

    const dbUser = db.findUserByEmail(cleanEmail);
    if (!dbUser) {
      return res.status(404).json({ success: false, error: 'Account not found.' });
    }

    dbUser.passwordHash = bcrypt.hashSync(String(newPassword), bcrypt.genSaltSync(10));
    dbUser.emailVerified = true;
    dbUser.isVerified = true;
    dbUser.updatedAt = new Date().toISOString();
    db.persistChanges();

    const synced = db.getUserSyncedProfile(dbUser.id);
    const syncedUser = synced?.user;
    const token = jwt.sign(
      { id: dbUser.id, email: dbUser.email, role: dbUser.role },
      getJwtSecret(),
      { expiresIn: '365d' }
    );
    attachSessionCookie(req, res, token);

    return res.json({
      success: true,
      message: 'Password reset successful. All your account data and wallet balance are preserved.',
      token,
      user: {
        id: dbUser.id,
        firebaseUid: dbUser.firebaseUid,
        username: dbUser.username,
        name: dbUser.name,
        email: dbUser.email,
        phoneNumber: dbUser.phoneNumber,
        avatarUrl: (dbUser as any).avatarUrl || '',
        bio: (dbUser as any).bio || '',
        socialLinks: (dbUser as any).socialLinks || {},
        role: dbUser.role,
        apiKey: dbUser.apiKey,
        followersCount: syncedUser?.followersCount ?? dbUser.followersCount ?? 0,
        followingCount: syncedUser?.followingCount ?? dbUser.followingCount ?? 0,
        totalLikes: syncedUser?.totalLikesReceived ?? dbUser.totalLikes ?? 0,
        totalVideos: syncedUser?.totalUploads ?? dbUser.totalVideos ?? 0,
        isVerified: dbUser.isVerified || false,
        createdAt: dbUser.createdAt,
      }
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Failed to reset password.' });
  }
});

// Self-hosted logout (clears HttpOnly session cookie)
router.post('/logout', (req, res) => {
  clearSessionCookie(req, res);
  return res.json({ success: true, message: 'Signed out successfully.' });
});

// Authenticated self-service password set/update (lets existing migrated users set a self-hosted password)
router.post('/change-password', authenticate, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ success: false, error: 'Unauthorized' });
  }
  const { currentPassword, newPassword } = req.body || {};
  if (!newPassword || String(newPassword).length < 6) {
    return res.status(400).json({ success: false, error: 'New password must be at least 6 characters long.' });
  }
  const dbUser = db.findUserById(req.user.id);
  if (!dbUser) {
    return res.status(404).json({ success: false, error: 'User not found.' });
  }
  if (dbUser.passwordHash && String(dbUser.passwordHash).startsWith('$2')) {
    if (!currentPassword || !bcrypt.compareSync(String(currentPassword), dbUser.passwordHash)) {
      return res.status(401).json({ success: false, error: 'Current password is incorrect.' });
    }
  }
  dbUser.passwordHash = bcrypt.hashSync(String(newPassword), bcrypt.genSaltSync(10));
  dbUser.updatedAt = new Date().toISOString();
  db.persistChanges();
  return res.json({ success: true, message: 'Password updated successfully.' });
});

// Get current user profile
router.get('/me', authenticate, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ success: false, error: 'Unauthorized' });
  }

  const synced = db.getUserSyncedProfile(req.user.id);
  const syncedUser = synced?.user;
  const freshToken = jwt.sign(
    { id: req.user.id, email: req.user.email, role: req.user.role },
    getJwtSecret(),
    { expiresIn: '365d' }
  );

  return res.json({
    success: true,
    token: freshToken,
    user: {
      id: req.user.id,
      firebaseUid: req.user.firebaseUid,
      username: req.user.username,
      name: req.user.name,
      email: req.user.email,
      phoneNumber: req.user.phoneNumber,
      authProvider: req.user.authProvider,
      avatarUrl: (req.user as any).avatarUrl || '',
      bio: (req.user as any).bio || '',
      socialLinks: (req.user as any).socialLinks || {},
      role: req.user.role,
      apiKey: req.user.apiKey,
      followersCount: syncedUser?.followersCount ?? req.user.followersCount ?? 0,
      followingCount: syncedUser?.followingCount ?? req.user.followingCount ?? 0,
      postsCount: syncedUser?.postsCount ?? 0,
      totalVideos: syncedUser?.totalUploads ?? 0,
      totalLikes: syncedUser?.totalLikesReceived ?? 0,
      totalComments: syncedUser?.totalCommentsReceived ?? 0,
      totalShares: syncedUser?.totalSharesReceived ?? 0,
      totalSaves: syncedUser?.totalSavesReceived ?? 0,
      isVerified: req.user.isVerified || false,
      privacySettings: req.user.privacySettings,
      notificationSettings: req.user.notificationSettings,
      createdAt: req.user.createdAt
    }
  });
});

export default router;
