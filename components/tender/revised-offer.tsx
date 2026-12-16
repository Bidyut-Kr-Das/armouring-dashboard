"use client";
// Revised offer at today's RM rates (Puja, 16-Dec-26; lib/tender/target-offer.ts): make it, read the mail, approve and send. Admin only.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { approveRevisedOffer, makeRevisedOffer } from "@/app/quotation/costing/[docket]/actions";
import type { OfferView } from "@/lib/tender/target-offer";

const lakh = (n: number) => `Rs ${(n / 1e5).toLocaleString("en-IN", { maximumFractionDigits: 2 })} lakh`;

export function RevisedOffer({ docket, offer }: { docket: string; offer: OfferView | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"make" | "send" | null>(null);
  const [asking, setAsking] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const run = async (what: "make" | "send", fn: () => Promise<{ success: boolean; text: string }>) => {
    setBusy(what); setMsg(null);
    const r = await fn();
    setMsg({ ok: r.success, text: r.text });
    setBusy(null); setAsking(false); router.refresh();
  };
  const canSend = !!offer?.mail && offer.today && !offer.sentAt;
  return (
    <div className="grid gap-3">
      {offer && (
        <p className="text-body text-ink">
          Rev {offer.revision}: {lakh(offer.revised)} ex GST{offer.rateDate ? `, RM rates of ${offer.rateDate.split("-").reverse().join("-")}` : ""}{offer.offered ? `, against ${lakh(offer.offered)} in the costing sheet` : ""}.
          {offer.target ? ` Party's target: ${offer.target}.` : ""}
          {offer.sentAt ? ` Sent on ${offer.sentAt}.` : !offer.today ? " Made on an earlier day: make it again at today's rates before sending." : ""}
        </p>
      )}
      {offer?.problem && <p className="text-label text-critical">Cannot be sent: {offer.problem}.</p>}
      {offer?.mail && (
        <details className="rounded-sm border px-3 py-2">
          <summary className="cursor-pointer text-label text-ink-2">Mail to {offer.mail.to}{offer.mail.cc ? `, CC ${offer.mail.cc}` : ""}</summary>
          <p className="mt-2 text-label font-semibold text-ink">{offer.mail.subject}</p>
          <pre className="mt-2 whitespace-pre-wrap font-sans text-label text-ink">{offer.mail.body}</pre>
        </details>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button loading={busy === "make"} disabled={!!busy} onClick={() => run("make", () => makeRevisedOffer(docket))}>Revise at today&apos;s RM rates</Button>
        {canSend && !asking && <Button variant="primary" disabled={!!busy} onClick={() => setAsking(true)}>Approve and send</Button>}
        {canSend && asking && offer?.mail && (
          <>
            <span className="text-label text-ink">Send Rev {offer.revision} ({lakh(offer.revised)}) to {offer.mail.to}? Check it against any offer already mailed by hand.</span>
            <Button variant="primary" loading={busy === "send"} disabled={!!busy} onClick={() => run("send", () => approveRevisedOffer(docket, offer.revision))}>Yes, send</Button>
            <Button disabled={!!busy} onClick={() => setAsking(false)}>Cancel</Button>
          </>
        )}
        {msg && <span role={msg.ok ? "status" : "alert"} className={`text-label ${msg.ok ? "text-good" : "text-critical"}`}>{msg.text}</span>}
      </div>
    </div>
  );
}
