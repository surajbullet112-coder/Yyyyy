import { isPostgresConfigured, withPgTransaction } from './index.ts';

function toIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (val instanceof Date) return val.toISOString();
  const s = String(val);
  const parsed = Date.parse(s);
  return Number.isNaN(parsed) ? new Date().toISOString() : new Date(parsed).toISOString();
}

function toTimestampOrNull(val: unknown): Date | null {
  if (!val) return null;
  const d = new Date(String(val));
  return Number.isNaN(d.getTime()) ? null : d;
}

function num(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

export interface LegacySnapshot {
  users: any[];
  media_files: any[];
  api_keys: any[];
  likes: any[];
  saves: any[];
  comments: any[];
  shares: any[];
  follows: any[];
  chats: any[];
  notifications: any[];
  search_history: any[];
  watch_history: any[];
  reports: any[];
  support_tickets: any[];
  payouts: any[];
  transaction_history: any[];
  creator_challenges: any[];
  creator_challenge_progress: any[];
  challenge_view_events: any[];
  wallet_transactions: any[];
  revoked_api_keys?: string[];
  admob_config?: Record<string, any>;
  auth_otps?: any[];
}

/**
 * Loads the complete normalized PostgreSQL dataset and reconstructs the
 * compatible in-memory snapshot shape used by legacy routes.
 * Returns null if PostgreSQL is not configured or has no users yet (first boot).
 */
export async function loadSnapshotFromPostgres(): Promise<LegacySnapshot | null> {
  if (!isPostgresConfigured()) return null;

  return withPgTransaction(async (client) => {
    const usersRes = await client.query('SELECT * FROM public.users ORDER BY created_at ASC');
    if (usersRes.rows.length === 0) {
      return null;
    }

    const [
      monRes,
      kycRes,
      mediaRes,
      keysRes,
      revokedRes,
      likesRes,
      savesRes,
      commentsRes,
      sharesRes,
      followsRes,
      chatsRes,
      notifRes,
      searchRes,
      watchRes,
      reportsRes,
      ticketsRes,
      payoutsRes,
      txHistRes,
      walletTxRes,
      challengesRes,
      progressRes,
      challengeViewsRes,
      configRes,
      otpsRes,
    ] = await Promise.all([
      client.query('SELECT * FROM public.user_monetization_profiles'),
      client.query('SELECT * FROM public.user_payout_kyc'),
      client.query('SELECT * FROM public.media_files ORDER BY created_at DESC'),
      client.query('SELECT * FROM public.api_keys'),
      client.query('SELECT key FROM public.revoked_api_keys'),
      client.query('SELECT * FROM public.likes'),
      client.query('SELECT * FROM public.saves'),
      client.query('SELECT * FROM public.comments'),
      client.query('SELECT * FROM public.shares'),
      client.query('SELECT * FROM public.follows'),
      client.query('SELECT * FROM public.chats'),
      client.query('SELECT * FROM public.notifications'),
      client.query('SELECT * FROM public.search_history'),
      client.query('SELECT * FROM public.watch_history'),
      client.query('SELECT * FROM public.reports'),
      client.query('SELECT * FROM public.support_tickets'),
      client.query('SELECT * FROM public.payout_transactions ORDER BY created_at DESC'),
      client.query('SELECT * FROM public.transaction_history ORDER BY approved_at DESC'),
      client.query('SELECT * FROM public.wallet_transactions ORDER BY created_at DESC'),
      client.query('SELECT * FROM public.creator_challenges'),
      client.query('SELECT * FROM public.creator_challenge_progress'),
      client.query('SELECT * FROM public.challenge_view_events'),
      client.query('SELECT value FROM public.app_config WHERE key = $1', ['admob_config']),
      client.query(`SELECT * FROM public.auth_otps WHERE expires_at > now() - interval '1 day'`).catch(() => ({ rows: [] })),
    ]);

    const monByUser = new Map<string, any>();
    for (const r of monRes.rows) monByUser.set(r.user_id, r);

    const kycByUser = new Map<string, any>();
    for (const r of kycRes.rows) kycByUser.set(r.user_id, r);

    const users = usersRes.rows.map((u: any) => {
      const mon = monByUser.get(u.id);
      const kyc = kycByUser.get(u.id);
      const legacyMeta = u.legacy_metadata && typeof u.legacy_metadata === 'object' ? u.legacy_metadata : {};
      const bankDetails = kyc
        ? {
            ...(kyc.raw_details || {}),
            method: kyc.method || undefined,
            originalName: kyc.original_name || undefined,
            accountHolderName: kyc.account_holder_name || undefined,
            bankName: kyc.bank_name || undefined,
            accountNumber: kyc.account_number || undefined,
            ifsc: kyc.ifsc || undefined,
            upiId: kyc.upi_id || undefined,
            phonepeUpiId: kyc.phonepe_upi_id || undefined,
            panNumber: kyc.pan_number || undefined,
            panHolderName: kyc.pan_holder_name || undefined,
            panVerified: Boolean(kyc.pan_verified),
            panVerificationStatus: kyc.pan_verification_status || undefined,
            country: kyc.country || undefined,
            state: kyc.state || undefined,
            district: kyc.district || undefined,
            post: kyc.post || undefined,
            zipCode: kyc.zip_code || undefined,
            mobileNumber: kyc.mobile_number || undefined,
            gmailAddress: kyc.gmail_address || undefined,
          }
        : undefined;

      const monetizationSettings = mon
        ? {
            ...(mon.extra_settings || {}),
            monetizationStatus: mon.monetization_status,
            isEnabled: Boolean(mon.is_enabled),
            statusMessage: mon.status_message || undefined,
            appSyncStatus: mon.app_sync_status || undefined,
            totalEarnings: num(mon.total_earnings),
            walletBalance: num(mon.wallet_balance),
            hasWalletOverride: Boolean(mon.has_wallet_override),
            hasEarningsOverride: Boolean(mon.has_earnings_override),
            estimatedMonthlyRevenue: num(mon.estimated_monthly_revenue),
            rpm: num(mon.rpm, 10),
            cpm: num(mon.cpm, 10),
            rewardViewsTarget: num(mon.reward_views_target, 1000),
            rewardAmount: num(mon.reward_amount, 10),
            perViewEarning: num(mon.per_view_earning, 0.01),
            totalViews: num(mon.total_views),
            monetizedViews: num(mon.monetized_views),
            currency: mon.currency || 'INR',
            payoutSetupCompleted: Boolean(mon.payout_setup_completed),
            payoutSetupUpdatedAt: mon.payout_setup_updated_at ? toIso(mon.payout_setup_updated_at) : undefined,
            ...(bankDetails ? { bankDetails, payoutSetup: bankDetails } : {}),
          }
        : undefined;

      return {
        ...legacyMeta,
        id: u.id,
        firebaseUid: u.firebase_uid || undefined,
        authUserId: u.auth_user_id || undefined,
        username: u.username || undefined,
        name: u.name,
        email: u.email,
        phoneNumber: u.phone_number || undefined,
        authProvider: u.auth_provider || 'email',
        avatarUrl: u.avatar_url || '',
        bio: u.bio || '',
        socialLinks: u.social_links || {},
        followersCount: num(u.followers_count),
        followingCount: num(u.following_count),
        postsCount: num(u.posts_count),
        totalLikes: num(u.total_likes),
        totalComments: num(u.total_comments),
        totalShares: num(u.total_shares),
        totalSaves: num(u.total_saves),
        totalVideos: num(u.total_videos),
        isVerified: Boolean(u.is_verified),
        emailVerified: Boolean(u.email_verified),
        monetizationStatus: u.monetization_status || 'eligible',
        privacySettings: u.privacy_settings || {},
        notificationSettings: u.notification_settings || {},
        blockedUsers: Array.isArray(u.blocked_users) ? u.blocked_users : [],
        mutedUsers: Array.isArray(u.muted_users) ? u.muted_users : [],
        passwordHash: u.password_hash || '',
        role: u.role || 'user',
        apiKey: u.api_key,
        ...(monetizationSettings ? { monetizationSettings } : {}),
        createdAt: toIso(u.created_at),
        updatedAt: toIso(u.updated_at),
      };
    });

    const media_files = mediaRes.rows.map((m: any) => ({
      id: m.id,
      userId: m.user_id,
      userEmail: m.user_email || undefined,
      userName: m.user_name || undefined,
      userAvatar: m.user_avatar || undefined,
      originalName: m.original_name,
      storedName: m.stored_name,
      mediaType: m.media_type,
      mimeType: m.mime_type,
      fileSize: num(m.file_size),
      fileUrl: m.file_url,
      videoUrl: m.video_url || undefined,
      thumbnailUrl: m.thumbnail_url || undefined,
      posterUrl: m.poster_url || undefined,
      title: m.title || undefined,
      caption: m.caption || undefined,
      hashtags: m.hashtags || [],
      mentions: m.mentions || [],
      music: m.music || undefined,
      audioUrl: m.audio_url || undefined,
      soundtrackTitle: m.soundtrack_title || undefined,
      duration: m.duration ?? undefined,
      width: m.width ?? undefined,
      height: m.height ?? undefined,
      sourceShortSide: m.source_short_side ?? undefined,
      visibility: m.visibility || 'public',
      tokenVersion: num(m.token_version, 1),
      commentsEnabled: Boolean(m.comments_enabled),
      duetEnabled: Boolean(m.duet_enabled),
      isOriginal: Boolean(m.is_original),
      isRepost: Boolean(m.is_repost),
      repostedFromId: m.reposted_from_id || undefined,
      tags: m.tags || [],
      folder: m.folder || 'root',
      likesCount: num(m.likes_count),
      commentsCount: num(m.comments_count),
      sharesCount: num(m.shares_count),
      viewsCount: num(m.views_count),
      savesCount: num(m.saves_count),
      downloadsCount: num(m.downloads_count),
      qualities: m.qualities || [],
      qualityUrls: m.quality_urls || {},
      qualityFiles: m.quality_files || {},
      qualitySizes: m.quality_sizes || {},
      availableQualities: m.available_qualities || [],
      qualityStatus: m.quality_status || undefined,
      hlsUrl: m.hls_url || undefined,
      hlsMasterUrl: m.hls_master_url || undefined,
      dataSaverUrl: m.data_saver_url || undefined,
      hlsFiles: m.hls_files || {},
      hlsStatus: m.hls_status || undefined,
      adaptiveConfig: m.adaptive_config || undefined,
      createdAt: toIso(m.created_at),
      updatedAt: toIso(m.updated_at),
    }));

    return {
      users,
      media_files,
      api_keys: keysRes.rows.map((k: any) => ({
        id: k.id,
        userId: k.user_id,
        keyName: k.key_name,
        key: k.key,
        createdAt: toIso(k.created_at),
        lastUsedAt: k.last_used_at ? toIso(k.last_used_at) : undefined,
      })),
      revoked_api_keys: revokedRes.rows.map((r: any) => r.key),
      likes: likesRes.rows.map((r: any) => ({
        id: r.id,
        mediaId: r.media_id,
        userId: r.user_id,
        userName: r.user_name || undefined,
        createdAt: toIso(r.created_at),
      })),
      saves: savesRes.rows.map((r: any) => ({
        id: r.id,
        mediaId: r.media_id,
        userId: r.user_id,
        createdAt: toIso(r.created_at),
      })),
      comments: commentsRes.rows.map((r: any) => ({
        id: r.id,
        mediaId: r.media_id,
        userId: r.user_id,
        userName: r.user_name,
        userAvatar: r.user_avatar || undefined,
        text: r.text,
        replyToCommentId: r.reply_to_comment_id || undefined,
        createdAt: toIso(r.created_at),
      })),
      shares: sharesRes.rows.map((r: any) => ({
        id: r.id,
        mediaId: r.media_id,
        userId: r.user_id || undefined,
        platform: r.platform || undefined,
        shareUrl: r.share_url || undefined,
        createdAt: toIso(r.created_at),
      })),
      follows: followsRes.rows.map((r: any) => ({
        id: r.id,
        followerId: r.follower_id,
        followerName: r.follower_name || undefined,
        followingId: r.following_id,
        followingName: r.following_name || undefined,
        createdAt: toIso(r.created_at),
      })),
      chats: chatsRes.rows.map((r: any) => ({
        id: r.id,
        senderId: r.sender_id,
        senderName: r.sender_name,
        receiverId: r.receiver_id,
        receiverName: r.receiver_name || undefined,
        message: r.message,
        mediaUrl: r.media_url || undefined,
        mediaType: r.media_type || undefined,
        isRead: Boolean(r.is_read),
        isDeleted: Boolean(r.is_deleted),
        createdAt: toIso(r.created_at),
      })),
      notifications: notifRes.rows.map((r: any) => ({
        id: r.id,
        userId: r.user_id,
        actorId: r.actor_id,
        actorName: r.actor_name,
        actorAvatar: r.actor_avatar || undefined,
        type: r.type,
        title: r.title,
        message: r.message,
        mediaId: r.media_id || undefined,
        mediaThumbnail: r.media_thumbnail || undefined,
        isRead: Boolean(r.is_read),
        createdAt: toIso(r.created_at),
      })),
      search_history: searchRes.rows.map((r: any) => ({
        id: r.id,
        userId: r.user_id,
        query: r.query,
        createdAt: toIso(r.created_at),
      })),
      watch_history: watchRes.rows.map((r: any) => ({
        id: r.id,
        userId: r.user_id,
        mediaId: r.media_id,
        creatorId: r.creator_id || undefined,
        watchDurationSec: num(r.watch_duration_sec),
        videoDurationSec: num(r.video_duration_sec),
        completionRate: num(r.completion_rate),
        completed: Boolean(r.completed),
        replayed: Boolean(r.replayed),
        skippedFast: Boolean(r.skipped_fast),
        hashtags: r.hashtags || [],
        createdAt: toIso(r.created_at),
      })),
      reports: reportsRes.rows.map((r: any) => ({
        id: r.id,
        reporterId: r.reporter_id,
        targetMediaId: r.target_media_id || undefined,
        targetUserId: r.target_user_id || undefined,
        reason: r.reason,
        details: r.details || undefined,
        status: r.status,
        createdAt: toIso(r.created_at),
      })),
      support_tickets: ticketsRes.rows.map((r: any) => ({
        id: r.id,
        userId: r.user_id,
        userName: r.user_name || undefined,
        userEmail: r.user_email || undefined,
        subject: r.subject,
        message: r.message,
        status: r.status,
        adminReply: r.admin_reply || undefined,
        createdAt: toIso(r.created_at),
        updatedAt: toIso(r.updated_at),
      })),
      payouts: payoutsRes.rows.map((r: any) => ({
        id: r.id,
        userId: r.user_id,
        amount: num(r.amount),
        currency: r.currency || 'INR',
        method: r.method,
        accountInfo: r.account_info,
        originalName: r.original_name || undefined,
        accountHolderName: r.account_holder_name || undefined,
        bankName: r.bank_name || undefined,
        accountNumber: r.account_number || undefined,
        ifsc: r.ifsc || undefined,
        upiId: r.upi_id || undefined,
        phonepeUpiId: r.phonepe_upi_id || undefined,
        panNumber: r.pan_number || undefined,
        panHolderName: r.pan_holder_name || undefined,
        panVerified: Boolean(r.pan_verified),
        panVerificationStatus: r.pan_verification_status || undefined,
        country: r.country || undefined,
        state: r.state || undefined,
        post: r.post || undefined,
        zipCode: r.zip_code || undefined,
        district: r.district || undefined,
        mobileNumber: r.mobile_number || undefined,
        gmailAddress: r.gmail_address || undefined,
        status: r.status,
        transactionRef: r.transaction_ref,
        adminNotes: r.admin_notes || undefined,
        userName: r.user_name || undefined,
        userEmail: r.user_email || undefined,
        avatarUrl: r.avatar_url || undefined,
        createdAt: toIso(r.created_at),
        updatedAt: toIso(r.updated_at),
        processedAt: r.processed_at ? toIso(r.processed_at) : undefined,
      })),
      transaction_history: txHistRes.rows.map((r: any) => ({
        id: r.id,
        payoutId: r.payout_id,
        accountKey: r.account_key || undefined,
        userId: r.user_id,
        userName: r.user_name,
        userEmail: r.user_email || undefined,
        avatarUrl: r.avatar_url || undefined,
        originalName: r.original_name || undefined,
        accountHolderName: r.account_holder_name,
        amount: num(r.amount),
        currency: r.currency || 'INR',
        method: r.method,
        accountInfo: r.account_info,
        bankName: r.bank_name || undefined,
        accountNumber: r.account_number || undefined,
        ifsc: r.ifsc || undefined,
        upiId: r.upi_id || undefined,
        phonepeUpiId: r.phonepe_upi_id || undefined,
        panNumber: r.pan_number || undefined,
        panHolderName: r.pan_holder_name || undefined,
        panVerified: Boolean(r.pan_verified),
        panVerificationStatus: r.pan_verification_status || undefined,
        country: r.country || undefined,
        state: r.state || undefined,
        post: r.post || undefined,
        zipCode: r.zip_code || undefined,
        district: r.district || undefined,
        mobileNumber: r.mobile_number || undefined,
        gmailAddress: r.gmail_address || undefined,
        transactionRef: r.transaction_ref,
        requestedAt: toIso(r.requested_at),
        approvedAt: toIso(r.approved_at),
        day: r.day,
        month: r.month,
        monthNumber: r.month_number,
        year: r.year,
        fullDateLabel: r.full_date_label,
        status: 'completed',
        immutable: true,
      })),
      wallet_transactions: walletTxRes.rows.map((r: any) => ({
        id: r.id,
        userId: r.user_id,
        title: r.title,
        description: r.description || undefined,
        transactionType: r.transaction_type,
        direction: r.direction,
        amount: num(r.amount),
        currency: r.currency || 'INR',
        referenceType: r.reference_type,
        referenceId: r.reference_id,
        challengeId: r.challenge_id || undefined,
        challengeName: r.challenge_name || undefined,
        status: r.status,
        createdAt: toIso(r.created_at),
      })),
      creator_challenges: challengesRes.rows.map((r: any) => ({
        id: r.id,
        challengeName: r.challenge_name,
        targetMode: r.target_mode,
        targetUserId: r.target_user_id || undefined,
        targetUserName: r.target_user_name || undefined,
        originalVideosTarget: num(r.original_videos_target),
        viewsPerVideoTarget: num(r.views_per_video_target),
        totalViewsTarget: num(r.total_views_target),
        startDate: r.start_date,
        startTime: r.start_time,
        expiryDate: r.expiry_date,
        expiryTime: r.expiry_time,
        startsAt: toIso(r.starts_at),
        expiresAt: toIso(r.expires_at),
        bonusAmount: num(r.bonus_amount),
        status: r.status,
        createdBy: r.created_by,
        createdAt: toIso(r.created_at),
        updatedAt: toIso(r.updated_at),
      })),
      creator_challenge_progress: progressRes.rows.map((r: any) => ({
        id: r.id,
        challengeId: r.challenge_id,
        userId: r.user_id,
        userName: r.user_name || undefined,
        userEmail: r.user_email || undefined,
        userAvatar: r.user_avatar || undefined,
        originalVideosCount: num(r.original_videos_count),
        qualifyingVideosCount: num(r.qualifying_videos_count),
        totalValidViews: num(r.total_valid_views),
        isEligible: Boolean(r.is_eligible),
        bonusCredited: Boolean(r.bonus_credited),
        creditedAmount: num(r.credited_amount),
        creditedAt: r.credited_at ? toIso(r.credited_at) : undefined,
        walletTransactionId: r.wallet_transaction_id || undefined,
        videoBreakdown: r.video_breakdown || [],
        updatedAt: toIso(r.updated_at),
      })),
      challenge_view_events: challengeViewsRes.rows.map((r: any) => ({
        id: r.id,
        mediaId: r.media_id,
        creatorId: r.creator_id,
        viewerId: r.viewer_id || undefined,
        isOriginal: Boolean(r.is_original),
        viewedAt: toIso(r.viewed_at),
      })),
      admob_config: configRes.rows[0]?.value || undefined,
      auth_otps: otpsRes.rows.map((r: any) => ({
        id: r.id,
        identifier: r.identifier,
        channel: r.channel || 'email',
        purpose: r.purpose,
        codeHash: r.code_hash,
        attempts: num(r.attempts),
        maxAttempts: num(r.max_attempts, 5),
        expiresAt: toIso(r.expires_at),
        usedAt: r.used_at ? toIso(r.used_at) : undefined,
        createdAt: toIso(r.created_at),
      })),
    };
  });
}

/**
 * Atomically persists the complete MastiBase snapshot into normalized PostgreSQL tables.
 * Preserves all user records, wallet balances, monetization settings, KYC, payouts,
 * immutable transaction history, challenges, social graphs, and media metadata.
 */
export async function syncSnapshotToPostgres(snapshot: LegacySnapshot): Promise<void> {
  if (!isPostgresConfigured()) return;

  await withPgTransaction(async (client) => {
    const users = Array.isArray(snapshot.users) ? snapshot.users : [];
    const userIds = users.map((u) => u.id).filter(Boolean);

    for (const u of users) {
      const legacyMeta: Record<string, unknown> = {};
      if (Array.isArray(u.previousIds)) legacyMeta['previousIds'] = u.previousIds;
      if (u.externalFollowersOffset !== undefined) {
        legacyMeta['externalFollowersOffset'] = u.externalFollowersOffset;
      }
      if (u.externalFollowingOffset !== undefined) {
        legacyMeta['externalFollowingOffset'] = u.externalFollowingOffset;
      }

      await client.query(
        `INSERT INTO public.users (
          id, firebase_uid, auth_user_id, username, name, email, phone_number,
          auth_provider, avatar_url, bio, social_links, followers_count, following_count,
          posts_count, total_likes, total_comments, total_shares, total_saves, total_videos,
          is_verified, email_verified, monetization_status, privacy_settings,
          notification_settings, blocked_users, muted_users, password_hash, role,
          api_key, legacy_metadata, created_at, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7,
          $8, $9, $10, $11::jsonb, $12, $13,
          $14, $15, $16, $17, $18, $19,
          $20, $21, $22, $23::jsonb,
          $24::jsonb, $25::jsonb, $26::jsonb, $27, $28,
          $29, $30::jsonb, $31, $32
        )
        ON CONFLICT (id) DO UPDATE SET
          firebase_uid = EXCLUDED.firebase_uid,
          auth_user_id = EXCLUDED.auth_user_id,
          username = EXCLUDED.username,
          name = EXCLUDED.name,
          email = EXCLUDED.email,
          phone_number = EXCLUDED.phone_number,
          auth_provider = EXCLUDED.auth_provider,
          avatar_url = EXCLUDED.avatar_url,
          bio = EXCLUDED.bio,
          social_links = EXCLUDED.social_links,
          followers_count = EXCLUDED.followers_count,
          following_count = EXCLUDED.following_count,
          posts_count = EXCLUDED.posts_count,
          total_likes = EXCLUDED.total_likes,
          total_comments = EXCLUDED.total_comments,
          total_shares = EXCLUDED.total_shares,
          total_saves = EXCLUDED.total_saves,
          total_videos = EXCLUDED.total_videos,
          is_verified = EXCLUDED.is_verified,
          email_verified = EXCLUDED.email_verified,
          monetization_status = EXCLUDED.monetization_status,
          privacy_settings = EXCLUDED.privacy_settings,
          notification_settings = EXCLUDED.notification_settings,
          blocked_users = EXCLUDED.blocked_users,
          muted_users = EXCLUDED.muted_users,
          password_hash = CASE WHEN EXCLUDED.password_hash <> '' THEN EXCLUDED.password_hash ELSE public.users.password_hash END,
          role = EXCLUDED.role,
          api_key = EXCLUDED.api_key,
          legacy_metadata = EXCLUDED.legacy_metadata,
          updated_at = EXCLUDED.updated_at`,
        [
          u.id,
          u.firebaseUid || null,
          u.authUserId || null,
          u.username || null,
          u.name || 'Creator',
          String(u.email || `${u.id}@mastibase.local`).toLowerCase(),
          u.phoneNumber || null,
          u.authProvider || 'email',
          u.avatarUrl || '',
          u.bio || '',
          JSON.stringify(u.socialLinks || {}),
          num(u.followersCount),
          num(u.followingCount),
          num(u.postsCount),
          num(u.totalLikes),
          num(u.totalComments),
          num(u.totalShares),
          num(u.totalSaves),
          num(u.totalVideos),
          Boolean(u.isVerified),
          Boolean(u.emailVerified),
          u.monetizationStatus || 'eligible',
          JSON.stringify(u.privacySettings || {}),
          JSON.stringify(u.notificationSettings || {}),
          JSON.stringify(u.blockedUsers || []),
          JSON.stringify(u.mutedUsers || []),
          u.passwordHash || '',
          u.role || 'user',
          u.apiKey,
          JSON.stringify(legacyMeta),
          toTimestampOrNull(u.createdAt) || new Date(),
          toTimestampOrNull(u.updatedAt) || new Date(),
        ]
      );

      const mon = u.monetizationSettings;
      if (mon && typeof mon === 'object') {
        await client.query(
          `INSERT INTO public.user_monetization_profiles (
            user_id, monetization_status, is_enabled, status_message, app_sync_status,
            total_earnings, wallet_balance, has_wallet_override, has_earnings_override,
            estimated_monthly_revenue, rpm, cpm, reward_views_target, reward_amount,
            per_view_earning, total_views, monetized_views, currency,
            payout_setup_completed, payout_setup_updated_at, extra_settings, updated_at
          ) VALUES (
            $1, $2, $3, $4, $5,
            $6, $7, $8, $9,
            $10, $11, $12, $13, $14,
            $15, $16, $17, $18,
            $19, $20, $21::jsonb, now()
          )
          ON CONFLICT (user_id) DO UPDATE SET
            monetization_status = EXCLUDED.monetization_status,
            is_enabled = EXCLUDED.is_enabled,
            status_message = EXCLUDED.status_message,
            app_sync_status = EXCLUDED.app_sync_status,
            total_earnings = EXCLUDED.total_earnings,
            wallet_balance = EXCLUDED.wallet_balance,
            has_wallet_override = EXCLUDED.has_wallet_override,
            has_earnings_override = EXCLUDED.has_earnings_override,
            estimated_monthly_revenue = EXCLUDED.estimated_monthly_revenue,
            rpm = EXCLUDED.rpm,
            cpm = EXCLUDED.cpm,
            reward_views_target = EXCLUDED.reward_views_target,
            reward_amount = EXCLUDED.reward_amount,
            per_view_earning = EXCLUDED.per_view_earning,
            total_views = EXCLUDED.total_views,
            monetized_views = EXCLUDED.monetized_views,
            currency = EXCLUDED.currency,
            payout_setup_completed = EXCLUDED.payout_setup_completed,
            payout_setup_updated_at = EXCLUDED.payout_setup_updated_at,
            extra_settings = EXCLUDED.extra_settings,
            updated_at = now()`,
          [
            u.id,
            mon.monetizationStatus || u.monetizationStatus || 'eligible',
            Boolean(mon.isEnabled),
            mon.statusMessage || null,
            mon.appSyncStatus || null,
            num(mon.totalEarnings),
            num(mon.walletBalance),
            Boolean(mon.hasWalletOverride),
            Boolean(mon.hasEarningsOverride),
            num(mon.estimatedMonthlyRevenue),
            num(mon.rpm, 10),
            num(mon.cpm, 10),
            num(mon.rewardViewsTarget, 1000),
            num(mon.rewardAmount, 10),
            num(mon.perViewEarning, 0.01),
            num(mon.totalViews),
            num(mon.monetizedViews),
            mon.currency || 'INR',
            Boolean(mon.payoutSetupCompleted),
            toTimestampOrNull(mon.payoutSetupUpdatedAt),
            JSON.stringify({}),
          ]
        );

        const bank = mon.bankDetails || mon.payoutSetup;
        if (bank && typeof bank === 'object') {
          await client.query(
            `INSERT INTO public.user_payout_kyc (
              user_id, method, original_name, account_holder_name, bank_name, account_number,
              ifsc, upi_id, phonepe_upi_id, pan_number, pan_holder_name, pan_verified,
              pan_verification_status, country, state, district, post, zip_code,
              mobile_number, gmail_address, raw_details, updated_at
            ) VALUES (
              $1, $2, $3, $4, $5, $6,
              $7, $8, $9, $10, $11, $12,
              $13, $14, $15, $16, $17, $18,
              $19, $20, $21::jsonb, now()
            )
            ON CONFLICT (user_id) DO UPDATE SET
              method = EXCLUDED.method,
              original_name = EXCLUDED.original_name,
              account_holder_name = EXCLUDED.account_holder_name,
              bank_name = EXCLUDED.bank_name,
              account_number = EXCLUDED.account_number,
              ifsc = EXCLUDED.ifsc,
              upi_id = EXCLUDED.upi_id,
              phonepe_upi_id = EXCLUDED.phonepe_upi_id,
              pan_number = EXCLUDED.pan_number,
              pan_holder_name = EXCLUDED.pan_holder_name,
              pan_verified = EXCLUDED.pan_verified,
              pan_verification_status = EXCLUDED.pan_verification_status,
              country = EXCLUDED.country,
              state = EXCLUDED.state,
              district = EXCLUDED.district,
              post = EXCLUDED.post,
              zip_code = EXCLUDED.zip_code,
              mobile_number = EXCLUDED.mobile_number,
              gmail_address = EXCLUDED.gmail_address,
              raw_details = EXCLUDED.raw_details,
              updated_at = now()`,
            [
              u.id,
              bank.method || null,
              bank.originalName || null,
              bank.accountHolderName || null,
              bank.bankName || null,
              bank.accountNumber || null,
              bank.ifsc || null,
              bank.upiId || null,
              bank.phonepeUpiId || null,
              bank.panNumber || null,
              bank.panHolderName || null,
              Boolean(bank.panVerified),
              bank.panVerificationStatus || 'unverified',
              bank.country || null,
              bank.state || null,
              bank.district || null,
              bank.post || null,
              bank.zipCode || null,
              bank.mobileNumber || null,
              bank.gmailAddress || null,
              JSON.stringify(bank),
            ]
          );
        }
      }
    }

    if (userIds.length > 0) {
      await client.query('DELETE FROM public.users WHERE NOT (id = ANY($1::text[]))', [userIds]);
    }

    // Media Files
    const mediaList = Array.isArray(snapshot.media_files) ? snapshot.media_files : [];
    const mediaIds = mediaList.map((m) => m.id).filter(Boolean);
    for (const m of mediaList) {
      await client.query(
        `INSERT INTO public.media_files (
          id, user_id, user_email, user_name, user_avatar, original_name, stored_name,
          media_type, mime_type, file_size, file_url, video_url, thumbnail_url, poster_url,
          title, caption, hashtags, mentions, music, audio_url, soundtrack_title,
          duration, width, height, source_short_side, visibility, token_version,
          comments_enabled, duet_enabled, is_original, is_repost, reposted_from_id,
          tags, folder, likes_count, comments_count, shares_count, views_count,
          saves_count, downloads_count, qualities, quality_urls, quality_files,
          quality_sizes, available_qualities, quality_status, hls_url, hls_master_url,
          data_saver_url, hls_files, hls_status, adaptive_config, storage_provider,
          created_at, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7,
          $8, $9, $10, $11, $12, $13, $14,
          $15, $16, $17::jsonb, $18::jsonb, $19::jsonb, $20, $21,
          $22, $23, $24, $25, $26, $27,
          $28, $29, $30, $31, $32,
          $33::jsonb, $34, $35, $36, $37, $38,
          $39, $40, $41::jsonb, $42::jsonb, $43::jsonb,
          $44::jsonb, $45::jsonb, $46, $47, $48,
          $49, $50::jsonb, $51, $52::jsonb, $53,
          $54, $55
        )
        ON CONFLICT (id) DO UPDATE SET
          user_id = EXCLUDED.user_id,
          user_email = EXCLUDED.user_email,
          user_name = EXCLUDED.user_name,
          user_avatar = EXCLUDED.user_avatar,
          original_name = EXCLUDED.original_name,
          stored_name = EXCLUDED.stored_name,
          media_type = EXCLUDED.media_type,
          mime_type = EXCLUDED.mime_type,
          file_size = EXCLUDED.file_size,
          file_url = EXCLUDED.file_url,
          video_url = EXCLUDED.video_url,
          thumbnail_url = EXCLUDED.thumbnail_url,
          poster_url = EXCLUDED.poster_url,
          title = EXCLUDED.title,
          caption = EXCLUDED.caption,
          hashtags = EXCLUDED.hashtags,
          mentions = EXCLUDED.mentions,
          music = EXCLUDED.music,
          audio_url = EXCLUDED.audio_url,
          soundtrack_title = EXCLUDED.soundtrack_title,
          duration = EXCLUDED.duration,
          width = EXCLUDED.width,
          height = EXCLUDED.height,
          source_short_side = EXCLUDED.source_short_side,
          visibility = EXCLUDED.visibility,
          token_version = EXCLUDED.token_version,
          comments_enabled = EXCLUDED.comments_enabled,
          duet_enabled = EXCLUDED.duet_enabled,
          is_original = EXCLUDED.is_original,
          is_repost = EXCLUDED.is_repost,
          reposted_from_id = EXCLUDED.reposted_from_id,
          tags = EXCLUDED.tags,
          folder = EXCLUDED.folder,
          likes_count = EXCLUDED.likes_count,
          comments_count = EXCLUDED.comments_count,
          shares_count = EXCLUDED.shares_count,
          views_count = EXCLUDED.views_count,
          saves_count = EXCLUDED.saves_count,
          downloads_count = EXCLUDED.downloads_count,
          qualities = EXCLUDED.qualities,
          quality_urls = EXCLUDED.quality_urls,
          quality_files = EXCLUDED.quality_files,
          quality_sizes = EXCLUDED.quality_sizes,
          available_qualities = EXCLUDED.available_qualities,
          quality_status = EXCLUDED.quality_status,
          hls_url = EXCLUDED.hls_url,
          hls_master_url = EXCLUDED.hls_master_url,
          data_saver_url = EXCLUDED.data_saver_url,
          hls_files = EXCLUDED.hls_files,
          hls_status = EXCLUDED.hls_status,
          adaptive_config = EXCLUDED.adaptive_config,
          storage_provider = EXCLUDED.storage_provider,
          updated_at = EXCLUDED.updated_at`,
        [
          m.id,
          m.userId,
          m.userEmail || null,
          m.userName || null,
          m.userAvatar || null,
          m.originalName || m.id,
          m.storedName || m.id,
          m.mediaType || 'video',
          m.mimeType || 'video/mp4',
          num(m.fileSize),
          m.fileUrl || '',
          m.videoUrl || null,
          m.thumbnailUrl || null,
          m.posterUrl || null,
          m.title || null,
          m.caption || null,
          JSON.stringify(m.hashtags || []),
          JSON.stringify(m.mentions || []),
          m.music ? JSON.stringify(m.music) : null,
          m.audioUrl || null,
          m.soundtrackTitle || null,
          m.duration ?? null,
          m.width ?? null,
          m.height ?? null,
          m.sourceShortSide ?? null,
          m.visibility || 'public',
          num(m.tokenVersion, 1),
          m.commentsEnabled !== false,
          m.duetEnabled !== false,
          m.isOriginal !== false,
          Boolean(m.isRepost),
          m.repostedFromId || null,
          JSON.stringify(m.tags || []),
          m.folder || 'root',
          num(m.likesCount),
          num(m.commentsCount),
          num(m.sharesCount),
          num(m.viewsCount),
          num(m.savesCount),
          num(m.downloadsCount),
          JSON.stringify(m.qualities || []),
          JSON.stringify(m.qualityUrls || {}),
          JSON.stringify(m.qualityFiles || {}),
          JSON.stringify(m.qualitySizes || {}),
          JSON.stringify(m.availableQualities || []),
          m.qualityStatus || null,
          m.hlsUrl || null,
          m.hlsMasterUrl || null,
          m.dataSaverUrl || null,
          JSON.stringify(m.hlsFiles || {}),
          m.hlsStatus || null,
          m.adaptiveConfig ? JSON.stringify(m.adaptiveConfig) : null,
          'local',
          toTimestampOrNull(m.createdAt) || new Date(),
          toTimestampOrNull(m.updatedAt) || new Date(),
        ]
      );
    }
    if (mediaIds.length > 0) {
      await client.query('DELETE FROM public.media_files WHERE NOT (id = ANY($1::text[]))', [mediaIds]);
    } else {
      await client.query('DELETE FROM public.media_files');
    }

    // API Keys & Revoked Keys
    await client.query('DELETE FROM public.api_keys');
    for (const k of snapshot.api_keys || []) {
      await client.query(
        `INSERT INTO public.api_keys (id, user_id, key_name, key, created_at, last_used_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO NOTHING`,
        [k.id, k.userId, k.keyName, k.key, toTimestampOrNull(k.createdAt) || new Date(), toTimestampOrNull(k.lastUsedAt)]
      );
    }

    await client.query('DELETE FROM public.revoked_api_keys');
    for (const key of snapshot.revoked_api_keys || []) {
      await client.query(
        'INSERT INTO public.revoked_api_keys (key) VALUES ($1) ON CONFLICT (key) DO NOTHING',
        [key]
      );
    }

    // Payouts, Immutable Transaction History, Wallet Transactions
    const payouts = snapshot.payouts || [];
    const payoutIds = payouts.map((p) => p.id).filter(Boolean);
    for (const p of payouts) {
      await client.query(
        `INSERT INTO public.payout_transactions (
          id, user_id, amount, currency, method, account_info, original_name,
          account_holder_name, bank_name, account_number, ifsc, upi_id, phonepe_upi_id,
          pan_number, pan_holder_name, pan_verified, pan_verification_status,
          country, state, post, zip_code, district, mobile_number, gmail_address,
          status, transaction_ref, admin_notes, user_name, user_email, avatar_url,
          created_at, updated_at, processed_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7,
          $8, $9, $10, $11, $12, $13,
          $14, $15, $16, $17,
          $18, $19, $20, $21, $22, $23, $24,
          $25, $26, $27, $28, $29, $30,
          $31, $32, $33
        )
        ON CONFLICT (id) DO UPDATE SET
          status = EXCLUDED.status,
          admin_notes = EXCLUDED.admin_notes,
          updated_at = EXCLUDED.updated_at,
          processed_at = EXCLUDED.processed_at`,
        [
          p.id,
          p.userId,
          num(p.amount),
          p.currency || 'INR',
          p.method || 'upi',
          p.accountInfo || '',
          p.originalName || null,
          p.accountHolderName || null,
          p.bankName || null,
          p.accountNumber || null,
          p.ifsc || null,
          p.upiId || null,
          p.phonepeUpiId || null,
          p.panNumber || null,
          p.panHolderName || null,
          Boolean(p.panVerified),
          p.panVerificationStatus || null,
          p.country || null,
          p.state || null,
          p.post || null,
          p.zipCode || null,
          p.district || null,
          p.mobileNumber || null,
          p.gmailAddress || null,
          p.status || 'pending',
          p.transactionRef || p.id,
          p.adminNotes || null,
          p.userName || null,
          p.userEmail || null,
          p.avatarUrl || null,
          toTimestampOrNull(p.createdAt) || new Date(),
          toTimestampOrNull(p.updatedAt) || new Date(),
          toTimestampOrNull(p.processedAt),
        ]
      );
    }
    if (payoutIds.length > 0) {
      await client.query('DELETE FROM public.payout_transactions WHERE NOT (id = ANY($1::text[]))', [payoutIds]);
    } else {
      await client.query('DELETE FROM public.payout_transactions');
    }

    for (const tx of snapshot.transaction_history || []) {
      await client.query(
        `INSERT INTO public.transaction_history (
          id, payout_id, account_key, user_id, user_name, user_email, avatar_url,
          original_name, account_holder_name, amount, currency, method, account_info,
          bank_name, account_number, ifsc, upi_id, phonepe_upi_id, pan_number,
          pan_holder_name, pan_verified, pan_verification_status, country, state,
          post, zip_code, district, mobile_number, gmail_address, transaction_ref,
          requested_at, approved_at, day, month, month_number, year, full_date_label,
          status, immutable
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7,
          $8, $9, $10, $11, $12, $13,
          $14, $15, $16, $17, $18, $19,
          $20, $21, $22, $23, $24,
          $25, $26, $27, $28, $29, $30,
          $31, $32, $33, $34, $35, $36, $37,
          $38, $39
        )
        ON CONFLICT (id) DO NOTHING`,
        [
          tx.id,
          tx.payoutId,
          tx.accountKey || null,
          tx.userId,
          tx.userName || 'Creator',
          tx.userEmail || null,
          tx.avatarUrl || null,
          tx.originalName || null,
          tx.accountHolderName || tx.userName || 'Creator',
          num(tx.amount),
          tx.currency || 'INR',
          tx.method || 'upi',
          tx.accountInfo || '',
          tx.bankName || null,
          tx.accountNumber || null,
          tx.ifsc || null,
          tx.upiId || null,
          tx.phonepeUpiId || null,
          tx.panNumber || null,
          tx.panHolderName || null,
          Boolean(tx.panVerified),
          tx.panVerificationStatus || null,
          tx.country || null,
          tx.state || null,
          tx.post || null,
          tx.zipCode || null,
          tx.district || null,
          tx.mobileNumber || null,
          tx.gmailAddress || null,
          tx.transactionRef || tx.id,
          toTimestampOrNull(tx.requestedAt) || new Date(),
          toTimestampOrNull(tx.approvedAt) || new Date(),
          tx.day || '',
          tx.month || '',
          tx.monthNumber || '',
          tx.year || '',
          tx.fullDateLabel || '',
          'completed',
          true,
        ]
      );
    }

    for (const wt of snapshot.wallet_transactions || []) {
      await client.query(
        `INSERT INTO public.wallet_transactions (
          id, user_id, title, description, transaction_type, direction, amount,
          currency, reference_type, reference_id, challenge_id, challenge_name, status, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
        ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status`,
        [
          wt.id,
          wt.userId,
          wt.title,
          wt.description || null,
          wt.transactionType,
          wt.direction,
          num(wt.amount),
          wt.currency || 'INR',
          wt.referenceType || 'manual',
          wt.referenceId || wt.id,
          wt.challengeId || null,
          wt.challengeName || null,
          wt.status || 'completed',
          toTimestampOrNull(wt.createdAt) || new Date(),
        ]
      );
    }

    // Challenges & Progress
    for (const ch of snapshot.creator_challenges || []) {
      await client.query(
        `INSERT INTO public.creator_challenges (
          id, challenge_name, target_mode, target_user_id, target_user_name,
          original_videos_target, views_per_video_target, total_views_target,
          start_date, start_time, expiry_date, expiry_time, starts_at, expires_at,
          bonus_amount, status, created_by, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
        ON CONFLICT (id) DO UPDATE SET
          challenge_name = EXCLUDED.challenge_name,
          status = EXCLUDED.status,
          bonus_amount = EXCLUDED.bonus_amount,
          updated_at = EXCLUDED.updated_at`,
        [
          ch.id,
          ch.challengeName,
          ch.targetMode || 'all',
          ch.targetUserId || null,
          ch.targetUserName || null,
          num(ch.originalVideosTarget),
          num(ch.viewsPerVideoTarget),
          num(ch.totalViewsTarget),
          ch.startDate,
          ch.startTime,
          ch.expiryDate,
          ch.expiryTime,
          toTimestampOrNull(ch.startsAt) || new Date(),
          toTimestampOrNull(ch.expiresAt) || new Date(),
          num(ch.bonusAmount),
          ch.status || 'active',
          ch.createdBy || 'admin',
          toTimestampOrNull(ch.createdAt) || new Date(),
          toTimestampOrNull(ch.updatedAt) || new Date(),
        ]
      );
    }

    for (const pr of snapshot.creator_challenge_progress || []) {
      await client.query(
        `INSERT INTO public.creator_challenge_progress (
          id, challenge_id, user_id, user_name, user_email, user_avatar,
          original_videos_count, qualifying_videos_count, total_valid_views,
          is_eligible, bonus_credited, credited_amount, credited_at,
          wallet_transaction_id, video_breakdown, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15::jsonb, $16)
        ON CONFLICT (id) DO UPDATE SET
          original_videos_count = EXCLUDED.original_videos_count,
          qualifying_videos_count = EXCLUDED.qualifying_videos_count,
          total_valid_views = EXCLUDED.total_valid_views,
          is_eligible = EXCLUDED.is_eligible,
          bonus_credited = EXCLUDED.bonus_credited,
          credited_amount = EXCLUDED.credited_amount,
          credited_at = EXCLUDED.credited_at,
          wallet_transaction_id = EXCLUDED.wallet_transaction_id,
          video_breakdown = EXCLUDED.video_breakdown,
          updated_at = EXCLUDED.updated_at`,
        [
          pr.id,
          pr.challengeId,
          pr.userId,
          pr.userName || null,
          pr.userEmail || null,
          pr.userAvatar || null,
          num(pr.originalVideosCount),
          num(pr.qualifyingVideosCount),
          num(pr.totalValidViews),
          Boolean(pr.isEligible),
          Boolean(pr.bonusCredited),
          num(pr.creditedAmount),
          toTimestampOrNull(pr.creditedAt),
          pr.walletTransactionId || null,
          JSON.stringify(pr.videoBreakdown || []),
          toTimestampOrNull(pr.updatedAt) || new Date(),
        ]
      );
    }

    // Social tables
    await client.query('DELETE FROM public.likes');
    for (const l of snapshot.likes || []) {
      await client.query(
        `INSERT INTO public.likes (id, media_id, user_id, user_name, created_at)
         VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING`,
        [l.id, l.mediaId, l.userId, l.userName || null, toTimestampOrNull(l.createdAt) || new Date()]
      );
    }

    await client.query('DELETE FROM public.saves');
    for (const s of snapshot.saves || []) {
      await client.query(
        `INSERT INTO public.saves (id, media_id, user_id, created_at)
         VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
        [s.id, s.mediaId, s.userId, toTimestampOrNull(s.createdAt) || new Date()]
      );
    }

    await client.query('DELETE FROM public.comments');
    for (const c of snapshot.comments || []) {
      await client.query(
        `INSERT INTO public.comments (id, media_id, user_id, user_name, user_avatar, text, reply_to_comment_id, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT DO NOTHING`,
        [
          c.id,
          c.mediaId,
          c.userId,
          c.userName || 'Creator',
          c.userAvatar || null,
          c.text || '',
          c.replyToCommentId || null,
          toTimestampOrNull(c.createdAt) || new Date(),
        ]
      );
    }

    await client.query('DELETE FROM public.shares');
    for (const sh of snapshot.shares || []) {
      await client.query(
        `INSERT INTO public.shares (id, media_id, user_id, platform, share_url, created_at)
         VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
        [sh.id, sh.mediaId, sh.userId || null, sh.platform || null, sh.shareUrl || null, toTimestampOrNull(sh.createdAt) || new Date()]
      );
    }

    await client.query('DELETE FROM public.follows');
    for (const f of snapshot.follows || []) {
      await client.query(
        `INSERT INTO public.follows (id, follower_id, follower_name, following_id, following_name, created_at)
         VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
        [f.id, f.followerId, f.followerName || null, f.followingId, f.followingName || null, toTimestampOrNull(f.createdAt) || new Date()]
      );
    }

    if (snapshot.admob_config) {
      await client.query(
        `INSERT INTO public.app_config (key, value, updated_at)
         VALUES ($1, $2::jsonb, now())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
        ['admob_config', JSON.stringify(snapshot.admob_config)]
      );
    }

    // Self-Hosted OTP & Password Reset tokens
    const otpList = Array.isArray(snapshot.auth_otps) ? snapshot.auth_otps : [];
    const otpTableCheck = await client.query(`SELECT to_regclass('public.auth_otps') AS t`);
    if (otpTableCheck.rows[0]?.t) {
      await client.query('DELETE FROM public.auth_otps');
      for (const otp of otpList) {
        await client.query(
          `INSERT INTO public.auth_otps (id, identifier, channel, purpose, code_hash, attempts, max_attempts, expires_at, used_at, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT (id) DO NOTHING`,
          [
            otp.id,
            otp.identifier,
            otp.channel || 'email',
            otp.purpose,
            otp.codeHash,
            num(otp.attempts),
            num(otp.maxAttempts, 5),
            toTimestampOrNull(otp.expiresAt) || new Date(),
            toTimestampOrNull(otp.usedAt),
            toTimestampOrNull(otp.createdAt) || new Date(),
          ]
        );
      }
    }
  });
}
