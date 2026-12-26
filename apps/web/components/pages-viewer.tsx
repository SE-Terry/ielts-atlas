"use client";
import { ExternalLink } from "lucide-react";
import { assetUrl } from "@/lib/api";
import { useAsset } from "@/lib/queries";
import { SourcePages } from "./source-pages";
import { Skeleton } from "./ui";

/**
 * An approved PDF of the Library: its pages as one sheet to scroll, limited to those the server allows. One that may be
 * opened whole keeps a link to the file, because the browser's own viewer can also search and copy its text.
 */
export function PagesViewer({ asset, from, to, label }: { asset: string; from?: number; to?: number; label: string }) {
  const meta = useAsset(asset);
  if (meta.isPending) return <Skeleton className="h-96" />;
  const pages = (meta.data?.pages ?? []).filter((p) => (from === undefined || p >= from) && (to === undefined || p <= to));
  const file = meta.data?.delivery === "file" && meta.data.mime === "application/pdf" ? meta.data : null;
  return (
    <div className="space-y-3">
      {pages.length || !file ? <SourcePages asset={asset} pages={pages} label={label} /> : null}
      {file ? (
        <p className="flex flex-wrap items-center gap-x-3 text-sm text-ink-muted tabular-nums">
          <a href={assetUrl(asset)} target="_blank" rel="noopener" className="tap inline-flex min-h-11 items-center gap-2 font-bold text-primary-ink underline underline-offset-4">
            Open the PDF <ExternalLink aria-hidden className="size-4" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
          {file.size < 1_000_000 ? `${Math.max(1, Math.round(file.size / 1024))} KB` : `${(file.size / 1_048_576).toFixed(1)} MB`} · to search or copy its text
        </p>
      ) : null}
    </div>
  );
}
