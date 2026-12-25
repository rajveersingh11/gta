'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Camera, Check, RefreshCw, X } from 'lucide-react';

interface LiveCameraModalProps {
  open: boolean;
  title: string;
  lrNumber: string;
  onCapture: (file: File) => void;
  onClose: () => void;
}

export function LiveCameraModal({
  open,
  title,
  lrNumber,
  onCapture,
  onClose,
}: LiveCameraModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(true);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [capturedFile, setCapturedFile] = useState<File | null>(null);

  function stopStream() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }

  useEffect(() => {
    if (!open) {
      stopStream();
      return;
    }

    let cancelled = false;
    async function startCamera() {
      try {
        if (
          typeof navigator === 'undefined' ||
          !navigator.mediaDevices ||
          !navigator.mediaDevices.getUserMedia
        ) {
          throw new Error(
            'Live camera requires HTTPS (or localhost) and a browser supporting camera capture.'
          );
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch (err) {
        if (!cancelled) {
          const msg =
            err instanceof Error
              ? err.message
              : 'Camera access was blocked. Allow camera permission in browser settings.';
          setError(msg);
        }
      } finally {
        if (!cancelled) setStarting(false);
      }
    }

    void startCamera();
    return () => {
      cancelled = true;
      stopStream();
    };
  }, [open]);

  if (!open) return null;

  function handleSnap() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    // Burn anti-fabrication live-capture strip onto pixels.
    const barHeight = Math.max(32, Math.round(canvas.height * 0.065));
    ctx.fillStyle = 'rgba(24, 22, 20, 0.82)';
    ctx.fillRect(0, canvas.height - barHeight, canvas.width, barHeight);

    const istStamp = new Date().toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    const fontSize = Math.max(13, Math.round(barHeight * 0.45));
    ctx.font = `bold ${fontSize}px monospace`;
    ctx.fillStyle = '#f4d06f';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      `LIVE IN-APP CAPTURE  |  ${lrNumber}  |  ${istStamp} IST`,
      12,
      canvas.height - barHeight / 2
    );

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `live_${Date.now()}.jpg`, {
          type: 'image/jpeg',
        });
        setCapturedFile(file);
        setPreviewUrl(URL.createObjectURL(blob));
      },
      'image/jpeg',
      0.9
    );
  }

  function handleRetake() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setCapturedFile(null);
  }

  function handleUsePhoto() {
    if (!capturedFile) return;
    const file = capturedFile;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    stopStream();
    onCapture(file);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Live In-App Camera"
      className="fixed inset-0 z-50 flex flex-col bg-black text-white"
    >
      <header className="flex items-center justify-between border-b border-stone-800 bg-[#181614] px-4 py-3">
        <div>
          <div className="font-mono text-[10px] font-bold uppercase text-[#f4d06f]">
            Live Camera Only (No Gallery)
          </div>
          <h2 className="text-sm font-extrabold">{title}</h2>
        </div>
        <button
          type="button"
          onClick={() => {
            if (previewUrl) URL.revokeObjectURL(previewUrl);
            stopStream();
            onClose();
          }}
          className="rounded-lg border border-stone-700 p-2 text-stone-300 hover:text-white"
          aria-label="Close camera"
        >
          <X className="h-4 w-4" />
        </button>
      </header>

      <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-black">
        {error ? (
          <div className="mx-5 max-w-sm rounded-2xl border border-rose-700 bg-rose-950/70 p-5 text-center text-xs text-rose-100">
            <AlertTriangle className="mx-auto mb-2 h-6 w-6 text-rose-400" />
            <div className="font-bold">Camera Access Required</div>
            <p className="mt-1.5 text-rose-200">{error}</p>
            <p className="mt-2 text-[11px] text-rose-300">
              Gallery uploads are disabled so photos cannot be fabricated. Enable camera
              permission for this site and tap Retry.
            </p>
          </div>
        ) : previewUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={previewUrl}
            alt="Captured preview"
            className="max-h-full max-w-full object-contain"
          />
        ) : (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="max-h-full max-w-full object-contain"
          />
        )}
        {starting && !error && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/60 text-xs font-bold text-[#f4d06f]">
            Starting rear camera...
          </div>
        )}
      </div>

      <footer className="border-t border-stone-800 bg-[#181614] px-4 py-4">
        {previewUrl ? (
          <div className="mx-auto flex max-w-md items-center justify-center gap-3">
            <button
              type="button"
              onClick={handleRetake}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-stone-600 bg-stone-800 py-3 text-xs font-extrabold text-white"
            >
              <RefreshCw className="h-4 w-4" /> Retake
            </button>
            <button
              type="button"
              onClick={handleUsePhoto}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-xs font-extrabold text-white"
            >
              <Check className="h-4 w-4" /> Use Photo
            </button>
          </div>
        ) : (
          <div className="mx-auto flex max-w-md items-center justify-center">
            <button
              type="button"
              disabled={starting || Boolean(error)}
              onClick={handleSnap}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#e85d3f] py-3.5 text-sm font-extrabold text-white disabled:opacity-40"
            >
              <Camera className="h-5 w-5" /> Capture Live Photo
            </button>
          </div>
        )}
      </footer>
    </div>
  );
}
