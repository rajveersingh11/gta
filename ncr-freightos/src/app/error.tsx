'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, Home, RotateCcw } from 'lucide-react';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(
      JSON.stringify({
        level: 'error',
        event: 'app_route_error',
        digest: error.digest || null,
        ts: new Date().toISOString(),
      })
    );
  }, [error]);

  return (
    <main className="flex min-h-[70vh] items-center justify-center bg-[#f6f4f1] px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 text-center shadow-sm">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-amber-100 text-[#e85d3f]">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <h1 className="mt-4 text-xl font-extrabold text-[#24211f]">
          Something went wrong
        </h1>
        <p className="mt-2 text-sm text-stone-600">
          We could not complete this page request. Please try again or return to the homepage.
        </p>
        {error.digest && (
          <p className="mt-3 rounded-lg bg-[#f6f4f1] px-3 py-2 font-mono text-[11px] text-stone-600">
            Reference ID: {error.digest}
          </p>
        )}
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#e85d3f] px-4 py-2 text-xs font-bold text-white hover:bg-[#d14f33]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Try Again
          </button>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-bold text-[#24211f] hover:bg-stone-50"
          >
            <Home className="h-3.5 w-3.5" />
            Back to Home
          </Link>
        </div>
      </div>
    </main>
  );
}
