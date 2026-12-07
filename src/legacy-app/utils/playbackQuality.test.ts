import { expect, it } from 'vitest';
import { restorePlaybackQuality } from './playbackQuality';

it('does not select an unavailable saved 1080p preference for a 360p video', () => {
  expect(restorePlaybackQuality('1080p', { '360p': '/360.mp4' })).toBe('auto');
});

it('restores the exact saved 720p quality when its file is available', () => {
  expect(restorePlaybackQuality('720p', { '720p': '/720.mp4' })).toBe('720p');
});