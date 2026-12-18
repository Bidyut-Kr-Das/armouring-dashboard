"use server";

// The Marketing module's writes (MD mail 14-Dec-26, Developer Guide §7 endpoints as server actions). Guide §11 roles on
// the app's permissions (lib/access/roles.ts, no new role invented): registers, stage moves and bid proposals need
// "Edit tenders"; the bid decision needs "Approve"; the rules need "Edit settings". An error goes back to the page.
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { can, NO_PERMISSION, type Permission } from "@/lib/access/roles";
import { changed } from "@/lib/cached";
import { db } from "@/lib/db";
import { REGISTERS } from "@/lib/marketing/registers";
import { istToday } from "@/lib/marketing/rules";
import { issueQrReport, runQrCheck, saveRegister } from "@/lib/marketing/qr-write";
import { attachCertificate, createCertRequests, createEnquiryFromTender, decideBid, proposeBid, saveRules, transition } from "@/lib/marketing/write";
import { prismaDb, type Db } from "@/lib/tender/sql";

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
/** Where the form came from: only a Marketing page is taken (the value comes from the browser). */
// A page and, at most, its inner tab (?tab=), so a form sends the user back to the tab it was on.
const backOf = (f: FormData) => (/^\/marketing(\/[\w\-/]*)?(\?tab=[\w-]+)?$/.test(text(f, "back")) ? text(f, "back") : "/marketing");
const sep = (back: string) => (back.includes("?") ? "&" : "?");

async function run(back: string, permission: Permission, fn: (d: Db, actor: string, today: string) => Promise<string | void>) {
  let to = back;
  try {
    const user = (await auth())?.user;
    if (!user) throw new Error("Sign in required");
    if (!can(user, permission)) throw new Error(NO_PERMISSION(permission));
    to = (await fn(prismaDb(db), user.email ?? user.id ?? "unknown", istToday())) ?? back;
    changed();
  } catch (e) {
    if ((e as { code?: string })?.code === "42P01") redirect(`${back}${sep(back)}error=${encodeURIComponent("The marketing tables are not in this database yet.")}`);
    redirect(`${back}${sep(back)}error=${encodeURIComponent(e instanceof Error ? e.message : "Could not save")}`);
  }
  redirect(to);
}

/** One register's form: every field of the register is read (an unticked box is "no"). */
export async function saveRecordAction(f: FormData) {
  const reg = REGISTERS[text(f, "register")];
  const id = text(f, "id") || null;
  if (!reg || (id === null && reg.noCreate)) redirect("/marketing");
  await run(`/marketing/edit/${reg.key}/${id === null ? "new" : encodeURIComponent(id)}`, "edit.tender", async (d, actor, today) => {
    const values = Object.fromEntries(reg.fields.filter((x) => !x.syncOnly).map((x) => [x.name, f.get(x.name)]));
    const pk = await saveRegister(d, reg, id, values, actor, today);
    return reg.key === "tender" ? `/marketing/tenders/${pk}` : reg.parent && /^\d+$/.test(text(f, "tender_id")) ? `/marketing/tenders/${text(f, "tender_id")}` : reg.back;
  });
}

export async function transitionAction(f: FormData) {
  await run(backOf(f), "edit.tender", (d, actor, today) => transition(d, text(f, "id"), text(f, "to"), { note: text(f, "note"), mailId: text(f, "mailId"), contractRef: text(f, "contractRef") }, actor, today));
}

/** Guide §9: the bid-approved tender becomes an enquiry of the Enquiry desk ("edit.tender" also passes that desk's own rule). */
export async function createEnquiryAction(f: FormData) {
  const back = backOf(f);
  await run(back, "edit.tender", async (d, actor) => `${back}${sep(back)}ok=${encodeURIComponent(`Enquiry ${await createEnquiryFromTender(d, text(f, "id"), actor)} created`)}`);
}

export async function proposeBidAction(f: FormData) {
  await run(backOf(f), "edit.tender", (d, actor, today) => proposeBid(d, text(f, "id"), text(f, "proposal"), text(f, "reason"), actor, today));
}

export async function decideBidAction(f: FormData) {
  await run(backOf(f), "approve", (d, actor, today) => decideBid(d, text(f, "id"), text(f, "decision"), text(f, "note"), actor, today));
}

export async function attachCertificateAction(f: FormData) {
  await run(backOf(f), "edit.tender", (d, actor) => attachCertificate(d, text(f, "id"), text(f, "serial"), actor));
}

export async function createCertRequestsAction(f: FormData) {
  await run("/marketing/certificates", "edit.tender", async (d, actor) => `/marketing/certificates?ok=${encodeURIComponent(`${await createCertRequests(d, actor, text(f, "party"))} request line(s) added`)}`);
}

export async function saveRulesAction(f: FormData) {
  await run("/marketing/rules", "edit.settings", async (d, actor) => {
    await saveRules(d, Object.fromEntries([...f.entries()].filter(([k]) => !k.startsWith("$"))), actor);
    return "/marketing/rules?ok=Saved";
  });
}

/** Guide §7 POST …/qr/check: runs §5.2 on the tender's lines and says the fit and what is missing. */
export async function runQrCheckAction(f: FormData) {
  const back = backOf(f);
  await run(back, "edit.tender", async (d, actor, today) => {
    const { fit, missing } = await runQrCheck(d, text(f, "id"), actor, today);
    return `${back}${sep(back)}ok=${encodeURIComponent(`QR check done: ${fit}${missing.length ? `. Missing: ${missing.join(" | ")}` : ""}`.slice(0, 600))}`;
  });
}

export async function issueQrReportAction(f: FormData) {
  const back = backOf(f);
  await run(back, "edit.tender", async (d, actor) => `${back}${sep(back)}ok=${encodeURIComponent(`QR report no. ${await issueQrReport(d, text(f, "id"), actor)} issued`)}`);
}
