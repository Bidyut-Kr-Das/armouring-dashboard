"use client";

import { useState } from "react";
import { Button, type ButtonVariant } from "./button";

/** File name from Content-Disposition (filename* first), else the fallback. */
export function fileNameOf(cd: string | null, fallback: string) {
  const star = /filename\*=UTF-8''([^;]+)/i.exec(cd ?? "")?.[1];
  if (star) return decodeURIComponent(star);
  return /filename="?([^";]+)"?/i.exec(cd ?? "")?.[1] ?? fallback;
}

/** Downloads a generated file (card PDF / ZIP): disabled while the server makes it, so it cannot be pressed again; saved under the server's file name. */
export function DownloadButton({ href, name, children, variant = "secondary", link, className }: { /** The link's look in place of plain underlined text. */ className?: string; href: string; name: string; children: React.ReactNode; variant?: ButtonVariant; link?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const go = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(href);
      if (!res.ok) throw new Error((await res.text()) || `Download failed (${res.status})`);
      const url = URL.createObjectURL(await res.blob());
      const a = Object.assign(document.createElement("a"), { href: url, download: fileNameOf(res.headers.get("Content-Disposition"), name) });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className="inline-flex items-center gap-2">
      {link ? (
        <button type="button" className={className ? `${className} disabled:opacity-50` : "text-label text-accent underline disabled:opacity-50"} disabled={busy} aria-busy={busy} onClick={go}>
          {busy ? "Making…" : children}
        </button>
      ) : (
        <Button type="button" variant={variant} loading={busy} disabled={busy} onClick={go}>
          {busy ? "Making…" : children}
        </Button>
      )}
      {error && (
        <span role="alert" className="text-label text-bad" title={error}>
          Failed – try again
        </span>
      )}
    </span>
  );
}
