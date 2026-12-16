'use client';

import React from 'react';
import Link from 'next/link';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="flex min-h-screen items-center justify-center bg-[#f6f4f1] px-4 text-[#24211f]">
        <main className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-xl font-extrabold">Application Error</h1>
          <p className="mt-2 text-sm text-stone-600">
            NCR FreightOS encountered an unexpected error. Please retry or return home.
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
              className="rounded-xl bg-[#e85d3f] px-4 py-2 text-xs font-bold text-white"
            >
              Try Again
            </button>
            <Link
              href="/"
              className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-bold text-[#24211f]"
            >
              Back to Home
            </Link>
          </div>
        </main>
      </body>
    </html>
  );
}
