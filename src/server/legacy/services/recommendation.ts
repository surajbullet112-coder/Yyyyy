// @ts-nocheck
import {
  MediaFile,
  Like,
  Comment,
  Save,
  Share,
  Follow,
  SearchHistoryItem,
  WatchEvent,
  User,
} from '@/legacy-app/types';

export type FeedMode = 'for_you' | 'following' | 'latest';

export interface WatchTelemetryInput {
  watchTimeSec?: number;
  durationSec?: number;
  completionRate?: number;
  replayed?: boolean;
  loopCount?: number;
  skipped?: boolean;
}

export interface RankedFeedEntry {
  media: MediaFile;
  score: number;
  reason: string;
  matchedTags: string[];
  isColdStartBoost: boolean;
  isDiscoverySlot: boolean;
  creatorFollowersCount: number;
}

export interface UserInterestSummary {
  topInterests: Array<{ tag: string; score: number }>;
  totalSignals: number;
  watchedCount: number;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'your', 'you', 'are', 'was',
  'were', 'have', 'has', 'had', 'not', 'but', 'all', 'can', 'her', 'his', 'she',
  'him', 'its', 'our', 'out', 'new', 'now', 'one', 'two', 'how', 'who', 'what',
  'when', 'why', 'where', 'mp4', 'mov', 'webm', 'mkv', 'avi', 'video', 'videos',
  'reel', 'reels', 'short', 'shorts', 'mastivideo', 'mastibase', 'mastibash',
  'original', 'sound', 'audio', 'uploads', 'media', 'file', 'untitled', 'hd',
  '1080p', '720p', '460p', '360p', '260p', 'hai', 'hain', 'ka', 'ki', 'ke', 'ko',
  'se', 'me', 'mein', 'par', 'pe', 'aur', 'ya', 'ye', 'yeh', 'wo', 'woh', 'bhi',
  'ko', 'ne', 'kya', 'kaise', 'karo', 'dekho', 'wala', 'wali', 'wale',
]);

function normalizeTextToTokens(raw?: string): string[] {
  if (!raw || typeof raw !== 'string') return [];
  const cleaned = raw
    .toLowerCase()
    .replace(/\.[a-z0-9]{2,5}$/i, '') // strip file extension
    .replace(/^mv_/, '')
    .replace(/_\d{10,}_[a-f0-9]+$/i, '') // strip generated timestamp+uuid suffix
    .replace(/[#@]/g, ' ');

  const matches = cleaned.match(/[a-z0-9\u0900-\u097F]{2,}/g) || [];
  const out: string[] = [];
  for (const token of matches) {
    if (/^\d+$/.test(token)) continue;
    if (STOP_WORDS.has(token)) continue;
    out.push(token);
  }
  return out;
}

export function extractVideoTokens(media: Partial<MediaFile>): string[] {
  const tokenSet = new Set<string>();

  if (Array.isArray(media.tags)) {
    for (const tag of media.tags) {
      for (const t of normalizeTextToTokens(String(tag))) {
        tokenSet.add(t);
      }
    }
  }
  if (Array.isArray(media.hashtags)) {
    for (const tag of media.hashtags) {
      for (const t of normalizeTextToTokens(String(tag))) {
        tokenSet.add(t);
      }
    }
  }

  for (const field of [
    media.title,
    media.caption,
    media.originalName,
    media.folder,
    media.music?.title,
    media.music?.artist,
    media.soundtrackTitle,
  ]) {
    for (const t of normalizeTextToTokens(field)) {
      tokenSet.add(t);
    }
  }

  return Array.from(tokenSet);
}

function recencyDecay(isoDate?: string, halfLifeDays: number = 14): number {
  if (!isoDate) return 0.7;
  const ts = new Date(isoDate).getTime();
  if (!Number.isFinite(ts)) return 0.7;
  const ageDays = Math.max(0, (Date.now() - ts) / (1000 * 60 * 60 * 24));
  return Math.pow(0.5, ageDays / halfLifeDays);
}

export interface InterestProfile {
  tagWeights: Map<string, number>;
  creatorAffinity: Map<string, number>;
  watchedMap: Map<
    string,
    { watchCount: number; maxCompletion: number; skipped: boolean; lastWatchedAt: number }
  >;
  followedCreators: Set<string>;
  totalSignals: number;
}

export function buildUserInterestProfile(params: {
  viewerAliases: Set<string>;
  resolveCanonicalUserId: (id?: string) => string;
  mediaById: Map<string, MediaFile>;
  allMedia: MediaFile[];
  watchHistory: WatchEvent[];
  likes: Like[];
  comments: Comment[];
  saves: Save[];
  shares: Share[];
  follows: Follow[];
  searchHistory: SearchHistoryItem[];
}): InterestProfile {
  const tagWeights = new Map<string, number>();
  const creatorAffinity = new Map<string, number>();
  const watchedMap = new Map<
    string,
    { watchCount: number; maxCompletion: number; skipped: boolean; lastWatchedAt: number }
  >();
  const followedCreators = new Set<string>();
  let totalSignals = 0;

  if (params.viewerAliases.size === 0) {
    return { tagWeights, creatorAffinity, watchedMap, followedCreators, totalSignals };
  }

  const addTagWeight = (token: string, delta: number) => {
    tagWeights.set(token, (tagWeights.get(token) || 0) + delta);
  };

  const addCreatorWeight = (creatorId: string | undefined, delta: number) => {
    if (!creatorId) return;
    const canonical = params.resolveCanonicalUserId(creatorId).toLowerCase();
    if (!canonical || canonical === 'usr_anonymous') return;
    creatorAffinity.set(canonical, (creatorAffinity.get(canonical) || 0) + delta);
  };

  const boostFromMedia = (mediaId: string, weight: number, isCreatorBoost: boolean = true) => {
    const media = params.mediaById.get(mediaId);
    if (!media) return;
    const tokens = extractVideoTokens(media);
    for (const token of tokens) {
      addTagWeight(token, weight);
    }
    if (isCreatorBoost) {
      addCreatorWeight(media.userId || media.userEmail, weight * 0.65);
    }
  };

  // 1. Watch history (completion rate, rewatch, or quick skip)
  for (const w of params.watchHistory) {
    if (!w || !params.viewerAliases.has(String(w.userId || '').toLowerCase())) continue;
    const decay = recencyDecay(w.createdAt, 14);
    const completion = Math.max(0, Math.min(1, Number(w.completionRate ?? 0)));
    const isSkip = Boolean(w.skipped) || (Number(w.watchTimeSec ?? 0) > 0 && Number(w.watchTimeSec ?? 0) < 2 && completion < 0.15);

    const prev = watchedMap.get(w.mediaId) || {
      watchCount: 0,
      maxCompletion: 0,
      skipped: false,
      lastWatchedAt: 0,
    };
    const ts = new Date(w.createdAt || 0).getTime() || Date.now();
    watchedMap.set(w.mediaId, {
      watchCount: prev.watchCount + 1,
      maxCompletion: Math.max(prev.maxCompletion, completion),
      skipped: isSkip ? true : (completion >= 0.35 ? false : prev.skipped),
      lastWatchedAt: Math.max(prev.lastWatchedAt, ts),
    });

    totalSignals++;
    if (isSkip) {
      boostFromMedia(w.mediaId, -2.5 * decay, true);
    } else {
      const watchWeight =
        (1.8 + completion * 4.5 + (w.replayed ? 2.5 : 0) + Math.min(2, Math.max(0, (w.loopCount || 0) - 1) * 1.0)) *
        decay;
      boostFromMedia(w.mediaId, watchWeight, true);
    }
  }

  const markSeenIfMissing = (mediaId: string, createdAt?: string) => {
    if (watchedMap.has(mediaId)) return;
    const ts = new Date(createdAt || 0).getTime() || Date.now();
    watchedMap.set(mediaId, {
      watchCount: 1,
      maxCompletion: 0.75,
      skipped: false,
      lastWatchedAt: ts,
    });
  };

  // 2. Likes
  for (const l of params.likes) {
    if (!params.viewerAliases.has(String(l.userId || '').toLowerCase())) continue;
    totalSignals++;
    markSeenIfMissing(l.mediaId, l.createdAt);
    boostFromMedia(l.mediaId, 3.5 * recencyDecay(l.createdAt, 21));
  }

  // 3. Comments
  for (const c of params.comments) {
    if (!params.viewerAliases.has(String(c.userId || '').toLowerCase())) continue;
    totalSignals++;
    markSeenIfMissing(c.mediaId, c.createdAt);
    boostFromMedia(c.mediaId, 4.5 * recencyDecay(c.createdAt, 21));
  }

  // 4. Saves / Bookmarks (strongest personal preference signal)
  for (const s of params.saves) {
    if (!params.viewerAliases.has(String(s.userId || '').toLowerCase())) continue;
    totalSignals++;
    markSeenIfMissing(s.mediaId, s.createdAt);
    boostFromMedia(s.mediaId, 6.0 * recencyDecay(s.createdAt, 30));
  }

  // 5. Shares
  for (const sh of params.shares) {
    if (!sh.userId || !params.viewerAliases.has(String(sh.userId).toLowerCase())) continue;
    totalSignals++;
    markSeenIfMissing(sh.mediaId, sh.createdAt);
    boostFromMedia(sh.mediaId, 5.5 * recencyDecay(sh.createdAt, 21));
  }

  // 6. Search history
  for (const sh of params.searchHistory) {
    if (!params.viewerAliases.has(String(sh.userId || '').toLowerCase())) continue;
    const tokens = normalizeTextToTokens(sh.query);
    if (tokens.length === 0) continue;
    totalSignals++;
    const w = 3.2 * recencyDecay(sh.createdAt, 10);
    for (const token of tokens) {
      addTagWeight(token, w);
    }
  }

  // 7. Followed creators
  for (const f of params.follows) {
    if (!params.viewerAliases.has(String(f.followerId || '').toLowerCase())) continue;
    const canonicalCreator = params.resolveCanonicalUserId(f.followingId).toLowerCase();
    if (!canonicalCreator) continue;
    followedCreators.add(canonicalCreator);
    totalSignals++;
    addCreatorWeight(canonicalCreator, 8.0);
  }

  // Also infer light topic preferences from followed creators' recent videos
  if (followedCreators.size > 0) {
    for (const media of params.allMedia) {
      const canonicalOwner = params.resolveCanonicalUserId(media.userId || media.userEmail).toLowerCase();
      if (followedCreators.has(canonicalOwner)) {
        for (const token of extractVideoTokens(media)) {
          addTagWeight(token, 1.2);
        }
      }
    }
  }

  return { tagWeights, creatorAffinity, watchedMap, followedCreators, totalSignals };
}

export function summarizeUserInterests(profile: InterestProfile, topN: number = 12): UserInterestSummary {
  const topInterests = Array.from(profile.tagWeights.entries())
    .filter(([, score]) => score > 0.25)
    .sort((a, b) => b[1] - a[1])
    .slice(0, topN)
    .map(([tag, score]) => ({ tag, score: Number(score.toFixed(2)) }));

  return {
    topInterests,
    totalSignals: profile.totalSignals,
    watchedCount: profile.watchedMap.size,
  };
}

export function rankVideoFeed(params: {
  videos: MediaFile[];
  currentUserId?: string;
  viewerUser?: User;
  mode?: FeedMode;
  profile: InterestProfile;
  resolveCanonicalUserId: (id?: string) => string;
  getCreatorFollowersCount: (media: MediaFile) => number;
  getEngagementCounts: (media: MediaFile) => {
    likesCount: number;
    commentsCount: number;
    sharesCount: number;
    savesCount: number;
    viewsCount: number;
  };
  watchHistoryByMedia: Map<string, { completions: number; avgCompletion: number }>;
}): RankedFeedEntry[] {
  const mode: FeedMode = params.mode || 'for_you';
  const blocked = new Set((params.viewerUser?.blockedUsers || []).map(x => String(x).toLowerCase()));
  const muted = new Set((params.viewerUser?.mutedUsers || []).map(x => String(x).toLowerCase()));

  const visibleVideos = params.videos.filter(v => {
    const ownerCanonical = params.resolveCanonicalUserId(v.userId || v.userEmail).toLowerCase();
    if (blocked.has(ownerCanonical) || muted.has(ownerCanonical)) return false;
    if (blocked.has(String(v.userId || '').toLowerCase()) || muted.has(String(v.userId || '').toLowerCase())) return false;
    return true;
  });

  if (mode === 'latest') {
    return visibleVideos
      .slice()
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map(media => ({
        media,
        score: new Date(media.createdAt).getTime(),
        reason: 'Latest upload',
        matchedTags: [],
        isColdStartBoost: (media.viewsCount || 0) < 50,
        isDiscoverySlot: false,
        creatorFollowersCount: params.getCreatorFollowersCount(media),
      }));
  }

  if (mode === 'following') {
    const followedOnly = visibleVideos
      .filter(v => {
        const ownerCanonical = params.resolveCanonicalUserId(v.userId || v.userEmail).toLowerCase();
        return params.profile.followedCreators.has(ownerCanonical);
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    return followedOnly.map(media => ({
      media,
      score: new Date(media.createdAt).getTime(),
      reason: 'From creator you follow',
      matchedTags: [],
      isColdStartBoost: false,
      isDiscoverySlot: false,
      creatorFollowersCount: params.getCreatorFollowersCount(media),
    }));
  }

  // TikTok-style "For You" algorithm:
  // 1) Personalized interest matching (watches, completions, likes, comments, saves, shares, searches)
  // 2) Zero-follower fair distribution & cold-start discovery pool (followers count NEVER penalizes a creator)
  // 3) Follower-independent quality velocity (engagement rate per view, not raw followers)
  // 4) Unseen prioritization & creator diversity reranking with guaranteed discovery slots
  const now = Date.now();
  const scored: Array<
    RankedFeedEntry & {
      creatorKey: string;
      isUnseen: boolean;
      isDiscoveryCandidate: boolean;
      discoveryPriority: number;
    }
  > = visibleVideos.map(media => {
    const creatorKey = params.resolveCanonicalUserId(media.userId || media.userEmail).toLowerCase() || media.id;
    const creatorFollowersCount = params.getCreatorFollowersCount(media);
    const counts = params.getEngagementCounts(media);
    const watchStats = params.watchHistoryByMedia.get(media.id);

    // A. Topic / interest score from viewer's history (diminishing returns prevent single-video tag lock-in)
    const tokens = extractVideoTokens(media);
    let rawTopicScore = 0;
    const positiveMatches: Array<{ token: string; weight: number }> = [];
    for (const token of tokens) {
      const w = params.profile.tagWeights.get(token) || 0;
      const effectiveW = w >= 0 ? Math.log1p(w) * 2.2 : w;
      rawTopicScore += effectiveW;
      if (w > 0.3) {
        positiveMatches.push({ token, weight: w });
      }
    }
    const normalizedTopicScore = rawTopicScore / Math.sqrt(tokens.length + 1);
    positiveMatches.sort((a, b) => b.weight - a.weight);
    const matchedTags = positiveMatches.slice(0, 3).map(m => m.token);

    // B. Creator affinity (capped so one creator never dominates whole feed)
    const rawCreatorAff = params.profile.creatorAffinity.get(creatorKey) || 0;
    const creatorAffScore = Math.max(-4, Math.min(12, rawCreatorAff));

    // C. Follower-independent engagement quality velocity
    const completionBonus = watchStats ? watchStats.completions * 2.5 + watchStats.avgCompletion * 4.0 : 0;
    const weightedEngagement =
      counts.likesCount * 2.5 +
      counts.commentsCount * 3.5 +
      counts.sharesCount * 4.5 +
      counts.savesCount * 4.5 +
      completionBonus;
    const denom = Math.max(counts.viewsCount, 8);
    const qualityRate = Math.log1p((weightedEngagement / denom) * 10) * 4.5;

    // D. TikTok Universal Distribution (0 or many followers, 0 or many views):
    // - 0–49 views: smooth initial cold-start pool boost (12 down to 6, no dip before 50)
    // - 50+ views: milestone broad recommendation boost (7.5 down to 4.0 floor for high views)
    // Followers count NEVER locks anyone out of recommendation!
    const views = counts.viewsCount;
    const isColdStartBoost = views < 50;
    const hasCompleted50Views = views >= 50;
    const coldStartPoolScore = isColdStartBoost ? 6 + 6 * (1 - views / 50) : 0;
    const milestone50ViewsBoost = hasCompleted50Views
      ? (views <= 1000 ? 7.5 : Math.max(4.0, 7.5 * Math.exp(-(views - 1000) / 3000)))
      : 0;
    const zeroFollowerFairBoost = creatorFollowersCount === 0 && views < 200 ? 3.5 : 0;

    const createdMs = new Date(media.createdAt || now).getTime();
    const ageHours = Number.isFinite(createdMs) ? Math.max(0, (now - createdMs) / (1000 * 60 * 60)) : 72;
    const freshnessScore = 10 * Math.exp(-ageHours / 48);

    // E. Already-watched / skipped demotion (unseen reels always stay ahead of already-watched ones)
    const viewerWatch = params.profile.watchedMap.get(media.id);
    const isUnseen = !viewerWatch;
    let seenPenalty = 0;
    if (viewerWatch) {
      seenPenalty = viewerWatch.skipped
        ? 85
        : 55 + Math.min(35, (viewerWatch.watchCount - 1) * 10);
    }

    const score =
      normalizedTopicScore * (isUnseen ? 6.2 : 1.6) +
      creatorAffScore * (isUnseen ? 1.1 : 0.4) +
      qualityRate +
      coldStartPoolScore +
      milestone50ViewsBoost +
      zeroFollowerFairBoost +
      freshnessScore -
      seenPenalty;

    let reason = 'Recommended for you';
    if (matchedTags.length > 0 && normalizedTopicScore > 1.0) {
      reason = `Matches your interest: #${matchedTags.slice(0, 2).join(' #')}`;
    } else if (params.profile.followedCreators.has(creatorKey)) {
      reason = 'From creator you follow';
    } else if (isColdStartBoost) {
      reason = creatorFollowersCount === 0 ? 'Rising creator spotlight' : 'Fresh discovery reel';
    } else if (hasCompleted50Views) {
      reason = '50+ Views • Broad Recommendation';
    } else if (qualityRate > 6) {
      reason = 'Trending high-engagement reel';
    }

    // Both 0-follower & high-follower creators, and both 0-view & high-view videos qualify for discovery
    const isDiscoveryCandidate =
      isUnseen &&
      !params.profile.followedCreators.has(creatorKey);

    const discoveryPriority =
      coldStartPoolScore +
      milestone50ViewsBoost +
      zeroFollowerFairBoost +
      freshnessScore +
      qualityRate * 0.6 +
      normalizedTopicScore * 0.8;

    return {
      media,
      score,
      reason,
      matchedTags,
      isColdStartBoost,
      isDiscoverySlot: false,
      creatorFollowersCount,
      creatorKey,
      isUnseen,
      isDiscoveryCandidate,
      discoveryPriority,
    };
  });

  // Sort base candidates descending by score
  scored.sort((a, b) => b.score - a.score);

  // Greedy TikTok-style reranker:
  // 1) Avoid back-to-back videos from the same creator when alternatives exist
  // 2) Guarantee every 4th slot (index 3, 7, 11...) injects an unseen Discovery / 0-follower / low-view creator video
  const remaining = scored.slice();
  const result: RankedFeedEntry[] = [];
  const recentCreators: string[] = [];

  while (remaining.length > 0) {
    const slotIndex = result.length;
    const isDiscoveryPosition = slotIndex > 0 && (slotIndex + 1) % 4 === 0;

    let chosenIdx = -1;

    if (isDiscoveryPosition) {
      // Pick the best unseen discovery / 0-follower / low-view candidate not recently shown
      let bestDiscScore = -Infinity;
      for (let i = 0; i < remaining.length; i++) {
        const cand = remaining[i];
        if (!cand.isDiscoveryCandidate) continue;
        const lastCreatorPenalty = recentCreators[recentCreators.length - 1] === cand.creatorKey ? 15 : 0;
        const recentPenalty = recentCreators.includes(cand.creatorKey) ? 6 : 0;
        const effective = cand.discoveryPriority - lastCreatorPenalty - recentPenalty;
        if (effective > bestDiscScore) {
          bestDiscScore = effective;
          chosenIdx = i;
        }
      }
      if (chosenIdx !== -1) {
        remaining[chosenIdx].isDiscoverySlot = true;
      }
    }

    if (chosenIdx === -1) {
      // Pick highest effective score with creator spacing penalty (evaluate top 25 candidates for speed)
      const searchWindow = Math.min(remaining.length, 25);
      let bestEffective = -Infinity;
      for (let i = 0; i < searchWindow; i++) {
        const cand = remaining[i];
        const lastSame = recentCreators[recentCreators.length - 1] === cand.creatorKey ? 14 : 0;
        const recentSame = recentCreators.includes(cand.creatorKey) ? 6 : 0;
        const effective = cand.score - lastSame - recentSame;
        if (effective > bestEffective) {
          bestEffective = effective;
          chosenIdx = i;
        }
      }
    }

    const [picked] = remaining.splice(chosenIdx, 1);
    recentCreators.push(picked.creatorKey);
    if (recentCreators.length > 3) recentCreators.shift();

    result.push({
      media: picked.media,
      score: Number(picked.score.toFixed(2)),
      reason:
        picked.isDiscoverySlot && picked.matchedTags.length === 0 && picked.reason === 'Recommended for you'
          ? 'Discovery spotlight (for everyone)'
          : picked.reason,
      matchedTags: picked.matchedTags,
      isColdStartBoost: picked.isColdStartBoost,
      isDiscoverySlot: picked.isDiscoverySlot,
      creatorFollowersCount: picked.creatorFollowersCount,
    });
  }

  return result;
}
