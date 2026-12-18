"use server";

import { auth } from "@/auth";
import { canWrite } from "@/lib/access/pages";
import { changed } from "@/lib/cached";
import { prisma } from "@/lib/tenderexec/prisma";
import { TENDER_DESK } from "@/lib/tenderexec/dal";
import { EMD_EDITABLE, sendEmdEmail, updateEmd, type EmdEditable } from "@/lib/tenderexec/emd-edit";
import { EMD_CLEAR } from "@/lib/tables/defs-tx-emd";

const mayWrite = async () => canWrite((await auth())?.user, TENDER_DESK);

/** One cell of the EMD tracker (the source's editable columns). Returns an error or null. */
export async function saveEmd(id: string, column: string, value: string): Promise<string | null> {
  if (!(await mayWrite())) return "You can view the tender desk, not change it.";
  if (!(EMD_EDITABLE as readonly string[]).includes(column)) return "This column cannot be changed.";
  try {
    await updateEmd(id, { [column as EmdEditable]: value === EMD_CLEAR ? null : value });
    changed();
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

/** The stored email draft of one EMD (shown on request, not with every row). */
export async function emdDraft(id: string): Promise<string | null> {
  if (!(await auth())?.user) return null;
  return (await prisma.emdMerged.findUnique({ where: { id }, select: { emailDraft: true } }))?.emailDraft ?? null;
}

/** The row's fields the draft mail is built from. */
export async function emdForMail(id: string) {
  if (!(await auth())?.user) return null;
  return prisma.emdMerged.findUnique({
    where: { id },
    select: { id: true, tenderNo: true, customerName: true, address: true, remarks: true, bgNo: true, bgDate: true, bankName: true, bgAmtLocal: true, bgAmtFc: true, expiryDate: true, claimDate: true, reason: true, contactEmailId: true },
  });
}

/** Confirm and send: the source's send-email route, as an action. */
export async function sendEmdMail(id: string, mail: { to: string; subject: string; html: string }): Promise<string | null> {
  if (!(await mayWrite())) return "You can view the tender desk, not change it.";
  try {
    await sendEmdEmail(id, { to: mail.to, subject: mail.subject, body: mail.html, html: mail.html });
    changed();
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}
