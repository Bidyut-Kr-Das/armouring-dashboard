"use client";

// "Run on the server": a vendor-search prompt run by the website itself (Claude + web search, /api/khg/ai-search), its
// answer shown here, and the earlier answers saved in 'App – Manager Runs'. MD only (it costs a paid AI run).
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ClipboardCopy, Globe, Loader2 } from "lucide-react";
import type { Run } from "@/lib/khg/apps/purchase-manager";
import { offTitle, useKhgPerms } from "../perms";

type Ask = { gpt: number } | { key: { at: string; run: string; step: string } };
type Answer = { ok: true; text: string; model: string; searches: number; saved: boolean; saveMessage: string } | { ok: false; message: string };

/** An answer as plain text with Copy (the tables are Markdown, ready to paste into the sheet). */
function AnswerBox({ text, head }: { text: string; head: string }) {
  const [msg, setMsg] = useState("");
  return (
    <div style={{ margin: "8px 0", padding: "8px 10px", borderRadius: 8, background: "#f0fdf4", borderLeft: "5px solid #1f8a4c" }}>
      <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <b>{head}</b>
        <button
          className="btn g"
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
              setMsg("Copied");
            } catch {
              setMsg("Select the text below and copy it");
            }
          }}
        >
          <ClipboardCopy aria-hidden size={14} style={{ verticalAlign: "-2px", marginRight: 4 }} />
          Copy answer
        </button>
        {msg && <span className="m">{msg}</span>}
      </div>
      <pre style={{ whiteSpace: "pre-wrap", fontFamily: "inherit", fontSize: 13, maxHeight: 420, overflow: "auto", margin: "6px 0 0", userSelect: "text", WebkitUserSelect: "text" }}>{text}</pre>
    </div>
  );
}

export function ServerSearch({ ask, results }: { ask: Ask; results: readonly Run[] }) {
  const perms = useKhgPerms();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [ans, setAns] = useState<Answer | null>(null);
  const run = async () => {
    setBusy(true);
    setAns(null);
    try {
      const r = await fetch("/api/khg/ai-search", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ actionId: crypto.randomUUID(), ...ask }) });
      const j = (await r.json().catch(() => null)) as Answer | null;
      setAns(j ?? { ok: false, message: "The search could not run just now – try again." });
      if (j?.ok) router.refresh();
    } catch {
      setAns({ ok: false, message: "The search could not run just now – try again." });
    }
    setBusy(false);
  };
  return (
    <div style={{ marginTop: 8 }}>
      <button className="btn" type="button" disabled={!perms.md || busy} title={offTitle(perms, true)} onClick={run}>
        {busy ? <Loader2 aria-hidden size={14} className="animate-spin" style={{ verticalAlign: "-2px", marginRight: 4 }} /> : <Globe aria-hidden size={14} style={{ verticalAlign: "-2px", marginRight: 4 }} />}
        {busy ? "Searching the web… (1–3 minutes)" : "Run search on the server"}
      </button>
      <span className="m" style={{ marginLeft: 8 }}>
        Claude searches the web and the answer shows here; it is saved for the manager to merge. Nothing is sent to any vendor.
      </span>
      {ans && !ans.ok && (
        <p className="m" role="status" style={{ color: "var(--bad)", fontWeight: 600 }}>
          {ans.message}
        </p>
      )}
      {ans && ans.ok && (
        <>
          <AnswerBox text={ans.text} head={`Answer (${ans.searches} web searches)`} />
          <p className="m" role="status">
            {ans.saveMessage}
          </p>
        </>
      )}
      {!ans &&
        results.slice(0, 1).map((r) => <AnswerBox key={r.at} text={r.action} head={`Last answer · ${r.at}${results.length > 1 ? ` · ${results.length - 1} earlier in Manager Runs` : ""}`} />)}
    </div>
  );
}
