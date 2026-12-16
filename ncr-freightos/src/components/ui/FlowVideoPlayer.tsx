'use client';

import React, { useRef, useState, useSyncExternalStore } from 'react';
import { Film, Pause, Play } from 'lucide-react';
import { FlowMediaAsset, resolveMediaUrl } from '@/lib/constants/mediaAssets';

function subscribeReducedMotion(callback: () => void): () => void {
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  mq.addEventListener('change', callback);
  return () => mq.removeEventListener('change', callback);
}

function getReducedMotionSnapshot(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function getReducedMotionServerSnapshot(): boolean {
  return false;
}

export function FlowVideoPlayer({
  asset,
  className = '',
  preferredLang = 'en',
  showBadge = true,
  cacheKey,
}: {
  asset: FlowMediaAsset;
  className?: string;
  preferredLang?: 'en' | 'hi';
  showBadge?: boolean;
  cacheKey?: string | number;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const appendCache = (url: string) =>
    cacheKey !== undefined && cacheKey !== ''
      ? `${url}${url.includes('?') ? '&' : '?'}v=${encodeURIComponent(String(cacheKey))}`
      : url;
  const primarySrc = appendCache(resolveMediaUrl(asset.localSrc));
  const localFallbackSrc = appendCache(`/api/media/${encodeURIComponent(asset.filename)}`);
  const hasCdnOverride = primarySrc !== localFallbackSrc;

  const [stage, setStage] = useState<'primary' | 'local' | 'fallback'>('primary');
  const [isPlaying, setIsPlaying] = useState(Boolean(asset.ambient));

  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot
  );

  const activeSrc = stage === 'local' ? localFallbackSrc : primarySrc;
  const showFallbackImage = stage === 'fallback' || (Boolean(asset.ambient) && reducedMotion);

  function handleMediaError() {
    if (stage === 'primary' && hasCdnOverride) {
      setStage('local');
      return;
    }
    setStage('fallback');
  }

  function toggleAmbientPlayback() {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => handleMediaError());
      setIsPlaying(true);
    } else {
      el.pause();
      setIsPlaying(false);
    }
  }

  return (
    <div className={`relative w-full min-w-0 max-w-full overflow-hidden bg-stone-900 ${asset.aspectClass} ${className}`}>
      {showFallbackImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={asset.poster}
          alt={asset.title}
          className="h-full w-full object-cover"
        />
      ) : (
        <video
          key={activeSrc}
          ref={videoRef}
          src={activeSrc}
          className="h-full w-full object-cover"
          poster={asset.poster}
          autoPlay={Boolean(asset.ambient)}
          loop={Boolean(asset.ambient)}
          muted={Boolean(asset.ambient)}
          playsInline
          controls={!asset.ambient}
          preload={asset.ambient ? 'metadata' : 'none'}
          onError={handleMediaError}
          aria-label={asset.title}
        >
          {asset.captionsEn && (
            <track
              src={asset.captionsEn}
              kind="subtitles"
              srcLang="en"
              label="English"
              default={preferredLang === 'en'}
            />
          )}
          {asset.captionsHi && (
            <track
              src={asset.captionsHi}
              kind="subtitles"
              srcLang="hi"
              label="Hindi"
              default={preferredLang === 'hi'}
            />
          )}
          Your browser does not support HTML5 video playback.
        </video>
      )}

      {showBadge && asset.ambient && !showFallbackImage && (
        <button
          type="button"
          onClick={toggleAmbientPlayback}
          aria-label={isPlaying ? 'Pause background video' : 'Play background video'}
          className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-stone-700 bg-[#181614] px-2.5 py-1 font-mono text-[10px] font-bold text-[#f4d06f] hover:bg-[#24211f]"
        >
          {isPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
          {isPlaying ? 'LIVE DOCK LOOP' : 'PAUSED'}
        </button>
      )}

      {showBadge && stage === 'fallback' && (
        <div className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full border border-stone-700 bg-[#181614] px-2.5 py-1 font-mono text-[10px] font-semibold text-stone-200">
          <Film className="h-3 w-3 text-[#e85d3f]" /> REFERENCE STILL
        </div>
      )}
    </div>
  );
}
