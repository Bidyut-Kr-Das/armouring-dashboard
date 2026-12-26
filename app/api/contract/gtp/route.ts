import { after, connection } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { runAuto } from "@/lib/gtp/desk";
import { ownNameOf } from "@/lib/access/own-dockets";
import { decide, requestContractGtp } from "@/lib/tender/contract-gtp";
import { formulaOpens, NOT_YOURS } from "@/lib/tender/own";
import { prismaDb } from "@/lib/tender/sql";

// POST /api/contract/gtp { contract }: Generate on a Contract GTP row (Puja, 18-Dec-26; lib/tender/contract-gtp.ts). The run goes on after
// the response, as on the Enquiry desk; its progress is read from /api/gtp/auto?recordId=.
// POST { record, proposal, choice: "accept" | "reject" | null }: one change accepted, rejected or undone (app/contract/gtp-changes).
// A person kept to his own enquiries (lib/access/own-dockets.ts) has no contract desk.
export const maxDuration = 300;

export async function POST(request: Request) {
  await connection();
  const user = (await auth())?.user;
  if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });
  if (ownNameOf(user.email)) return Response.json({ error: "The contract desk is not open to your login." }, { status: 403 });
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const [column, value] = body.proposal != null ? ["gtpRecord", body.record] : ["contractNo", body.contract];
  if (!(await formulaOpens(prismaDb(db), user, "tq-contract-gtp", String(column), value))) return Response.json({ error: NOT_YOURS }, { status: 403 });
  try {
    if (body.proposal != null) {
      const choice = body.choice === "accept" || body.choice === "reject" ? body.choice : null;
      const r = await decide(prismaDb(db), user, String(body.record ?? ""), String(body.proposal), choice);
      return r.ok ? Response.json({ ok: true }) : Response.json({ error: r.error }, { status: r.status });
    }
    const r = await requestContractGtp(prismaDb(db), user, body.contract);
    if (!r.ok) return Response.json({ error: r.error }, { status: r.status });
    after(async () => {
      const { buildContractDraft } = await import("@/lib/gtp/auto/run");
      await runAuto(prismaDb(db), r.job, buildContractDraft as never);
    });
    return Response.json({ status: "GENERATING", note: r.note, recordId: r.job.recordId });
  } catch (error) {
    console.error("[ContractGtp]", error);
    return Response.json({ error: "The contract GTP could not be started." }, { status: 500 });
  }
}
