export const REAL_QUALITIES = ['260p', '360p', '460p', '720p', '1080p'] as const;
export type RealQuality = typeof REAL_QUALITIES[number];

// For vertical reels the short side defines p-resolution, just like 1080 × 1920.
export function qualityDimensions(width: number, height: number, quality: RealQuality) {
  const size = parseInt(quality, 10);
  if (width <= 0 || height <= 0 || Math.min(width, height) < size) return null;
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  return width >= height
    ? { width: even(width / height * size), height: size }
    : { width: size, height: even(height / width * size) };
}