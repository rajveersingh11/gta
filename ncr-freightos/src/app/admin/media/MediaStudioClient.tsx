'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Film,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { MediaCapabilities, MediaSlotStatus } from '@/lib/media/studioStorage';
import type { FlowAssetId } from '@/lib/constants/mediaAssets';
import { FlowVideoPlayer } from '@/components/ui/FlowVideoPlayer';
import { useToast } from '@/components/ui/ToastProvider';

export function MediaStudioClient({
  initialSlots,
  capabilities,
}: {
  initialSlots: MediaSlotStatus[];
  capabilities: MediaCapabilities;
}) {
  const { pushToast } = useToast();
  const [slots, setSlots] = useState<MediaSlotStatus[]>(initialSlots);
  const [busyId, setBusyId] = useState<FlowAssetId | null>(null);
  const [versions, setVersions] = useState<Record<string, number>>({});

  const readyCount = slots.filter((s) => s.localExists || s.remoteExists).length;

  function bumpVersion(id: FlowAssetId) {
    setVersions((prev) => ({ ...prev, [id]: (prev[id] || 0) + 1 }));
  }

  function updateSlot(updated: MediaSlotStatus | null | undefined) {
    if (!updated) return;
    setSlots((prev) =>
      prev.map((s) => (s.asset.id === updated.asset.id ? updated : s))
    );
    bumpVersion(updated.asset.id);
  }

  async function copyPrompt(slot: MediaSlotStatus) {
    const text = `MODE: ${slot.asset.flowMode}\nASPECT: 16:9\nDURATION: ${slot.asset.recommendedDuration}\nPROMPT:\n${slot.asset.cliPrompt}\n\nNEGATIVE PROMPT:\n${slot.asset.negativePrompt}`;
    try {
      await navigator.clipboard.writeText(text);
      pushToast(`Copied Google Flow prompt for ${slot.asset.filename}`, 'success');
    } catch {
      pushToast('Clipboard copy failed — copy prompt manually.', 'error');
    }
  }

  async function handleUpload(assetId: FlowAssetId, file?: File) {
    if (!file) return;
    setBusyId(assetId);
    try {
      const form = new FormData();
      form.append('assetId', assetId);
      form.append('file', file);

      const res = await fetch('/api/admin/media', {
        method: 'POST',
        body: form,
      });
      const json = (await res.json()) as {
        slot?: MediaSlotStatus;
        error?: string;
      };
      if (!res.ok || !json.slot) {
        throw new Error(json.error || 'Upload failed');
      }
      updateSlot(json.slot);
      pushToast(`Uploaded ${json.slot.asset.filename} successfully.`, 'success');
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Failed to upload MP4',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(assetId: FlowAssetId) {
    setBusyId(assetId);
    try {
      const res = await fetch(
        `/api/admin/media?assetId=${encodeURIComponent(assetId)}`,
        { method: 'DELETE' }
      );
      const json = (await res.json()) as {
        slot?: MediaSlotStatus;
        error?: string;
      };
      if (!res.ok || !json.slot) {
        throw new Error(json.error || 'Delete failed');
      }
      updateSlot(json.slot);
      pushToast(`Reverted ${json.slot.asset.filename} to poster fallback.`, 'info');
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Failed to revert clip',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleGenerateOmni(assetId: FlowAssetId) {
    setBusyId(assetId);
    try {
      const res = await fetch('/api/admin/media/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assetId }),
      });
      const json = (await res.json()) as {
        slot?: MediaSlotStatus;
        error?: string;
      };
      if (!res.ok || !json.slot) {
        throw new Error(json.error || 'Generation failed');
      }
      updateSlot(json.slot);
      pushToast(
        `Generated ${json.slot.asset.filename} via Gemini Omni 1.2 Flash.`,
        'success'
      );
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Gemini Omni generation failed',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Studio Header */}
      <div className="rounded-2xl border border-stone-800 bg-[#24211f] p-5 text-white shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase text-[#f4d06f]">
              <Film className="h-3.5 w-3.5 text-[#e85d3f]" />
              GOOGLE FLOW STUDIO &amp; VIDEO ASSET PIPELINE
            </div>
            <h1 className="mt-1 text-2xl font-extrabold">
              Flow Media Studio ({readyCount}/{slots.length} MP4s Active)
            </h1>
            <p className="mt-1 max-w-2xl text-xs text-stone-300">
              Generate clips in Google Flow using the reference stills &amp; prompts below, run{' '}
              <code className="rounded bg-stone-900 px-1.5 py-0.5 font-mono text-[#f4d06f]">
                npm run media:optimize
              </code>{' '}
              (optional FFmpeg compression), and upload the MP4 files here. Until uploaded, the
              website safely renders the reference still posters.
            </p>
          </div>

          <a
            href="https://flow.google"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 rounded-xl bg-[#e85d3f] px-4 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-[#d14c30]"
          >
            Open Google Flow <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        <div className="mt-4 flex flex-wrap gap-2 border-t border-stone-800 pt-3 font-mono text-[11px]">
          <span className="rounded-lg bg-stone-900 px-2.5 py-1 text-emerald-300">
            Local Storage: public/videos/
          </span>
          <span
            className={`rounded-lg px-2.5 py-1 ${
              capabilities.supabaseConfigured
                ? 'bg-emerald-950 text-emerald-300'
                : 'bg-stone-900 text-stone-400'
            }`}
          >
            Supabase public-media:{' '}
            {capabilities.supabaseConfigured ? 'Connected' : 'Local Sandbox Mode'}
          </span>
          <span
            className={`rounded-lg px-2.5 py-1 ${
              capabilities.geminiConfigured
                ? 'bg-emerald-950 text-emerald-300'
                : 'bg-stone-900 text-stone-400'
            }`}
          >
            Omni 1.2 Flash API:{' '}
            {capabilities.geminiConfigured ? 'GEMINI_API_KEY Ready' : 'Manual Flow Mode'}
          </span>
          {capabilities.cdnBaseUrl && (
            <span className="rounded-lg bg-stone-900 px-2.5 py-1 text-[#f4d06f]">
              CDN: {capabilities.cdnBaseUrl}
            </span>
          )}
        </div>
      </div>

      {/* Asset Cards */}
      <div className="grid gap-6 xl:grid-cols-2">
        {slots.map((slot) => {
          const isReady = slot.localExists || slot.remoteExists;
          const isBusy = busyId === slot.asset.id;
          const ver = versions[slot.asset.id] || 0;

          return (
            <div
              key={slot.asset.id}
              className="flex flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm"
            >
              <div className="relative">
                <FlowVideoPlayer
                  key={`${slot.asset.id}-${ver}`}
                  asset={{ ...slot.asset, ambient: false }}
                  cacheKey={ver}
                  showBadge={false}
                />
                <div className="absolute left-3 top-3 flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-mono text-[10px] font-bold shadow ${
                      isReady
                        ? 'bg-emerald-600 text-white'
                        : 'bg-[#24211f]/90 text-[#f4d06f]'
                    }`}
                  >
                    {isReady ? (
                      <>
                        <CheckCircle2 className="h-3 w-3" /> VIDEO READY
                        {slot.localSizeKb ? ` (${slot.localSizeKb} KB)` : ''}
                      </>
                    ) : (
                      'POSTER FALLBACK'
                    )}
                  </span>
                  <span className="rounded-full bg-[#24211f]/85 px-2.5 py-1 font-mono text-[10px] text-stone-200">
                    {slot.asset.flowMode} • {slot.asset.recommendedDuration}
                  </span>
                </div>
              </div>

              <div className="flex flex-1 flex-col justify-between space-y-4 p-5">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-base font-extrabold text-[#24211f]">
                        {slot.asset.title}
                      </h2>
                      <p className="text-xs text-stone-500">{slot.asset.subtitle}</p>
                    </div>
                    <span className="shrink-0 rounded bg-stone-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-stone-700">
                      {slot.asset.filename}
                    </span>
                  </div>

                  <div className="rounded-xl border border-stone-200 bg-[#f6f4f1] p-3 text-xs">
                    <div className="mb-1 flex items-center justify-between">
                      <span className="font-mono text-[10px] font-bold uppercase text-stone-500">
                        Google Flow Prompt
                      </span>
                      <div className="flex items-center gap-2">
                        <a
                          href={slot.asset.poster}
                          download
                          className="inline-flex items-center gap-1 font-mono text-[10px] font-bold text-[#24211f] hover:text-[#e85d3f]"
                        >
                          <Download className="h-3 w-3" /> Reference Still
                        </a>
                        <button
                          type="button"
                          onClick={() => copyPrompt(slot)}
                          className="inline-flex items-center gap-1 rounded-md bg-[#24211f] px-2 py-1 font-mono text-[10px] font-bold text-[#f4d06f] hover:bg-stone-800"
                        >
                          <Copy className="h-3 w-3" /> Copy Prompt
                        </button>
                      </div>
                    </div>
                    <p className="leading-relaxed text-stone-700">{slot.asset.cliPrompt}</p>
                    <p className="mt-1.5 text-[11px] text-stone-500">
                      <strong>Negative:</strong> {slot.asset.negativePrompt}
                    </p>
                  </div>
                </div>

                {/* Action Row */}
                <div className="flex flex-wrap items-center gap-2 border-t border-stone-100 pt-3">
                  <label
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold text-white transition ${
                      isBusy
                        ? 'cursor-not-allowed bg-stone-400'
                        : 'bg-[#e85d3f] hover:bg-[#d14c30]'
                    }`}
                  >
                    <input
                      type="file"
                      accept="video/mp4"
                      className="hidden"
                      disabled={isBusy}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        handleUpload(slot.asset.id, f);
                      }}
                    />
                    <Upload className="h-3.5 w-3.5" />
                    {isBusy ? 'Processing...' : isReady ? 'Replace MP4' : 'Upload MP4'}
                  </label>

                  <button
                    type="button"
                    disabled={isBusy || !capabilities.geminiConfigured}
                    title={
                      capabilities.geminiConfigured
                        ? 'Generate via Gemini Omni 1.2 Flash'
                        : 'Set GEMINI_API_KEY in .env.local to enable API generation'
                    }
                    onClick={() => handleGenerateOmni(slot.asset.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-bold text-[#24211f] hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[#e85d3f]" />
                    Generate (Omni)
                  </button>

                  {isReady && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDelete(slot.asset.id)}
                      className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Revert to Poster
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
