import wasmAsset from '@/assets/ffmpeg-core.wasm.asset.json';
import { qualityDimensions, type RealQuality } from '../utils/qualityPlan';

const WASM_BITRATE_RULES: Record<RealQuality, { maxrate: string; bufsize: string; audioRate: string }> = {
  '260p': { maxrate: '280k', bufsize: '560k', audioRate: '64k' },
  '360p': { maxrate: '480k', bufsize: '960k', audioRate: '64k' },
  '460p': { maxrate: '800k', bufsize: '1600k', audioRate: '96k' },
  '720p': { maxrate: '1400k', bufsize: '2800k', audioRate: '96k' },
  '1080p': { maxrate: '2600k', bufsize: '5200k', audioRate: '128k' },
};

// Single-threaded FFmpeg runs in a browser worker; neither an external processor nor native server code.
export async function encodeWithWasm(
  source: Blob, width: number, height: number, qualities: RealQuality[],
  save: (quality: RealQuality, blob: Blob) => Promise<void>,
  progress?: (state: { quality: RealQuality; percent: number }) => void,
) {
  const { FFmpeg } = await import('@ffmpeg/ffmpeg');
  const ffmpeg = new FFmpeg();
  let current = qualities[0];
  ffmpeg.on('progress', ({ progress: p }: { progress: number }) => {
    if (current) progress?.({ quality: current, percent: Math.max(0, Math.min(99, Math.round(p * 100))) });
  });
  try {
    await ffmpeg.load({
      classWorkerURL: new URL('/video-encoder/worker.js', window.location.origin).href,
      coreURL: new URL('/video-encoder/ffmpeg-core.js', window.location.origin).href,
      wasmURL: new URL(wasmAsset.url, window.location.origin).href,
    });
    await ffmpeg.writeFile('source', new Uint8Array(await source.arrayBuffer()));
    for (const quality of qualities) {
      current = quality;
      const dimensions = qualityDimensions(width, height, quality);
      if (!dimensions) continue;
      const rateCfg = WASM_BITRATE_RULES[quality];
      progress?.({ quality, percent: 0 });
      const name = `${quality}.mp4`;
      const code = await ffmpeg.exec([
        '-y', '-i', 'source', '-map', '0:v:0', '-map', '0:a:0?',
        '-vf', `scale=${dimensions.width}:${dimensions.height}`, '-c:v', 'libx264',
        '-preset', 'ultrafast', '-crf', '26', '-maxrate', rateCfg.maxrate, '-bufsize', rateCfg.bufsize,
        '-pix_fmt', 'yuv420p',
        '-g', '48', '-keyint_min', '48', '-sc_threshold', '0',
        '-c:a', 'aac', '-b:a', rateCfg.audioRate, '-ac', '2', '-movflags', '+faststart', name,
      ]);
      if (code !== 0) throw new Error(`${quality} convert nahi hui; original surakshit hai. Chhoti video se dobara koshish karein.`);
      const data = await ffmpeg.readFile(name);
      if (typeof data === 'string') throw new Error('Encoded video data missing');
      const blob = new Blob([new Uint8Array(data)], { type: 'video/mp4' });
      await save(quality, blob);
      await ffmpeg.deleteFile(name);
      progress?.({ quality, percent: 100 });
    }
  } finally { ffmpeg.terminate(); }
}