import { describe, expect, it } from 'vitest';
import app from '../app';
import { db } from '../db';
import { createRes } from '../shims/express';

const ADMIN_ID = 'usr_rajkali_owner';
const ADMIN_EMAIL = 'rajkalikumar8789@gmail.com';
const ADMIN_API_KEY = 'mb_live_rajkali_8789_7b31a6fe89d24643';

async function callApp(method: string, rawPath: string, headers: Record<string, string>, body?: any) {
  const [pathname, qs] = rawPath.split('?');
  const query: Record<string, string> = {};
  if (qs) {
    for (const [k, v] of new URLSearchParams(qs).entries()) {
      query[k] = v;
    }
  }
  const req: any = {
    method,
    url: rawPath,
    originalUrl: rawPath,
    path: pathname,
    baseUrl: '',
    query,
    params: {},
    body: body || {},
    headers: Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])),
    protocol: 'https',
    hostname: 'test.local',
    ip: '127.0.0.1',
    get(n: string) { return this.headers[n.toLowerCase()]; },
    header(n: string) { return this.headers[n.toLowerCase()]; },
  };
  const res = createRes();
  await (app as any).handle(req, res);
  return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : null };
}

function withRecoDb<T>(fn: () => Promise<T> | T): Promise<T> {
  const prev = JSON.parse(JSON.stringify(db.__snapshot()));
  const now = Date.now();
  const isoAgo = (hours: number) => new Date(now - hours * 3600 * 1000).toISOString();

  db.__hydrate({
    users: [
      { id: ADMIN_ID, name: 'Admin', email: ADMIN_EMAIL, role: 'admin', apiKey: ADMIN_API_KEY },
      { id: 'usr_viewer_a', name: 'Viewer A', email: 'viewer_a@gmail.com', role: 'user' },
      { id: 'usr_viewer_b', name: 'Viewer B', email: 'viewer_b@gmail.com', role: 'user' },
      { id: 'usr_dance_pro', name: 'Dance Pro', email: 'dancepro@gmail.com', role: 'user', followersCount: 0 },
      { id: 'usr_comedy_king', name: 'Comedy King', email: 'comedy@gmail.com', role: 'user', followersCount: 0 },
      { id: 'usr_zero_creator', name: 'Zero Follower Star', email: 'zero@gmail.com', role: 'user', followersCount: 0 },
      { id: 'usr_big_creator', name: 'Big Star', email: 'bigstar@gmail.com', role: 'user', followersCount: 50000 },
    ],
    api_keys: [
      { id: 'key_admin', userId: ADMIN_ID, keyName: 'Master Key', key: ADMIN_API_KEY, createdAt: isoAgo(10) },
    ],
    media_files: [
      {
        id: 'vid_dance_seed',
        userId: 'usr_dance_pro',
        userName: 'Dance Pro',
        mediaType: 'video',
        visibility: 'public',
        originalName: 'bollywood_dance_steps.mp4',
        title: 'Bollywood Dance Hook Step',
        caption: 'Learn this viral choreography #dance #bollywood',
        tags: ['dance', 'bollywood'],
        fileUrl: '/api/v1/media/stream/vid_dance_seed',
        duration: 15,
        viewsCount: 120,
        createdAt: isoAgo(24),
      },
      {
        id: 'vid_dance_unseen',
        userId: 'usr_dance_pro',
        userName: 'Dance Pro',
        mediaType: 'video',
        visibility: 'public',
        originalName: 'hiphop_dance_practice.mp4',
        title: 'HipHop Freestyle Routine',
        caption: 'New stage practice #dance #freestyle',
        tags: ['dance', 'freestyle'],
        fileUrl: '/api/v1/media/stream/vid_dance_unseen',
        duration: 20,
        viewsCount: 80,
        createdAt: isoAgo(12),
      },
      {
        id: 'vid_comedy_seed',
        userId: 'usr_comedy_king',
        userName: 'Comedy King',
        mediaType: 'video',
        visibility: 'public',
        originalName: 'desi_comedy_skit.mp4',
        title: 'Desi Hostel Comedy Skit',
        caption: 'Wait for the end funny twist #comedy #funny',
        tags: ['comedy', 'funny'],
        fileUrl: '/api/v1/media/stream/vid_comedy_seed',
        duration: 18,
        viewsCount: 110,
        createdAt: isoAgo(20),
      },
      {
        id: 'vid_comedy_unseen',
        userId: 'usr_comedy_king',
        userName: 'Comedy King',
        mediaType: 'video',
        visibility: 'public',
        originalName: 'exam_funny_prank.mp4',
        title: 'Exam Hall Funny Reaction',
        caption: 'Too relatable comedy reel #comedy #prank',
        tags: ['comedy', 'prank'],
        fileUrl: '/api/v1/media/stream/vid_comedy_unseen',
        duration: 16,
        viewsCount: 95,
        createdAt: isoAgo(10),
      },
      {
        id: 'vid_zero_follower_fresh',
        userId: 'usr_zero_creator',
        userName: 'Zero Follower Star',
        mediaType: 'video',
        visibility: 'public',
        originalName: 'village_cricket_six.mp4',
        title: 'Unbelievable Last Ball Six',
        caption: 'Local match winning shot #cricket #sports',
        tags: ['cricket', 'sports'],
        fileUrl: '/api/v1/media/stream/vid_zero_follower_fresh',
        duration: 14,
        viewsCount: 0,
        createdAt: isoAgo(1),
      },
      {
        id: 'vid_big_stale',
        userId: 'usr_big_creator',
        userName: 'Big Star',
        mediaType: 'video',
        visibility: 'public',
        originalName: 'daily_routine_vlog.mp4',
        title: 'Morning Coffee Vlog',
        caption: 'Just chilling today #vlog',
        tags: ['vlog'],
        fileUrl: '/api/v1/media/stream/vid_big_stale',
        duration: 30,
        viewsCount: 2500,
        createdAt: isoAgo(120),
      },
    ],
    likes: [],
    comments: [],
    saves: [],
    shares: [],
    follows: [],
    search_history: [],
    watch_history: [],
    notifications: [],
  });

  return Promise.resolve(fn()).finally(() => {
    db.__dirty = false;
    db.__hydrate(prev);
    db.__dirty = false;
  });
}

describe('TikTok-style personalized recommendation & 0-follower discovery', () => {
  it('shows dance videos at the top for a dance watcher and comedy videos for a comedy searcher', async () => {
    await withRecoDb(async () => {
      // Viewer A watches, replays, likes and saves dance seed video
      const viewA = await callApp(
        'POST',
        '/api/v1/social/view',
        { 'x-api-key': ADMIN_API_KEY, 'x-user-id': 'usr_viewer_a' },
        { mediaId: 'vid_dance_seed', viewerId: 'usr_viewer_a', durationSec: 15 }
      );
      expect(viewA.status).toBe(200);

      const watchA = await callApp(
        'POST',
        '/api/v1/social/watch',
        { 'x-api-key': ADMIN_API_KEY, 'x-user-id': 'usr_viewer_a' },
        { mediaId: 'vid_dance_seed', viewerId: 'usr_viewer_a', watchTimeSec: 15, durationSec: 15, completionRate: 1, replayed: true, loopCount: 2 }
      );
      expect(watchA.status).toBe(200);

      await callApp(
        'POST',
        '/api/v1/social/like',
        { 'x-api-key': ADMIN_API_KEY, 'x-user-id': 'usr_viewer_a' },
        { mediaId: 'vid_dance_seed', userId: 'usr_viewer_a' }
      );
      await callApp(
        'POST',
        '/api/v1/social/bookmark',
        { 'x-api-key': ADMIN_API_KEY, 'x-user-id': 'usr_viewer_a' },
        { mediaId: 'vid_dance_seed', userId: 'usr_viewer_a' }
      );

      // Viewer B searches comedy and comments on comedy video
      const searchB = await callApp(
        'GET',
        '/api/v1/search?query=comedy&userId=usr_viewer_b',
        { 'x-api-key': ADMIN_API_KEY, 'x-user-id': 'usr_viewer_b' }
      );
      expect(searchB.status).toBe(200);

      await callApp(
        'POST',
        '/api/v1/social/comment',
        { 'x-api-key': ADMIN_API_KEY, 'x-user-id': 'usr_viewer_b' },
        { mediaId: 'vid_comedy_seed', userId: 'usr_viewer_b', comment: 'So funny!' }
      );

      const feedA = await callApp(
        'GET',
        '/api/videos/feed?userId=usr_viewer_a&mode=for_you',
        { 'x-api-key': ADMIN_API_KEY, 'x-user-id': 'usr_viewer_a' }
      );
      expect(feedA.status).toBe(200);
      expect(feedA.body.mode).toBe('for_you');
      expect(feedA.body.personalized).toBe(true);
      expect(feedA.body.data[0].id).toBe('vid_dance_unseen');
      expect(feedA.body.data[0].recommendation.matchedTags).toContain('dance');

      const feedB = await callApp(
        'GET',
        '/api/videos/feed?userId=usr_viewer_b&mode=for_you',
        { 'x-api-key': ADMIN_API_KEY, 'x-user-id': 'usr_viewer_b' }
      );
      expect(feedB.status).toBe(200);
      expect(feedB.body.data[0].id).toBe('vid_comedy_unseen');
      expect(feedB.body.data[0].recommendation.matchedTags).toContain('comedy');

      // Learned interests endpoint reflects each viewer's niche
      const interestsA = await callApp(
        'GET',
        '/api/v1/social/interests',
        { 'x-api-key': ADMIN_API_KEY, 'x-user-id': 'usr_viewer_a' }
      );
      expect(interestsA.status).toBe(200);
      expect(interestsA.body.topInterests.map((t: any) => t.tag)).toContain('dance');
    });
  });

  it('gives 0-follower creators guaranteed cold-start reach above stale high-follower accounts', async () => {
    await withRecoDb(async () => {
      const feedRes = await callApp(
        'GET',
        '/api/videos/feed?userId=usr_viewer_a&mode=for_you',
        { 'x-api-key': ADMIN_API_KEY, 'x-user-id': 'usr_viewer_a' }
      );
      expect(feedRes.status).toBe(200);
      const items = feedRes.body.data as any[];
      const zeroIdx = items.findIndex(i => i.id === 'vid_zero_follower_fresh');
      const bigIdx = items.findIndex(i => i.id === 'vid_big_stale');

      expect(zeroIdx).toBeGreaterThanOrEqual(0);
      expect(bigIdx).toBeGreaterThanOrEqual(0);
      expect(zeroIdx).toBeLessThan(bigIdx);
      expect(items[zeroIdx].recommendation.isColdStartBoost).toBe(true);
      expect(items[zeroIdx].profile.followersCount).toBe(0);
    });
  });

  it('reserves discovery slots so unseen 0-follower creators reach users even with strong watch history', async () => {
    await withRecoDb(async () => {
      // Simulate Viewer A loving dance & comedy strongly, plus following Dance Pro & Comedy King
      await callApp(
        'POST',
        '/api/v1/social/follow',
        { 'x-api-key': ADMIN_API_KEY, 'x-user-id': 'usr_viewer_a' },
        { followerId: 'usr_viewer_a', followingId: 'usr_dance_pro' }
      );
      await callApp(
        'POST',
        '/api/v1/social/follow',
        { 'x-api-key': ADMIN_API_KEY, 'x-user-id': 'usr_viewer_a' },
        { followerId: 'usr_viewer_a', followingId: 'usr_comedy_king' }
      );
      await callApp(
        'POST',
        '/api/v1/social/like',
        { 'x-api-key': ADMIN_API_KEY, 'x-user-id': 'usr_viewer_a' },
        { mediaId: 'vid_dance_seed', userId: 'usr_viewer_a' }
      );

      const feedRes = await callApp(
        'GET',
        '/api/videos/feed?userId=usr_viewer_a&mode=for_you',
        { 'x-api-key': ADMIN_API_KEY, 'x-user-id': 'usr_viewer_a' }
      );
      expect(feedRes.status).toBe(200);
      const items = feedRes.body.data as any[];
      // Even though viewer only follows Dance Pro & Comedy King, 0-follower creator enters early in the feed
      const zeroItem = items.find(i => i.id === 'vid_zero_follower_fresh');
      expect(zeroItem).toBeDefined();
      expect(items.indexOf(zeroItem)).toBeLessThanOrEqual(4);
    });
  });

  it('demotes skipped videos and avoids double-counting views when /watch telemetry arrives', async () => {
    await withRecoDb(async () => {
      // Viewer opens comedy unseen -> view increments once
      const vRes = await callApp(
        'POST',
        '/api/videos/view',
        { 'x-api-key': ADMIN_API_KEY, 'x-user-id': 'usr_viewer_a' },
        { mediaId: 'vid_comedy_unseen', viewerId: 'usr_viewer_a', durationSec: 16 }
      );
      expect(vRes.status).toBe(200);
      expect(vRes.body.viewsCount).toBe(96);

      // Viewer immediately skips in 0.8s via /api/videos/watch
      const wRes = await callApp(
        'POST',
        '/api/videos/watch',
        { 'x-api-key': ADMIN_API_KEY, 'x-user-id': 'usr_viewer_a' },
        { mediaId: 'vid_comedy_unseen', viewerId: 'usr_viewer_a', watchTimeSec: 0.8, durationSec: 16, completionRate: 0.05, skipped: true }
      );
      expect(wRes.status).toBe(200);
      expect(wRes.body.skipped).toBe(true);

      // Views count must still be 96 (not double incremented), and skipped video drops near bottom
      const feedAfterSkip = await callApp(
        'GET',
        '/api/videos/feed?userId=usr_viewer_a&mode=for_you',
        { 'x-api-key': ADMIN_API_KEY, 'x-user-id': 'usr_viewer_a' }
      );
      const items = feedAfterSkip.body.data as any[];
      const skippedItem = items.find(i => i.id === 'vid_comedy_unseen');
      expect(skippedItem.viewsCount).toBe(96);
      expect(items.indexOf(skippedItem)).toBeGreaterThan(2);
    });
  });

  it('supports following and latest modes cleanly alongside for_you', async () => {
    await withRecoDb(async () => {
      await callApp(
        'POST',
        '/api/v1/social/follow',
        { 'x-api-key': ADMIN_API_KEY, 'x-user-id': 'usr_viewer_a' },
        { followerId: 'usr_viewer_a', followingId: 'usr_comedy_king' }
      );

      const followingRes = await callApp(
        'GET',
        '/api/videos/feed?userId=usr_viewer_a&mode=following',
        { 'x-api-key': ADMIN_API_KEY, 'x-user-id': 'usr_viewer_a' }
      );
      expect(followingRes.status).toBe(200);
      expect(followingRes.body.mode).toBe('following');
      expect(followingRes.body.data.every((v: any) => v.userId === 'usr_comedy_king')).toBe(true);

      const latestRes = await callApp(
        'GET',
        '/api/videos/feed?userId=usr_viewer_a&mode=latest',
        { 'x-api-key': ADMIN_API_KEY, 'x-user-id': 'usr_viewer_a' }
      );
      expect(latestRes.status).toBe(200);
      expect(latestRes.body.mode).toBe('latest');
      expect(latestRes.body.data[0].id).toBe('vid_zero_follower_fresh');
    });
  });

  it('promotes any new user video that completes 50+ views into broad recommendation across all users', async () => {
    await withRecoDb(async () => {
      // New user with 0 followers whose reel just completed 52 views with good likes
      const snapshot = db.__snapshot();
      snapshot.media_files.push({
        id: 'vid_50_views_milestone',
        userId: 'usr_zero_creator',
        userName: 'Zero Follower Star',
        mediaType: 'video',
        visibility: 'public',
        originalName: 'music_talent_show.mp4',
        storedName: 'music_talent_show.mp4',
        mimeType: 'video/mp4',
        fileSize: 1024000,
        folder: 'reels',
        title: 'Street Singer Acoustic',
        caption: 'First reel crossed 50 views #music #talent',
        tags: ['music', 'talent'],
        fileUrl: '/api/v1/media/stream/vid_50_views_milestone',
        duration: 18,
        viewsCount: 52,
        createdAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
        updatedAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
      });
      snapshot.likes.push(
        { id: 'lk_m1', mediaId: 'vid_50_views_milestone', userId: 'usr_dance_pro', userName: 'Dance Pro', createdAt: new Date().toISOString() },
        { id: 'lk_m2', mediaId: 'vid_50_views_milestone', userId: 'usr_comedy_king', userName: 'Comedy King', createdAt: new Date().toISOString() }
      );
      db.__hydrate(snapshot);

      const feedB = await callApp(
        'GET',
        '/api/videos/feed?userId=usr_viewer_b&mode=for_you',
        { 'x-api-key': ADMIN_API_KEY, 'x-user-id': 'usr_viewer_b' }
      );
      expect(feedB.status).toBe(200);
      const items = feedB.body.data as any[];
      const milestoneIdx = items.findIndex(i => i.id === 'vid_50_views_milestone');
      const staleBigIdx = items.findIndex(i => i.id === 'vid_big_stale');

      expect(milestoneIdx).toBeGreaterThanOrEqual(0);
      expect(milestoneIdx).toBeLessThan(staleBigIdx);
      expect(items[milestoneIdx].recommendation.reason).toContain('50+ Views');
    });
  });

  it('includes both 0-follower and high-follower creators across both 0-view and high-view reels in recommendations', async () => {
    await withRecoDb(async () => {
      const snapshot = db.__snapshot();
      const nowIso = new Date().toISOString();
      snapshot.media_files.push(
        {
          id: 'vid_big_zero_views',
          userId: 'usr_big_creator',
          userName: 'Big Star',
          mediaType: 'video',
          visibility: 'public',
          originalName: 'big_star_new_drop.mp4',
          storedName: 'big_star_new_drop.mp4',
          mimeType: 'video/mp4',
          fileSize: 1024000,
          folder: 'reels',
          title: 'Big Star Fresh Reel',
          caption: 'Brand new upload #trending',
          tags: ['trending'],
          fileUrl: '/api/v1/media/stream/vid_big_zero_views',
          duration: 15,
          viewsCount: 0,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        {
          id: 'vid_zero_high_views',
          userId: 'usr_zero_creator',
          userName: 'Zero Follower Star',
          mediaType: 'video',
          visibility: 'public',
          originalName: 'zero_viral_reel.mp4',
          storedName: 'zero_viral_reel.mp4',
          mimeType: 'video/mp4',
          fileSize: 1024000,
          folder: 'reels',
          title: 'Viral Indie Reel',
          caption: 'Crossed 300 views with 0 followers #viral',
          tags: ['viral'],
          fileUrl: '/api/v1/media/stream/vid_zero_high_views',
          duration: 15,
          viewsCount: 320,
          createdAt: nowIso,
          updatedAt: nowIso,
        }
      );
      db.__hydrate(snapshot);

      const feed = await callApp(
        'GET',
        '/api/videos/feed?userId=usr_viewer_a&mode=for_you',
        { 'x-api-key': ADMIN_API_KEY, 'x-user-id': 'usr_viewer_a' }
      );
      expect(feed.status).toBe(200);
      const ids = (feed.body.data as any[]).map(i => i.id);
      // All 4 quadrants present and recommended:
      // 0 followers + 0 views, 0 followers + high views, high followers + 0 views, high followers + high views
      expect(ids).toContain('vid_zero_follower_fresh');
      expect(ids).toContain('vid_zero_high_views');
      expect(ids).toContain('vid_big_zero_views');
      expect(ids).toContain('vid_big_stale');
    });
  });
});
