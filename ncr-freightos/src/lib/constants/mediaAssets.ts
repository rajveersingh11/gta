export type FlowAssetId =
  | 'hero-dispatch'
  | 'bolt-seal-sop'
  | 'leak-test-sop'
  | 'driver-dock-guide';

export interface FlowMediaAsset {
  id: FlowAssetId;
  filename: string;
  flowMode: 'Frames-to-Video' | 'Ingredients-to-Video' | 'Text-to-Video' | 'Scene Builder';
  recommendedDuration: string;
  negativePrompt: string;
  title: string;
  subtitle: string;
  localSrc: string;
  poster: string;
  aspectClass: string;
  captionsEn?: string;
  captionsHi?: string;
  ambient?: boolean;
  cliPrompt: string;
}

/**
 * Resolves a local media path against an optional CDN or Supabase public bucket base URL.
 * When no CDN base is configured, routes through `/api/media/<filename>` so MP4s uploaded
 * dynamically at runtime via Admin Media Studio stream immediately without a server restart.
 */
export function resolveMediaUrl(localPath: string): string {
  const base = process.env.NEXT_PUBLIC_MEDIA_BASE_URL?.trim().replace(/\/+$/, '');
  const clean = localPath.startsWith('/') ? localPath : `/${localPath}`;
  if (!base) {
    const filename = clean.split('/').pop() || '';
    return `/api/media/${encodeURIComponent(filename)}`;
  }
  return `${base}${clean}`;
}

export const FLOW_MEDIA_ASSETS: Record<FlowAssetId, FlowMediaAsset> = {
  'hero-dispatch': {
    id: 'hero-dispatch',
    filename: 'hero-dispatch-loop.mp4',
    flowMode: 'Frames-to-Video',
    recommendedDuration: '6–8s loop (muted)',
    negativePrompt:
      'blurry, distorted text, deformed wheels, cartoon, rain storm, open tarpaulin truck, chaotic traffic',
    title: '2–4 Hr NCR Factory Dock Placement',
    subtitle: 'Verified 14ft–32ft BS-VI Closed Container Dispatch',
    localSrc: '/videos/hero-dispatch-loop.mp4',
    poster: '/images/hero-container.jpg',
    aspectClass: 'aspect-video',
    ambient: true,
    cliPrompt:
      'Smooth architectural dolly shot at an industrial factory dock in Delhi NCR at dawn. A clean white 20ft closed-body container truck reverses smoothly into a loading bay with soft amber hazard lights, crisp concrete apron, realistic industrial documentary lighting, no text overlays.',
  },
  'bolt-seal-sop': {
    id: 'bolt-seal-sop',
    filename: 'bolt-seal-sop.mp4',
    flowMode: 'Ingredients-to-Video',
    recommendedDuration: '8–10s',
    negativePrompt: 'wire tie, plastic zip tie, broken padlock, blurry hands, illegible distortion',
    title: 'Numbered Bolt Seal & 3-Stage Photo Lock',
    subtitle: 'Steps 7–8 of Mandatory 10-Point Gate Security SOP',
    localSrc: '/videos/bolt-seal-sop.mp4',
    poster: '/images/bolt-seal-dock.jpg',
    aspectClass: 'aspect-video',
    captionsEn: '/captions/bolt-seal-en.vtt',
    captionsHi: '/captions/bolt-seal-hi.vtt',
    cliPrompt:
      'Documentary close-up at a modern factory loading bay. A gate supervisor closes steel container doors, locks a numbered yellow-and-steel high-security bolt seal until it snaps shut, and takes a smartphone geotagged verification photo showing the seal and rear plate.',
  },
  'leak-test-sop': {
    id: 'leak-test-sop',
    filename: 'leak-test-sop.mp4',
    flowMode: 'Text-to-Video',
    recommendedDuration: '8s',
    negativePrompt: 'rusty holes, wet floor, sunlight leaks through roof, garbage, open-top truck',
    title: '30-Second Pin-Hole Daylight Leak Test',
    subtitle: 'Steps 5–6 Container Weatherproof & Hinge Inspection',
    localSrc: '/videos/leak-test-sop.mp4',
    poster: '/images/hero-container.jpg',
    aspectClass: 'aspect-video',
    captionsEn: '/captions/leak-test-en.vtt',
    cliPrompt:
      'Camera inside a spotless empty closed-body freight container with dry wooden flooring. Heavy rear steel doors swing shut into complete darkness showing zero roof pinholes and 100% weatherproof sealing, then open to bright industrial dock daylight.',
  },
  'driver-dock-guide': {
    id: 'driver-dock-guide',
    filename: 'driver-dock-guide.mp4',
    flowMode: 'Scene Builder',
    recommendedDuration: '12–15s',
    negativePrompt: 'shaky camera, dark night lighting, unreadable clutter, baked subtitles',
    title: 'Driver 5-Photo & Bolt Seal Upload Guide',
    subtitle: 'Quick gate checklist before 80% IMPS advance release',
    localSrc: '/videos/driver-dock-guide.mp4',
    poster: '/images/bolt-seal-dock.jpg',
    aspectClass: 'aspect-video',
    captionsEn: '/captions/driver-guide-en.vtt',
    captionsHi: '/captions/driver-guide-hi.vtt',
    cliPrompt:
      'Clear 4-shot warehouse dock instructional sequence: empty container with front plate, 50% stacked cartons, 100% loaded container before door close, and close-up of locked steel bolt seal plus stamped yellow POD receipt.',
  },
};
