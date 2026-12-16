'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, BellRing } from 'lucide-react';
import type { ClientExceptionNotice } from '@/app/api/client/exceptions/route';

export function ExceptionNoticesBanner() {
  const [notices, setNotices] = useState<ClientExceptionNotice[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/client/exceptions', { cache: 'no-store' })
      .then(async (res) => {
        const body = (await res.json()) as {
          notices?: ClientExceptionNotice[];
          error?: string;
        };
        if (!res.ok) throw new Error(body.error || 'Unable to load exception notices.');
        if (active) setNotices(body.notices || []);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load exception notices.');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  if (error) {
    return (
      <div
        role="status"
        className="rounded-xl border border-stone-200 bg-white px-4 py-3 text-xs text-stone-600"
      >
        Live exception notices unavailable: {error}
      </div>
    );
  }

  if (notices.length === 0) return null;

  return (
    <section
      aria-label="Live exception notices"
      className="space-y-2 rounded-2xl border border-amber-300 bg-amber-50 p-4"
    >
      <div className="flex items-center gap-2 text-xs font-extrabold text-amber-950">
        <BellRing className="h-4 w-4 text-[#e85d3f]" />
        Actionable Shipment Exceptions ({notices.length})
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {notices.map((notice) => (
          <a
            key={notice.id}
            href={`#trip-${notice.tripId}`}
            className={`flex min-w-0 items-start gap-2 overflow-hidden rounded-xl border bg-white px-3 py-2.5 text-xs transition hover:border-[#e85d3f] ${
              notice.severity === 'high'
                ? 'border-red-300'
                : notice.severity === 'medium'
                  ? 'border-amber-300'
                  : 'border-stone-200'
            }`}
          >
            <AlertTriangle
              className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                notice.severity === 'high'
                  ? 'text-red-600'
                  : notice.severity === 'medium'
                    ? 'text-amber-600'
                    : 'text-stone-500'
              }`}
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 font-bold text-[#24211f]">
                <span className="font-mono text-[11px] text-[#e85d3f]">
                  {notice.lrNumber}
                </span>
                <span className="break-words">{notice.title}</span>
              </div>
              <p className="mt-0.5 line-clamp-2 break-words text-[11px] text-stone-600">
                {notice.detail}
              </p>
            </div>
          </a>
        ))}
      </div>
    </section>
  );
}
