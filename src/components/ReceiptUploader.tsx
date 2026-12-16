"use client";

// Mobile-first receipt picker: "Take photo" opens the rear camera on phones,
// "Choose from gallery" opens the photo library. The photo is compressed in the
// browser, then POSTed to /api/scan.

import { useEffect, useRef, useState } from "react";
import { Camera, ImageIcon, LoaderCircle, RotateCcw, ShieldCheck, TriangleAlert } from "lucide-react";
import { compressImage, formatBytes } from "@/lib/compress-image";
import type { ScanResponse, ScanSuccess } from "@/lib/receipt-schema";

type Status =
  | { kind: "idle" }
  | { kind: "compressing" }
  | { kind: "scanning"; sizeNote: string }
  | { kind: "error"; message: string }
  | { kind: "done"; sizeNote: string };

interface Props {
  onScanned: (result: ScanSuccess) => void;
}

export default function ReceiptUploader({ onScanned }: Props) {
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Free the preview image's memory when it changes or the component unmounts.
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const busy = status.kind === "compressing" || status.kind === "scanning";

  async function handleFile(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setStatus({ kind: "error", message: "Please choose a photo (JPEG, PNG, WebP or HEIC)." });
      return;
    }

    setPreviewUrl(URL.createObjectURL(file));
    setStatus({ kind: "compressing" });

    try {
      const compressed = await compressImage(file);
      const sizeNote = compressed.compressed
        ? `${formatBytes(compressed.originalBytes)} → ${formatBytes(compressed.compressedBytes)} (${compressed.width}×${compressed.height})`
        : `${formatBytes(compressed.originalBytes)} (sent as-is)`;
      setStatus({ kind: "scanning", sizeNote });

      const body = new FormData();
      body.append("image", compressed.file);
      const response = await fetch("/api/scan", { method: "POST", body });

      let data: ScanResponse;
      try {
        data = (await response.json()) as ScanResponse;
      } catch {
        throw new Error(`The server answered with HTTP ${response.status}. Check the terminal running npm run dev.`);
      }

      if (!data.ok) {
        setStatus({ kind: "error", message: data.error.message });
        return;
      }
      setStatus({ kind: "done", sizeNote });
      onScanned(data);
    } catch (error) {
      const message =
        error instanceof Error && error.message ? error.message : "Couldn't reach the server. Check your connection.";
      setStatus({ kind: "error", message });
    }
  }

  function reset() {
    setStatus({ kind: "idle" });
    setPreviewUrl(null);
  }

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-semibold text-gray-900">Scan a receipt</h2>
      <p className="mt-1 text-sm text-gray-600">Lay the bill flat, fill the frame, and avoid shadows.</p>

      {/* Hidden inputs; the big buttons below click them. */}
      <input
        ref={cameraInput}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          void handleFile(e.target.files?.[0]);
          e.target.value = ""; // allow picking the same file again
        }}
      />
      <input
        ref={galleryInput}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          void handleFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => cameraInput.current?.click()}
          className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 font-medium text-white transition hover:bg-emerald-700 disabled:opacity-50"
        >
          <Camera className="h-5 w-5" aria-hidden />
          Take photo
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => galleryInput.current?.click()}
          className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-gray-300 bg-white px-4 py-3 font-medium text-gray-800 transition hover:bg-gray-50 disabled:opacity-50"
        >
          <ImageIcon className="h-5 w-5" aria-hidden />
          Choose from gallery
        </button>
      </div>

      <p className="mt-3 flex items-center gap-1.5 text-xs text-gray-500">
        <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden />
        Your photo is read in memory and never stored.
      </p>

      {previewUrl && (
        <div className="mt-4 flex gap-4">
          {/* Plain <img>: it's a local blob: URL, which next/image can't optimise. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={previewUrl}
            alt="Selected receipt"
            className="h-28 w-20 shrink-0 rounded-lg border border-gray-200 object-cover"
          />
          <div className="min-w-0 flex-1 text-sm" aria-live="polite">
            {status.kind === "compressing" && <BusyLine text="Shrinking photo…" />}
            {status.kind === "scanning" && (
              <>
                <BusyLine text="Reading receipt with AI…" />
                <p className="mt-1 text-xs text-gray-500">{status.sizeNote}</p>
              </>
            )}
            {status.kind === "done" && (
              <>
                <p className="font-medium text-emerald-700">Receipt read.</p>
                <p className="mt-1 text-xs text-gray-500">{status.sizeNote}</p>
              </>
            )}
            {status.kind === "error" && (
              <div className="rounded-lg bg-red-50 p-3 text-red-800">
                <p className="flex items-start gap-1.5">
                  <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  {status.message}
                </p>
              </div>
            )}
            {(status.kind === "error" || status.kind === "done") && (
              <button
                type="button"
                onClick={reset}
                className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-gray-700 underline-offset-2 hover:underline"
              >
                <RotateCcw className="h-4 w-4" aria-hidden />
                Scan another
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function BusyLine({ text }: { text: string }) {
  return (
    <p className="flex items-center gap-2 font-medium text-gray-800">
      <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden />
      {text}
    </p>
  );
}