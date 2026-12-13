'use client';

import React from 'react';
import { X, ZoomIn } from 'lucide-react';

export function PhotoLightbox({
  src,
  label,
  onClose,
}: {
  src: string | null;
  label: string;
  onClose: () => void;
}) {
  if (!src) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative max-h-[90vh] w-full max-w-2xl overflow-hidden rounded-2xl border border-stone-700 bg-[#24211f] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-stone-800 px-4 py-3 text-white">
          <span className="flex items-center gap-2 text-xs font-bold">
            <ZoomIn className="h-4 w-4 text-[#f4d06f]" /> {label}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-stone-800 p-1 text-stone-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={label}
          className="max-h-[78vh] w-full bg-black object-contain"
        />
      </div>
    </div>
  );
}
