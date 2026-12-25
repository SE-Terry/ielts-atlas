"use client";
import { Expand, ImageOff, Minus, Plus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { assetUrl } from "@/lib/api";
import { useAsset } from "@/lib/queries";
import { Button, Skeleton, cx } from "./ui";

/**
 * A bordered, captioned figure for any foreign visual: a Task 1 chart, a rendered
 * PDF page. Colour from source material lives only inside plates.
 */
export function Plate({
  asset,
  page,
  caption,
  alt,
  className,
  priority,
  size,
  tour,
}: {
  asset: string;
  page?: number | null;
  caption?: string;
  alt: string;
  className?: string;
  priority?: boolean;
  /** For reading rather than looking: 1 fills the width, more scrolls inside the plate. */
  size?: number;
  /** Name for the walkthrough. */
  tour?: string;
}) {
  const meta = useAsset(asset);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [zoom, setZoom] = useState(false);
  const rendered = meta.data?.delivery === "pages";
  const usablePage = rendered ? (page && meta.data?.pages.includes(page) ? page : null) : null;
  const isImage = meta.data?.mime.startsWith("image/") || rendered;
  const src = meta.data && isImage && (!rendered || usablePage) ? assetUrl(asset, usablePage) : null;
  const unavailable = meta.isError || failed || (meta.data && !src);

  return (
    <figure data-tour={tour} className={cx("rounded-md border border-rule-strong/60 bg-surface p-2", className)}>
      {unavailable ? (
        <div className="flex min-h-40 flex-col items-center justify-center gap-2 px-4 py-8 text-center text-sm text-ink-muted">
          <ImageOff aria-hidden className="size-6" />
          <p>
            This visual is not available. It may be restricted or missing from the server&apos;s storage, so it is not
            shown here.
          </p>
        </div>
      ) : (
        <div className="relative">
          {!loaded ? <Skeleton className="absolute inset-0 min-h-48" /> : null}
          {src ? (
            // biome-ignore lint/a11y/noNoninteractiveTabindex: an enlarged page is scrolled with the arrow keys
            <div className={size ? "max-h-[85dvh] overflow-auto" : undefined} {...(size && size > 1 ? { tabIndex: 0, role: "group", "aria-label": `${alt}, enlarged`, "data-scrolls": true } : {})}>
            <button
              type="button"
              onClick={() => setZoom(true)}
              style={size ? { width: `${size * 100}%` } : undefined}
              className="group relative block w-full cursor-zoom-in rounded-sm"
              aria-label={`Enlarge: ${alt}`}
            >
              {/* biome-ignore lint/performance/noImgElement: authenticated, already sized server renders */}
              <img
                src={src}
                alt={alt}
                loading={priority ? "eager" : "lazy"}
                decoding="async"
                onLoad={() => setLoaded(true)}
                onError={() => setFailed(true)}
                className={cx("mx-auto h-auto bg-white", size ? "w-full" : "max-h-[70vh] w-auto max-w-full", !loaded && "min-h-48 opacity-0")}
              />
              <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-sm bg-cover/85 px-2 py-1 text-xs font-bold text-on-cover opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                <Expand aria-hidden className="size-3.5" /> Enlarge
              </span>
            </button>
            </div>
          ) : (
            <Skeleton className="min-h-48" />
          )}
        </div>
      )}
      {caption ? <figcaption className="mt-2 px-1 text-xs text-ink-muted">{caption}</figcaption> : null}
      {zoom && src ? <Zoom src={src} alt={alt} onClose={() => setZoom(false)} /> : null}
    </figure>
  );
}

function Zoom({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-label={alt}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-cover/95 p-0 text-on-cover backdrop:bg-black/60"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between gap-2 px-3 py-2">
          <p className="truncate text-sm">{alt}</p>
          <div className="flex items-center gap-1">
            <Button size="sm" variant="quiet" className="text-on-cover hover:bg-cover-raised" aria-label="Zoom out" onClick={() => setScale((s) => Math.max(0.5, s - 0.25))}>
              <Minus aria-hidden className="size-4" />
            </Button>
            <span className="w-14 text-center text-sm tabular-nums">{Math.round(scale * 100)}%</span>
            <Button size="sm" variant="quiet" className="text-on-cover hover:bg-cover-raised" aria-label="Zoom in" onClick={() => setScale((s) => Math.min(4, s + 0.25))}>
              <Plus aria-hidden className="size-4" />
            </Button>
            <Button size="sm" variant="quiet" className="text-on-cover hover:bg-cover-raised" aria-label="Close" onClick={() => ref.current?.close()} autoFocus>
              <X aria-hidden className="size-5" />
            </Button>
          </div>
        </div>
        <div className="flex-1 overflow-auto p-4">
          {/* biome-ignore lint/performance/noImgElement: same authenticated render, enlarged */}
          <img src={src} alt={alt} style={{ width: `${scale * 100}%` }} className="mx-auto h-auto max-w-none bg-white" />
        </div>
      </div>
    </dialog>
  );
}
