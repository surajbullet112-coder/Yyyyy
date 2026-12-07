import { describe, it, expect } from 'vitest';
import { REAL_QUALITIES, qualityDimensions } from './qualityPlan';

describe('real selected video resolutions', () => {
  for (const [quality, height] of [['260p', 260], ['360p', 360], ['460p', 460], ['720p', 720], ['1080p', 1080]] as const) {
    it(`encodes ${quality} at exactly ${height} pixels, never the original size`, () => {
      expect(qualityDimensions(1920, 1080, quality)?.height).toBe(height);
      expect(qualityDimensions(1080, 1920, quality)?.width).toBe(height);
    });
  }
  it('does not pretend a 360p source has real 720p or 1080p detail', () => {
    expect(qualityDimensions(640, 360, '720p')).toBeNull();
    expect(qualityDimensions(640, 360, '1080p')).toBeNull();
    expect(REAL_QUALITIES.filter(q => qualityDimensions(640, 360, q))).toEqual(['260p', '360p']);
  });
});