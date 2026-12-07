import { relations } from 'drizzle-orm';
import {
  bigint,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. Users & Auth
export const users = pgTable(
  'users',
  {
    id: text('id').primaryKey(), // Permanent MastiBase ID (e.g. usr_...)
    firebaseUid: text('firebase_uid').unique(),
    authUserId: text('auth_user_id'),
    username: text('username').unique(),
    name: text('name').notNull(),
    email: text('email').notNull().unique(),
    phoneNumber: text('phone_number'),
    authProvider: text('auth_provider').notNull().default('email'),
    avatarUrl: text('avatar_url').notNull().default(''),
    bio: text('bio').notNull().default(''),
    socialLinks: jsonb('social_links').$type<Record<string, string>>().notNull().default({}),
    followersCount: integer('followers_count').notNull().default(0),
    followingCount: integer('following_count').notNull().default(0),
    postsCount: integer('posts_count').notNull().default(0),
    totalLikes: integer('total_likes').notNull().default(0),
    totalComments: integer('total_comments').notNull().default(0),
    totalShares: integer('total_shares').notNull().default(0),
    totalSaves: integer('total_saves').notNull().default(0),
    totalVideos: integer('total_videos').notNull().default(0),
    isVerified: boolean('is_verified').notNull().default(false),
    emailVerified: boolean('email_verified').notNull().default(false),
    monetizationStatus: text('monetization_status').notNull().default('eligible'),
    privacySettings: jsonb('privacy_settings').$type<Record<string, boolean>>().notNull().default({}),
    notificationSettings: jsonb('notification_settings').$type<Record<string, boolean>>().notNull().default({}),
    blockedUsers: jsonb('blocked_users').$type<string[]>().notNull().default([]),
    mutedUsers: jsonb('muted_users').$type<string[]>().notNull().default([]),
    passwordHash: text('password_hash').notNull().default(''),
    role: text('role').notNull().default('user'),
    apiKey: text('api_key').notNull().unique(),
    legacyMetadata: jsonb('legacy_metadata').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_users_email').on(table.email),
    index('idx_users_firebase_uid').on(table.firebaseUid),
    index('idx_users_phone_number').on(table.phoneNumber),
  ]
);

// 2. User Monetization & Wallet Profile
export const userMonetizationProfiles = pgTable('user_monetization_profiles', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  monetizationStatus: text('monetization_status').notNull().default('eligible'),
  isEnabled: boolean('is_enabled').notNull().default(false),
  statusMessage: text('status_message'),
  appSyncStatus: text('app_sync_status'),
  totalEarnings: doublePrecision('total_earnings').notNull().default(0),
  walletBalance: doublePrecision('wallet_balance').notNull().default(0),
  hasWalletOverride: boolean('has_wallet_override').notNull().default(false),
  hasEarningsOverride: boolean('has_earnings_override').notNull().default(false),
  estimatedMonthlyRevenue: doublePrecision('estimated_monthly_revenue').notNull().default(0),
  rpm: doublePrecision('rpm').notNull().default(10),
  cpm: doublePrecision('cpm').notNull().default(10),
  rewardViewsTarget: integer('reward_views_target').notNull().default(1000),
  rewardAmount: doublePrecision('reward_amount').notNull().default(10),
  perViewEarning: doublePrecision('per_view_earning').notNull().default(0.01),
  totalViews: integer('total_views').notNull().default(0),
  monetizedViews: integer('monetized_views').notNull().default(0),
  currency: text('currency').notNull().default('INR'),
  payoutSetupCompleted: boolean('payout_setup_completed').notNull().default(false),
  payoutSetupUpdatedAt: timestamp('payout_setup_updated_at', { withTimezone: true }),
  extraSettings: jsonb('extra_settings').$type<Record<string, unknown>>().notNull().default({}),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// 3. User Payout Bank & KYC Details
export const userPayoutKyc = pgTable('user_payout_kyc', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  method: text('method'),
  originalName: text('original_name'),
  accountHolderName: text('account_holder_name'),
  bankName: text('bank_name'),
  accountNumber: text('account_number'),
  ifsc: text('ifsc'),
  upiId: text('upi_id'),
  phonepeUpiId: text('phonepe_upi_id'),
  panNumber: text('pan_number'),
  panHolderName: text('pan_holder_name'),
  panVerified: boolean('pan_verified').notNull().default(false),
  panVerificationStatus: text('pan_verification_status').notNull().default('unverified'),
  country: text('country'),
  state: text('state'),
  district: text('district'),
  post: text('post'),
  zipCode: text('zip_code'),
  mobileNumber: text('mobile_number'),
  gmailAddress: text('gmail_address'),
  rawDetails: jsonb('raw_details').$type<Record<string, unknown>>().notNull().default({}),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// 4. Media / Video Records (including Adaptive Quality & HLS Metadata)
export const mediaFiles = pgTable(
  'media_files',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    userEmail: text('user_email'),
    userName: text('user_name'),
    userAvatar: text('user_avatar'),
    originalName: text('original_name').notNull(),
    storedName: text('stored_name').notNull(),
    mediaType: text('media_type').notNull(), // image | video | audio
    mimeType: text('mime_type').notNull(),
    fileSize: bigint('file_size', { mode: 'number' }).notNull().default(0),
    fileUrl: text('file_url').notNull(),
    videoUrl: text('video_url'),
    thumbnailUrl: text('thumbnail_url'),
    posterUrl: text('poster_url'),
    title: text('title'),
    caption: text('caption'),
    hashtags: jsonb('hashtags').$type<string[]>().notNull().default([]),
    mentions: jsonb('mentions').$type<string[]>().notNull().default([]),
    music: jsonb('music').$type<Record<string, unknown> | null>(),
    audioUrl: text('audio_url'),
    soundtrackTitle: text('soundtrack_title'),
    duration: doublePrecision('duration'),
    width: integer('width'),
    height: integer('height'),
    sourceShortSide: integer('source_short_side'),
    visibility: text('visibility').notNull().default('public'),
    tokenVersion: integer('token_version').notNull().default(1),
    commentsEnabled: boolean('comments_enabled').notNull().default(true),
    duetEnabled: boolean('duet_enabled').notNull().default(true),
    isOriginal: boolean('is_original').notNull().default(true),
    isRepost: boolean('is_repost').notNull().default(false),
    repostedFromId: text('reposted_from_id'),
    tags: jsonb('tags').$type<string[]>().notNull().default([]),
    folder: text('folder').notNull().default('root'),
    likesCount: integer('likes_count').notNull().default(0),
    commentsCount: integer('comments_count').notNull().default(0),
    sharesCount: integer('shares_count').notNull().default(0),
    viewsCount: integer('views_count').notNull().default(0),
    savesCount: integer('saves_count').notNull().default(0),
    downloadsCount: integer('downloads_count').notNull().default(0),
    qualities: jsonb('qualities').$type<unknown[]>().notNull().default([]),
    qualityUrls: jsonb('quality_urls').$type<Record<string, string>>().notNull().default({}),
    qualityFiles: jsonb('quality_files').$type<Record<string, string>>().notNull().default({}),
    qualitySizes: jsonb('quality_sizes').$type<Record<string, number>>().notNull().default({}),
    availableQualities: jsonb('available_qualities').$type<string[]>().notNull().default([]),
    qualityStatus: text('quality_status'),
    hlsUrl: text('hls_url'),
    hlsMasterUrl: text('hls_master_url'),
    dataSaverUrl: text('data_saver_url'),
    hlsFiles: jsonb('hls_files').$type<Record<string, unknown>>().notNull().default({}),
    hlsStatus: text('hls_status'),
    adaptiveConfig: jsonb('adaptive_config').$type<Record<string, unknown> | null>(),
    storageProvider: text('storage_provider').notNull().default('local'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_media_user_id').on(table.userId),
    index('idx_media_visibility_created').on(table.visibility, table.createdAt),
    index('idx_media_stored_name').on(table.storedName),
  ]
);

// 5. API Keys & Revocation
export const apiKeys = pgTable(
  'api_keys',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    keyName: text('key_name').notNull(),
    key: text('key').notNull().unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  },
  (table) => [index('idx_api_keys_user_id').on(table.userId)]
);

export const revokedApiKeys = pgTable('revoked_api_keys', {
  key: text('key').primaryKey(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }).notNull().defaultNow(),
});

// 6. Social Graph & Interactions
export const likes = pgTable(
  'likes',
  {
    id: text('id').primaryKey(),
    mediaId: text('media_id')
      .notNull()
      .references(() => mediaFiles.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    userName: text('user_name'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('uq_likes_media_user').on(table.mediaId, table.userId)]
);

export const saves = pgTable(
  'saves',
  {
    id: text('id').primaryKey(),
    mediaId: text('media_id')
      .notNull()
      .references(() => mediaFiles.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('uq_saves_media_user').on(table.mediaId, table.userId)]
);

export const comments = pgTable(
  'comments',
  {
    id: text('id').primaryKey(),
    mediaId: text('media_id')
      .notNull()
      .references(() => mediaFiles.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    userName: text('user_name').notNull(),
    userAvatar: text('user_avatar'),
    text: text('text').notNull(),
    replyToCommentId: text('reply_to_comment_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_comments_media_id').on(table.mediaId)]
);

export const shares = pgTable(
  'shares',
  {
    id: text('id').primaryKey(),
    mediaId: text('media_id')
      .notNull()
      .references(() => mediaFiles.id, { onDelete: 'cascade' }),
    userId: text('user_id'),
    platform: text('platform'),
    shareUrl: text('share_url'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_shares_media_id').on(table.mediaId)]
);

export const follows = pgTable(
  'follows',
  {
    id: text('id').primaryKey(),
    followerId: text('follower_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    followerName: text('follower_name'),
    followingId: text('following_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    followingName: text('following_name'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('uq_follows_pair').on(table.followerId, table.followingId)]
);

export const chats = pgTable(
  'chats',
  {
    id: text('id').primaryKey(),
    senderId: text('sender_id').notNull(),
    senderName: text('sender_name').notNull(),
    receiverId: text('receiver_id').notNull(),
    receiverName: text('receiver_name'),
    message: text('message').notNull(),
    mediaUrl: text('media_url'),
    mediaType: text('media_type'),
    isRead: boolean('is_read').notNull().default(false),
    isDeleted: boolean('is_deleted').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_chats_participants').on(table.senderId, table.receiverId)]
);

export const notifications = pgTable(
  'notifications',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    actorId: text('actor_id').notNull(),
    actorName: text('actor_name').notNull(),
    actorAvatar: text('actor_avatar'),
    type: text('type').notNull(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    mediaId: text('media_id'),
    mediaThumbnail: text('media_thumbnail'),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_notifications_user_id').on(table.userId)]
);

export const searchHistory = pgTable(
  'search_history',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    query: text('query').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_search_history_user_id').on(table.userId)]
);

export const watchHistory = pgTable(
  'watch_history',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    mediaId: text('media_id').notNull(),
    creatorId: text('creator_id'),
    watchDurationSec: doublePrecision('watch_duration_sec').notNull().default(0),
    videoDurationSec: doublePrecision('video_duration_sec').notNull().default(0),
    completionRate: doublePrecision('completion_rate').notNull().default(0),
    completed: boolean('completed').notNull().default(false),
    replayed: boolean('replayed').notNull().default(false),
    skippedFast: boolean('skipped_fast').notNull().default(false),
    hashtags: jsonb('hashtags').$type<string[]>().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_watch_history_user_media').on(table.userId, table.mediaId)]
);

export const reports = pgTable('reports', {
  id: text('id').primaryKey(),
  reporterId: text('reporter_id').notNull(),
  targetMediaId: text('target_media_id'),
  targetUserId: text('target_user_id'),
  reason: text('reason').notNull(),
  details: text('details'),
  status: text('status').notNull().default('pending'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const supportTickets = pgTable('support_tickets', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  userName: text('user_name'),
  userEmail: text('user_email'),
  subject: text('subject').notNull(),
  message: text('message').notNull(),
  status: text('status').notNull().default('open'),
  adminReply: text('admin_reply'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// 7. Payouts, Immutable Ledger & Wallet Transactions
export const payoutTransactions = pgTable(
  'payout_transactions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    amount: doublePrecision('amount').notNull(),
    currency: text('currency').notNull().default('INR'),
    method: text('method').notNull(),
    accountInfo: text('account_info').notNull(),
    originalName: text('original_name'),
    accountHolderName: text('account_holder_name'),
    bankName: text('bank_name'),
    accountNumber: text('account_number'),
    ifsc: text('ifsc'),
    upiId: text('upi_id'),
    phonepeUpiId: text('phonepe_upi_id'),
    panNumber: text('pan_number'),
    panHolderName: text('pan_holder_name'),
    panVerified: boolean('pan_verified').notNull().default(false),
    panVerificationStatus: text('pan_verification_status'),
    country: text('country'),
    state: text('state'),
    post: text('post'),
    zipCode: text('zip_code'),
    district: text('district'),
    mobileNumber: text('mobile_number'),
    gmailAddress: text('gmail_address'),
    status: text('status').notNull().default('pending'),
    transactionRef: text('transaction_ref').notNull(),
    adminNotes: text('admin_notes'),
    userName: text('user_name'),
    userEmail: text('user_email'),
    avatarUrl: text('avatar_url'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
  },
  (table) => [
    index('idx_payouts_user_id').on(table.userId),
    index('idx_payouts_status').on(table.status),
  ]
);

export const transactionHistory = pgTable(
  'transaction_history',
  {
    id: text('id').primaryKey(),
    payoutId: text('payout_id').notNull(),
    accountKey: text('account_key'),
    userId: text('user_id').notNull(),
    userName: text('user_name').notNull(),
    userEmail: text('user_email'),
    avatarUrl: text('avatar_url'),
    originalName: text('original_name'),
    accountHolderName: text('account_holder_name').notNull(),
    amount: doublePrecision('amount').notNull(),
    currency: text('currency').notNull().default('INR'),
    method: text('method').notNull(),
    accountInfo: text('account_info').notNull(),
    bankName: text('bank_name'),
    accountNumber: text('account_number'),
    ifsc: text('ifsc'),
    upiId: text('upi_id'),
    phonepeUpiId: text('phonepe_upi_id'),
    panNumber: text('pan_number'),
    panHolderName: text('pan_holder_name'),
    panVerified: boolean('pan_verified').notNull().default(false),
    panVerificationStatus: text('pan_verification_status'),
    country: text('country'),
    state: text('state'),
    post: text('post'),
    zipCode: text('zip_code'),
    district: text('district'),
    mobileNumber: text('mobile_number'),
    gmailAddress: text('gmail_address'),
    transactionRef: text('transaction_ref').notNull(),
    requestedAt: timestamp('requested_at', { withTimezone: true }).notNull(),
    approvedAt: timestamp('approved_at', { withTimezone: true }).notNull().defaultNow(),
    day: text('day').notNull(),
    month: text('month').notNull(),
    monthNumber: text('month_number').notNull(),
    year: text('year').notNull(),
    fullDateLabel: text('full_date_label').notNull(),
    status: text('status').notNull().default('completed'),
    immutable: boolean('immutable').notNull().default(true),
  },
  (table) => [
    index('idx_tx_history_user_id').on(table.userId),
    index('idx_tx_history_payout_id').on(table.payoutId),
  ]
);

export const walletTransactions = pgTable(
  'wallet_transactions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description'),
    transactionType: text('transaction_type').notNull(),
    direction: text('direction').notNull(), // credit | debit
    amount: doublePrecision('amount').notNull(),
    currency: text('currency').notNull().default('INR'),
    referenceType: text('reference_type').notNull(),
    referenceId: text('reference_id').notNull(),
    challengeId: text('challenge_id'),
    challengeName: text('challenge_name'),
    status: text('status').notNull().default('completed'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_wallet_tx_user_id').on(table.userId),
    index('idx_wallet_tx_reference').on(table.referenceType, table.referenceId),
  ]
);

// 8. Creator Challenges & Progress
export const creatorChallenges = pgTable('creator_challenges', {
  id: text('id').primaryKey(),
  challengeName: text('challenge_name').notNull(),
  targetMode: text('target_mode').notNull().default('all'),
  targetUserId: text('target_user_id'),
  targetUserName: text('target_user_name'),
  originalVideosTarget: integer('original_videos_target').notNull(),
  viewsPerVideoTarget: integer('views_per_video_target').notNull(),
  totalViewsTarget: integer('total_views_target').notNull(),
  startDate: text('start_date').notNull(),
  startTime: text('start_time').notNull(),
  expiryDate: text('expiry_date').notNull(),
  expiryTime: text('expiry_time').notNull(),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  bonusAmount: doublePrecision('bonus_amount').notNull(),
  status: text('status').notNull().default('active'),
  createdBy: text('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const creatorChallengeProgress = pgTable(
  'creator_challenge_progress',
  {
    id: text('id').primaryKey(),
    challengeId: text('challenge_id')
      .notNull()
      .references(() => creatorChallenges.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    userName: text('user_name'),
    userEmail: text('user_email'),
    userAvatar: text('user_avatar'),
    originalVideosCount: integer('original_videos_count').notNull().default(0),
    qualifyingVideosCount: integer('qualifying_videos_count').notNull().default(0),
    totalValidViews: integer('total_valid_views').notNull().default(0),
    isEligible: boolean('is_eligible').notNull().default(false),
    bonusCredited: boolean('bonus_credited').notNull().default(false),
    creditedAmount: doublePrecision('credited_amount').notNull().default(0),
    creditedAt: timestamp('credited_at', { withTimezone: true }),
    walletTransactionId: text('wallet_transaction_id'),
    videoBreakdown: jsonb('video_breakdown').$type<unknown[]>().notNull().default([]),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('uq_challenge_progress_user').on(table.challengeId, table.userId)]
);

export const challengeViewEvents = pgTable(
  'challenge_view_events',
  {
    id: text('id').primaryKey(),
    mediaId: text('media_id').notNull(),
    creatorId: text('creator_id').notNull(),
    viewerId: text('viewer_id'),
    isOriginal: boolean('is_original').notNull().default(true),
    viewedAt: timestamp('viewed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_challenge_views_media').on(table.mediaId, table.creatorId)]
);

// 9. App Config (AdMob, Theme & Feature Switches)
export const appConfig = pgTable('app_config', {
  key: text('key').primaryKey(),
  value: jsonb('value').$type<Record<string, unknown>>().notNull().default({}),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// 10. Self-Hosted OTP & Password Reset Tokens (Hashed Only)
export const authOtps = pgTable(
  'auth_otps',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(), // lowercase email or normalized phone
    channel: text('channel').notNull().default('email'), // email | phone
    purpose: text('purpose').notNull(), // login | reset_password | verify_email | recovery
    codeHash: text('code_hash').notNull(),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(5),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_auth_otps_identifier_purpose').on(table.identifier, table.purpose),
    index('idx_auth_otps_expires_at').on(table.expiresAt),
  ]
);

// Relations
export const usersRelations = relations(users, ({ one, many }) => ({
  monetizationProfile: one(userMonetizationProfiles, {
    fields: [users.id],
    references: [userMonetizationProfiles.userId],
  }),
  payoutKyc: one(userPayoutKyc, {
    fields: [users.id],
    references: [userPayoutKyc.userId],
  }),
  mediaFiles: many(mediaFiles),
  apiKeys: many(apiKeys),
  payouts: many(payoutTransactions),
  walletTransactions: many(walletTransactions),
}));

export const mediaFilesRelations = relations(mediaFiles, ({ one, many }) => ({
  owner: one(users, {
    fields: [mediaFiles.userId],
    references: [users.id],
  }),
  likes: many(likes),
  saves: many(saves),
  comments: many(comments),
}));
