'use client';

import React from 'react';
import { Film, X } from 'lucide-react';
import { FlowMediaAsset } from '@/lib/constants/mediaAssets';
import { FlowVideoPlayer } from '@/components/ui/FlowVideoPlayer';

export function SopVideoModal({
  asset,
  onClose,
}: {
  asset: FlowMediaAsset | null;
  onClose: () => void;
}) {
  if (!asset) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl overflow-hidden rounded-2xl border border-stone-700 bg-[#24211f] shadow-lg"
      >
        <div className="flex items-center justify-between border-b border-stone-800 px-4 py-3 text-white">
          <div>
            <div className="flex items-center gap-2 text-xs font-extrabold">
              <Film className="h-4 w-4 text-[#f4d06f]" />
              {asset.title}
            </div>
            <div className="mt-0.5 text-[11px] text-stone-400">{asset.subtitle}</div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close video modal"
            className="rounded-lg bg-stone-800 p-1.5 text-stone-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <FlowVideoPlayer asset={{ ...asset, ambient: false }} showBadge={false} />
      </div>
    </div>
  );
}
