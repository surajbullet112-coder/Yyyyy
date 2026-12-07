import type { VideoQualityLevel } from '../types';

export function restorePlaybackQuality(saved: string | null, qualityUrls: Record<string, string> = {}): VideoQualityLevel | 'auto' {
  return saved && saved !== 'auto' && qualityUrls[saved] ? saved as VideoQualityLevel : 'auto';
}