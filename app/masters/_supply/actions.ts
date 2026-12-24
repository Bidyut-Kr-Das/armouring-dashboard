"use server";

import { auth } from "@/auth";
import { canWrite } from "@/lib/access/pages";
import { changed } from "@/lib/cached";
import { prisma } from "@/lib/tenderexec/prisma";
import { withLog } from "@/lib/tenderexec/activity-logger";
import { TENDER_DESK } from "@/lib/tenderexec/dal";
import { CLEAR_EDIT } from "@/lib/tables/defs-tender";
import { generateCertificate, rowsOfPartyRef, sendCertificateEmail, updateSupplyHistory } from "@/lib/tenderexec/supply-edit";
import { updatePerformanceCertificateField, updatePerformanceCertificatePartyName, type PerformanceCertificateField } from "@/lib/tenderexec/actions/performanceCertificates";
import { TenderAttachmentController } from "@/lib/tenderexec/controllers/tenderAttachmentController";
import { syncContractQuotationNumbers } from "@/lib/tenderexec/services/contractQuotationSyncService";
import { runIndexer } from "@/lib/tenderexec/services/supplyDocumentIndexer";

// Sales > Supply history and Masters > Performance history: the tender executive dashboard's edits (its components/v2/supply-history
// and performance-certificates), for whoever may change the tender desk or the page's own desk
// (a certificate's own check: lib/tenderexec/actions/performanceCertificates.ts).

const mayWrite = async () => {
  const user = (await auth())?.user;
  return canWrite(user, TENDER_DESK) || canWrite(user, "/sales");
};
const DENIED = "You can view this page, not change it.";
const message = (e: unknown) => (e as Error)?.message || (e as { error?: string })?.error || "Something went wrong. Try again.";

/** One cell of the supply history: item schedule, email (an added address reaches the party's other rows), contact no. */
export async function saveSupply(id: string, column: string, value: string): Promise<string | null> {
  if (!(await mayWrite())) return DENIED;
  try {
    await updateSupplyHistory({ id, field: column, value });
    changed();
    return null;
  } catch (e) {
    return message(e);
  }
}

/** The certificate of satisfactory performance for one party ref: made, saved to Drive, and returned for download. */
export async function makeSupplyCertificate(partyRefNo: string): Promise<{ error: string } | { fileName: string; driveUrl: string; pdf: string }> {
  if (!(await mayWrite())) return { error: DENIED };
  try {
    const r = await generateCertificate(await rowsOfPartyRef(partyRefNo));
    changed();
    return { fileName: r.fileName, driveUrl: r.driveUrl, pdf: r.pdfBuffer.toString("base64") };
  } catch (e) {
    return { error: message(e) };
  }
}

/** Mails the party ref's certificate (n8n): the first address of its rows is To, the rest Cc. */
export async function mailSupplyCertificate(partyRefNo: string): Promise<{ error: string } | { to: string; cc: string[] }> {
  if (!(await mayWrite())) return { error: DENIED };
  try {
    const r = await sendCertificateEmail({ partyRefNo });
    changed();
    return { to: r.to, cc: r.cc };
  } catch (e) {
    return { error: message(e) };
  }
}

export type BillFile = { fileId: string; filename: string; extension: string; size: number; lastModified: number };

/** The scanned documents of one sale bill (read access is the page's own). */
export async function supplyBillFiles(saleBillNumber: string): Promise<{ error: string } | { files: BillFile[] }> {
  if (!(await auth())?.user) return { error: "Sign in to see the documents." };
  try {
    const r = await TenderAttachmentController.getSupplyBillFiles(saleBillNumber, "Bearer signed-in-session");
    return { files: r.files.map(({ fileId, filename, extension, size, lastModified }) => ({ fileId, filename, extension, size, lastModified })) };
  } catch (e) {
    return { error: message(e) };
  }
}

const syncQuotations = withLog(syncContractQuotationNumbers, (stats) => ({
  action: "UPDATE" as const,
  tableName: "SupplyHistory",
  details: `Synced quotation numbers from contract register: ${stats.updated} records updated (${stats.totalContracts} contracts, ${stats.notFound} not found, ${stats.errors.length} errors)`,
}));

/** "Sync quotation no" of the source: quotation numbers from the contract register. */
export async function syncSupplyQuotations(): Promise<string> {
  if (!(await mayWrite())) return DENIED;
  try {
    const s = await syncQuotations();
    changed();
    return `Quotation numbers synced: ${s.updated} rows updated from ${s.totalContracts} contracts${s.errors.length ? `, ${s.errors.length} errors` : ""}.`;
  } catch (e) {
    return `Could not sync: ${message(e)}`;
  }
}

/** "Scan documents" of the source: index the sale bill folders into supply_docs. */
export async function scanSupplyDocuments(): Promise<string> {
  if (!(await mayWrite())) return DENIED;
  try {
    await runIndexer();
    changed();
    return "Documents scanned.";
  } catch (e) {
    return `Could not scan: ${message(e)}`;
  }
}

const PERF_FIELDS: Record<string, PerformanceCertificateField | "partyName"> = {
  party: "partyName", utilityOrClient: "utilityOrClient", utilityNames: "utilityNames", itemSchedule: "itemSchedule",
  useNotUse: "useNotUse", issueDate: "issueDate", signingDate: "signingDate", duplicateOf: "duplicateOfId",
};

/** One cell of Performance history (the source's editable columns). "Duplicate of" takes PERF-CERT-0012 or 12. */
export async function savePerformance(id: string, column: string, value: string): Promise<string | null> {
  const field = PERF_FIELDS[column];
  if (!field) return "This column cannot be changed.";
  let v: string | null = value.trim() === "" || value === CLEAR_EDIT ? null : value.trim();
  try {
    if (field === "duplicateOfId" && v !== null) {
      const serial = Number(v.replace(/^PERF-CERT-0*/i, ""));
      const original = Number.isInteger(serial) ? await prisma.performanceCertificate.findUnique({ where: { serial }, select: { id: true } }) : null;
      if (!original) return `No certificate ${v}.`;
      if (original.id === id) return "A certificate cannot be a duplicate of itself.";
      v = original.id;
    }
    if ((field === "issueDate" || field === "signingDate") && v !== null && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return "Type the date as YYYY-MM-DD.";
    if (field === "partyName") await updatePerformanceCertificatePartyName(id, v);
    else await updatePerformanceCertificateField(id, field, v);
    changed();
    return null;
  } catch (e) {
    return message(e);
  }
}
