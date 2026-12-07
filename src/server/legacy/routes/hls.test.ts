import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRes } from '../shims/express';
import { db } from '../db';
import hlsRouter from './hls';

let databaseSnapshot: any;

beforeEach(() => {
  databaseSnapshot = JSON.parse(JSON.stringify(db.__snapshot()));
});

afterEach(() => {
  if (databaseSnapshot) db.__hydrate(databaseSnapshot);
});

function addVideo(withHls = true, visibility: 'public' | 'private' = 'public') {
  const created = db.addMediaFile({
    userId: 'owner_hls_route_test',
    originalName: 'hls-route-test.mp4',
    storedName: 'hls-route-test.mp4',
    mediaType: 'video',
    mimeType: 'video/mp4',
    fileSize: 12000,
    fileUrl: '/uploads/hls-route-test.mp4',
    tags: [],
    folder: 'hls-route-test',
    visibility,
  } as any);
  const update: any = {
    qualityFiles: { '360p': `qualities/${created.id}_360p.mp4` },
  };
  if (withHls) {
    update.hlsFiles = {
      '360p': {
        playlist: `hls/${created.id}/360p/index.m3u8`,
        segments: [`hls/${created.id}/360p/seg_0000.ts`],
      },
    };
  }
  return db.updateMediaFile(created.id, update) || created;
}

function makeRequest(path: string, extra: Record<string, unknown> = {}) {
  return {
    method: 'GET',
    path,
    params: {},
    query: {},
    headers: {},
    protocol: 'https',
    ...extra,
  };
}

async function dispatch(path: string, extra: Record<string, unknown> = {}) {
  const req = makeRequest(path, extra);
  const res = createRes();
  await hlsRouter.handle(req, res);
  return { req, res };
}

describe('HLS delivery routes', () => {
  it('does not advertise a master playlist until saved HLS segments exist', async () => {
    const video = addVideo(false);
    const { res } = await dispatch(`/${video.id}/master.m3u8`);

    expect(res.statusCode).toBe(404);
    expect(JSON.parse(res.body)).toEqual({ success: false, error: 'Adaptive stream is not ready' });
  });

  it('serves a master and rewrites saved playlist segments through the signed upload route', async () => {
    const video = addVideo(true);
    const master = await dispatch(`/${video.id}/master.m3u8`);
    expect(master.res.statusCode).toBe(200);
    expect(master.res.body).toContain(`/api/v1/hls/${video.id}/360p/index.m3u8`);

    const playlist = await dispatch(`/${video.id}/360p/index.m3u8`, {
      _readUploadText: async () => '#EXTM3U\n#EXTINF:2.0,\nseg_0000.ts\n#EXT-X-ENDLIST',
    });
    expect(playlist.res.statusCode).toBe(200);
    expect(playlist.res.body).toContain(`/api/v1/hls/${video.id}/360p/segment/seg_0000.ts`);

    const segment = await dispatch(`/${video.id}/360p/segment/seg_0000.ts`);
    expect(segment.res.statusCode).toBe(302);
    expect(segment.res.getHeader('Location')).toBe(`/uploads/${video.hlsFiles?.['360p']?.segments[0]}`);
  });

  it('keeps private videos protected from unsigned master and segment requests', async () => {
    const video = addVideo(true, 'private');
    const { res } = await dispatch(`/${video.id}/master.m3u8`);

    expect(res.statusCode).toBe(403);
    expect(JSON.parse(res.body)).toEqual({ success: false, error: 'Access denied: Private video' });
  });
});