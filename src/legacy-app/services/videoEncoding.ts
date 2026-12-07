import { REAL_QUALITIES, qualityDimensions, type RealQuality } from '../utils/qualityPlan';

export interface QualityProgress {
  quality: RealQuality;
  percent: number;
  stage?: 'encoding' | 'hls_packaging' | 'uploading';
}

export interface PackagedHlsResult {
  playlist: string;
  segments: Record<string, Uint8Array>;
  initSegmentName?: string | undefined;
  bandwidth?: number | undefined;
  duration?: number | undefined;
  format: 'mpegts' | 'cmaf';
}

const QUALITY_VIDEO_BITRATES: Record<RealQuality, number> = {
  '260p': 280_000,
  '360p': 480_000,
  '460p': 800_000,
  '720p': 1_400_000,
  '1080p': 2_600_000,
};

const QUALITY_AUDIO_BITRATES: Record<RealQuality, number> = {
  '260p': 64_000,
  '360p': 64_000,
  '460p': 96_000,
  '720p': 96_000,
  '1080p': 128_000,
};

// Pure-JS HLS segmenter (runs in browser; preserves audio track or transcodes audio to AAC so sound is never lost)
export async function packageMp4BlobToHls(mp4Blob: Blob): Promise<PackagedHlsResult> {
  const {
    Input,
    BlobSource,
    ALL_FORMATS,
    Output,
    HlsOutputFormat,
    MpegTsOutputFormat,
    CmafOutputFormat,
    PathedTarget,
    BufferTarget,
    Conversion,
  } = await import('mediabunny');

  const segmentWith = async (
    formatKind: 'mpegts' | 'cmaf',
    allowAudioTranscode: boolean
  ): Promise<PackagedHlsResult> => {
    const targets = new Map<string, InstanceType<typeof BufferTarget>>();
    let masterContent = '';
    let playlistContent = '';

    const input = new Input({ source: new BlobSource(mp4Blob), formats: ALL_FORMATS });
    try {
      const duration = await input.computeDuration().catch(() => undefined);
      const hasInputAudio = Boolean(await input.getPrimaryAudioTrack().catch(() => null));
      const hlsFormat = new HlsOutputFormat({
        segmentFormat: formatKind === 'mpegts' ? new MpegTsOutputFormat() : new CmafOutputFormat(),
        targetDuration: 2,
        getPlaylistPath: () => 'index.m3u8',
        getSegmentPath: (info) => {
          const idx = String(info.n).padStart(4, '0');
          return formatKind === 'mpegts' ? `seg_${idx}.ts` : `seg_${idx}.m4s`;
        },
        getInitPath: () => 'init.mp4',
        onMaster: (content) => { masterContent = content; },
        onPlaylist: (content) => { playlistContent = content; },
      });

      const rootTarget = new PathedTarget('master.m3u8', (req) => {
        const cleanName = String(req.path).split('/').pop() || String(req.path);
        const bt = new BufferTarget();
        targets.set(cleanName, bt);
        return bt;
      });

      const output = new Output({ format: hlsFormat, target: rootTarget as any });
      const conversion = await Conversion.init({
        input,
        output,
        tracks: 'primary',
        copy: allowAudioTranscode ? { mode: 'preferred' } : {},
        video: { allowTransformationMetadata: true },
        ...(allowAudioTranscode ? { audio: { codec: 'aac', bitrate: 96_000 } } : {}),
        showWarnings: false,
      });

      const hasOutputAudio = conversion.utilizedTracks.some((t) => t.isAudioTrack());
      if (!conversion.isValid || (hasInputAudio && !hasOutputAudio)) {
        throw new Error(
          hasInputAudio && !hasOutputAudio
            ? 'HLS muxer discarded audio track'
            : 'HLS muxer failed to initialize'
        );
      }

      await conversion.execute();

      const decoder = new TextDecoder();
      if (!playlistContent && targets.get('index.m3u8')?.buffer) {
        playlistContent = decoder.decode(targets.get('index.m3u8')!.buffer!);
      }
      if (!masterContent && targets.get('master.m3u8')?.buffer) {
        masterContent = decoder.decode(targets.get('master.m3u8')!.buffer!);
      }

      const segments: Record<string, Uint8Array> = {};
      let initSegmentName: string | undefined;
      for (const [name, bt] of targets.entries()) {
        if (name === 'master.m3u8' || name === 'index.m3u8' || !bt.buffer) continue;
        segments[name] = new Uint8Array(bt.buffer);
        if (name === 'init.mp4') initSegmentName = name;
      }

      if (!playlistContent || Object.keys(segments).length === 0) {
        throw new Error('No HLS segments generated');
      }

      const bwMatch = masterContent.match(/BANDWIDTH=(\d+)/);
      const bandwidth = bwMatch?.[1] ? parseInt(bwMatch[1], 10) : undefined;

      return {
        playlist: playlistContent,
        segments,
        initSegmentName,
        bandwidth,
        duration: duration && Number.isFinite(duration) ? duration : undefined,
        format: formatKind,
      };
    } finally {
      input.dispose();
    }
  };

  for (const [fmt, transcodeAudio] of [
    ['mpegts', false],
    ['mpegts', true],
    ['cmaf', false],
    ['cmaf', true],
  ] as const) {
    try {
      return await segmentWith(fmt, transcodeAudio);
    } catch {
      // Try next container/audio-preserving combination
    }
  }
  throw new Error('HLS segmentation unavailable without dropping audio');
}

// Imported only from upload/click handlers; no codecs or browser globals run during SSR.
export async function encodeVideoQualities(
  source: Blob,
  save: (quality: RealQuality, file: Blob) => Promise<void>,
  onProgress?: (progress: QualityProgress) => void,
  existing: string[] = [],
  saveHls?: (quality: RealQuality, hls: PackagedHlsResult) => Promise<void>,
  existingHls: string[] = [],
) {
  const { Input, BlobSource, ALL_FORMATS, Output, Mp4OutputFormat, BufferTarget, Conversion, canEncodeVideo } = await import('mediabunny');
  const probe = new Input({ source: new BlobSource(source), formats: ALL_FORMATS });
  let width: number;
  let height: number;
  let hasInputAudio = false;
  try {
    const track = await probe.getPrimaryVideoTrack();
    if (!track) throw new Error('Is file mein video track nahi mila.');
    width = await track.getDisplayWidth();
    height = await track.getDisplayHeight();
    hasInputAudio = Boolean(await probe.getPrimaryAudioTrack().catch(() => null));
  } finally { probe.dispose(); }

  const eligible = REAL_QUALITIES.filter(q => qualityDimensions(width, height, q));
  if (!eligible.length) throw new Error('Original video 260p se chhota hai; asli higher quality nahi ban sakti.');
  const completed = new Set<string>(existing);
  const completedHls = new Set<string>(existingHls);
  const toProcess = eligible.filter(q => !completed.has(q) || Boolean(saveHls && !completedHls.has(q)));
  if (!toProcess.length) {
    return { sourceShortSide: Math.min(width, height), qualities: eligible };
  }

  const handleVariantOutput = async (quality: RealQuality, blob: Blob) => {
    if (!completed.has(quality)) {
      await save(quality, blob);
      completed.add(quality);
    }
    if (saveHls && !completedHls.has(quality)) {
      onProgress?.({ quality, percent: 95, stage: 'hls_packaging' });
      const packaged = await packageMp4BlobToHls(blob);
      await saveHls(quality, packaged);
      completedHls.add(quality);
    }
  };

  const firstMissing = toProcess[0];
  const firstDimensions = firstMissing ? qualityDimensions(width, height, firstMissing) : null;
  if (firstDimensions && !(await canEncodeVideo('avc', firstDimensions))) {
    const { encodeWithWasm } = await import('./wasmVideoEncoding');
    await encodeWithWasm(source, width, height, toProcess, handleVariantOutput, onProgress);
    return { sourceShortSide: Math.min(width, height), qualities: eligible };
  }

  for (const quality of toProcess) {
    const dimensions = qualityDimensions(width, height, quality);
    if (!dimensions) continue;
    try {
      if (!(await canEncodeVideo('avc', dimensions))) {
        throw new Error(`${quality} WebCodecs unavailable`);
      }
      const input = new Input({ source: new BlobSource(source), formats: ALL_FORMATS });
      try {
        const target = new BufferTarget();
        const output = new Output({ format: new Mp4OutputFormat(), target });
        const conversion = await Conversion.init({
          input,
          output,
          tracks: 'primary',
          copy: { mode: 'preferred' },
          video: {
            ...dimensions,
            fit: 'contain',
            codec: 'avc',
            bitrate: QUALITY_VIDEO_BITRATES[quality],
            forceTranscode: true,
            allowTransformationMetadata: false,
            keyFrameInterval: 2,
          },
          audio: {
            codec: 'aac',
            bitrate: QUALITY_AUDIO_BITRATES[quality],
          },
        });
        const hasOutputAudio = conversion.utilizedTracks.some((t) => t.isAudioTrack());
        if (!conversion.isValid || conversion.discardedTracks.length || (hasInputAudio && !hasOutputAudio)) {
          throw new Error('Browser WebCodecs track conversion incomplete or audio dropped');
        }
        conversion.onProgress = progress => onProgress?.({ quality, percent: Math.min(92, Math.round(progress * 92)), stage: 'encoding' });
        onProgress?.({ quality, percent: 0, stage: 'encoding' });
        await conversion.execute();
        if (!target.buffer) throw new Error('Quality file nahi bani.');
        const blob = new Blob([target.buffer], { type: 'video/mp4' });
        await handleVariantOutput(quality, blob);
        onProgress?.({ quality, percent: 100 });
      } finally { input.dispose(); }
    } catch {
      const remaining = eligible.filter(q => !completed.has(q) || Boolean(saveHls && !completedHls.has(q)));
      if (remaining.length > 0) {
        const { encodeWithWasm } = await import('./wasmVideoEncoding');
        await encodeWithWasm(source, width, height, remaining, async (q, blob) => {
          await handleVariantOutput(q, blob);
        }, onProgress);
      }
      break;
    }
  }
  return { sourceShortSide: Math.min(width, height), qualities: eligible };
}