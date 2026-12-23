"use client";
import { ChevronLeft, ChevronRight, ExternalLink, FileText } from "lucide-react";
import { assetUrl } from "@/lib/api";
import { useState } from "react";
import { useAsset } from "@/lib/queries";
import { Plate } from "./plate";
import { Button, Skeleton } from "./ui";

/** Page-by-page viewer for an approved PDF asset, limited to the pages the server allows. */
export function PagesViewer({ asset, from, to, label }: { asset: string; from?: number; to?: number; label: string }) {
  const meta = useAsset(asset);
  const pages = (meta.data?.pages ?? []).filter((p) => (from === undefined || p >= from) && (to === undefined || p <= to));
  const [i, setI] = useState(0);
  if (meta.isPending) return <Skeleton className="h-96" />;
  if (meta.data?.delivery === "file" && meta.data.mime === "application/pdf")
    return (
      <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-rule-strong/60 bg-surface px-5 py-4">
        <FileText aria-hidden className="size-8 shrink-0 text-primary-ink" />
        <div className="min-w-0 flex-1 basis-52">
          <p className="font-bold">{label}</p>
          <p className="text-sm text-ink-muted tabular-nums">
            PDF · {meta.data.size < 1_000_000 ? `${Math.max(1, Math.round(meta.data.size / 1024))} KB` : `${(meta.data.size / 1_048_576).toFixed(1)} MB`} · opens in your browser&apos;s PDF viewer
          </p>
        </div>
        <a
          href={assetUrl(asset)}
          target="_blank"
          rel="noopener"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-on-primary hover:bg-primary-hover"
        >
          Open the PDF <ExternalLink aria-hidden className="size-4" />
          <span className="sr-only">(opens in a new tab)</span>
        </a>
      </div>
    );
  if (meta.data?.delivery !== "pages" || pages.length === 0)
    return <Plate asset={asset} alt={label} caption={label} />;
  const page = pages[Math.min(i, pages.length - 1)];
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <Button size="sm" disabled={i === 0} onClick={() => setI(i - 1)} aria-label="Previous page">
          <ChevronLeft aria-hidden className="size-4" />
        </Button>
        <span className="text-sm text-ink-muted tabular-nums" aria-live="polite">
          Page {i + 1} of {pages.length}
        </span>
        <Button size="sm" disabled={i >= pages.length - 1} onClick={() => setI(i + 1)} aria-label="Next page">
          <ChevronRight aria-hidden className="size-4" />
        </Button>
      </div>
      <Plate key={page} asset={asset} page={page} alt={`${label}, page ${i + 1}`} priority />
    </div>
  );
}
