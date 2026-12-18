"use client";

import { Download, ExternalLink, Paperclip, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn, IconButton } from "@/components/table/ui";

export type AttachedFile = { name: string; href: string | null; note?: string };

/** A file the app serves (a Smartsheet attachment): shown in the window from our own server (&preview=1), never downloaded on a click. */
const ownPreview = (href: string) => (href.startsWith("/api/enquiry/attachment?") ? `${href}&preview=1` : undefined);
const driveId = (href: string) => href.match(/(?:drive|docs)\.google\.com\/.*?(?:\/d\/|[?&]id=)([A-Za-z0-9_-]{20,})/)?.[1];
const foot = "press inline-flex h-8 items-center gap-1.5 rounded-sm px-3 text-sm font-medium";

/**
 * A docket's attachments beside its number, as the GMD list (user, 16-Dec-26): a paperclip with the count; a click opens a window with
 * the file shown in it, Download and Open.
 * Google Drive files and the files the app serves (Smartsheet attachments) are shown inside the window (user, 18-Dec-26); Open shows the same in a new tab.
 * shortcut: a link to another site, and Sunilji's GTP files, still open outside. Give them a preview address when they must show here too.
 */
export function Attachments({ docket, files }: { docket: string; files: AttachedFile[] }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (open) ref.current?.showModal();
  }, [open]);
  if (!files.length) return null;
  const file = files[Math.min(at, files.length - 1)];
  const id = file.href ? driveId(file.href) : undefined;
  const own = file.href ? ownPreview(file.href) : undefined;
  const title = `Attachments of ${docket}`;
  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-label={`${title} (${files.length})`} title={title} onClick={() => setOpen(true)} className="press inline-flex items-center gap-1 rounded-full px-1 py-0.5 text-ink-2 hover:bg-hover">
        <Paperclip className="size-3.5" aria-hidden />
        <span className="rounded-full bg-accent-soft px-1.5 text-label font-semibold text-accent-ink">{files.length}</span>
      </button>
      {open && (
        // The dialog stands inside the row: a click in it must not open the docket.
        <dialog
          ref={ref}
          aria-label={title}
          onClose={() => setOpen(false)}
          onClick={(e) => {
            e.stopPropagation();
            if (e.target === e.currentTarget) ref.current?.close();
          }}
          className="m-auto h-[min(46rem,90dvh)] w-[min(60rem,94vw)] cursor-default whitespace-normal rounded-xl bg-surface p-0 text-md text-ink backdrop:bg-black/50"
        >
          <div className="flex h-full flex-col">
            <header className="flex shrink-0 items-start gap-2 border-b px-4 py-3">
              <Paperclip className="mt-1 size-4 text-ink-2" aria-hidden />
              <div className="min-w-0 flex-1">
                <h2 className="font-semibold">Attachments of {docket}</h2>
                <p className="text-label text-ink-2">{files.length} linked {files.length === 1 ? "file" : "files"}</p>
              </div>
              <IconButton label="Close" onClick={() => ref.current?.close()}>
                <X className="size-4" />
              </IconButton>
            </header>
            {files.length > 1 && (
              <div className="flex shrink-0 gap-1.5 overflow-x-auto border-b px-4 py-2">
                {files.map((f, i) => (
                  <button key={i} type="button" aria-pressed={f === file} onClick={() => setAt(i)} className={cn("press h-7 shrink-0 rounded-sm border px-2.5 text-xs font-medium", f === file ? "border-accent bg-accent-soft text-accent-ink" : "text-ink-2 hover:bg-hover")}>
                    {f.name}
                  </button>
                ))}
              </div>
            )}
            {id ? (
              <iframe key={id} title={file.name} src={`https://drive.google.com/file/d/${id}/preview`} className="min-h-0 w-full flex-1 border-0" />
            ) : own ? (
              <iframe key={own} title={file.name} src={own} className="min-h-0 w-full flex-1 border-0 bg-white" />
            ) : (
              <p className="grid min-h-0 flex-1 place-items-center p-6 text-center text-ink-2">{file.href ? "This file cannot be shown here. Open it to see it." : "This file is on the office file server and cannot be opened from here."}</p>
            )}
            <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium" title={file.name}>{file.name}</p>
                {file.note && <p className="text-label text-ink-2">{file.note}</p>}
              </div>
              {id && (
                <a href={`https://drive.google.com/uc?export=download&id=${id}`} target="_blank" rel="noopener noreferrer" className={cn(foot, "text-ink hover:bg-hover")}>
                  <Download className="size-3.5" aria-hidden /> Download
                </a>
              )}
              {own && file.href && (
                <a href={file.href} className={cn(foot, "text-ink hover:bg-hover")}>
                  <Download className="size-3.5" aria-hidden /> Download
                </a>
              )}
              {file.href && (
                <a href={own ?? file.href} target="_blank" rel="noopener noreferrer" className={cn(foot, "bg-accent-soft text-accent-ink")}>
                  <ExternalLink className="size-3.5" aria-hidden /> Open
                </a>
              )}
            </footer>
          </div>
        </dialog>
      )}
    </>
  );
}
