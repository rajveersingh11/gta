'use client';

import React from 'react';
import { X } from 'lucide-react';

export function SlideOverDrawer({
  open,
  title,
  subtitle,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[1px]">
      <div className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-stone-200 bg-[#24211f] px-6 py-4 text-white">
          <div>
            <h3 className="text-base font-extrabold">{title}</h3>
            {subtitle && (
              <p className="mt-0.5 font-mono text-xs text-[#f4d06f]">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-stone-800 p-1.5 text-stone-300 hover:bg-stone-700 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-6">{children}</div>
      </div>
    </div>
  );
}
