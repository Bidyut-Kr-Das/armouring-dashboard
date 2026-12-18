import "server-only";

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { prisma } from "@/lib/tenderexec/prisma";
import { withLog } from "@/lib/tenderexec/activity-logger";
import { generateCertificatePdf } from "@/lib/tenderexec/generate-offer-pdf";
import { uploadFileToDrive } from "@/lib/tenderexec/gdrive";
import { triggerCertificateEmailWebhook } from "@/lib/tenderexec/integrations/n8n";
import { DatabaseSupplyService } from "@/lib/tenderexec/services/databaseSupplyService";
import type { CertificateTemplateData } from "@/lib/tenderexec/app-types/certificate";

// Supply history writes and the certificate of satisfactory performance (the source's app/api/supply-history/{update,
// generate-certificate,send-certificate-email}), shared by app/api/tender-desk/supply-history/* and the Masters page's
// actions (app/masters/_supply/actions.ts).

const fail = (message: string, status: number) => Object.assign(new Error(message), { status });
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CERTIFICATE_FOLDER_ID = "1tbNdp-iwMeB9dO35xR35bGyuPmTLCfha";

export const SUPPLY_EDITABLE = ["email", "contactNo", "itemSchedule"] as const;
export type SupplyEditable = (typeof SUPPLY_EDITABLE)[number];

/** null = valid. */
export function validateSupplyField(field: string, value: string | null): string | null {
  const v = value == null ? "" : String(value).trim();
  if (field === "email") {
    if (v === "") return null;
    if (v.length > 1000) return "Too many emails (max 1000 chars)";
    const seen = new Set<string>();
    for (const p of v.split(",").map((s) => s.trim()).filter(Boolean)) {
      if (p.length > 254) return `Email too long: ${p.slice(0, 30)}`;
      if (!EMAIL_RE.test(p)) return `Invalid email: ${p}`;
      if (seen.has(p.toLowerCase())) return `Duplicate email: ${p}`;
      seen.add(p.toLowerCase());
    }
    return null;
  }
  if (field === "contactNo") {
    if (v === "") return null;
    if (v.length > 30) return "Contact number too long (max 30)";
    if (!/^[0-9+\-()\s]+$/.test(v)) return "Contact number may only contain digits, +, -, (), spaces";
    const digits = v.replace(/\D/g, "").length;
    return digits < 7 || digits > 15 ? "Contact number must be 7-15 digits" : null;
  }
  if (field === "itemSchedule") return v.length > 500 ? "Item Schedule too long (max 500)" : null;
  return "Unknown field";
}

type UpdateParams = { saleBillNumber?: string; itemCode?: string; field: string; value: string | null; id?: string };

async function runUpdateSupplyHistory({ saleBillNumber, itemCode, field, value, id }: UpdateParams) {
  if (!(SUPPLY_EDITABLE as readonly string[]).includes(field)) throw fail(`Field ${field} not allowed`, 400);
  const problem = validateSupplyField(field, value);
  if (problem) throw fail(problem, 400);
  const normalized = value == null || String(value).trim() === "" ? null : String(value).trim();

  let existing;
  if (id) existing = await prisma.supplyHistory.findUnique({ where: { id } });
  else {
    if (!saleBillNumber || !itemCode) throw fail("saleBillNumber and itemCode required", 400);
    existing = await prisma.supplyHistory.findUnique({ where: { saleBillNumber_itemCode: { saleBillNumber, itemCode } } });
  }
  if (!existing) throw fail("Record not found", 404);

  // Email: a removal applies to the edited row only; an added address is appended (never removed) to every row of the same party.
  if (field === "email" && existing.partyName?.trim()) {
    const partyName = existing.partyName;
    const candidates = normalized ? normalized.split(",").map((s) => s.trim()).filter(Boolean) : [];
    const original = (existing.email ?? "").toLowerCase();
    const added = candidates.filter((c) => !original.includes(c.toLowerCase()));
    const updates: { id: string; email: string | null }[] = [{ id: existing.id, email: normalized }];
    for (const row of await prisma.supplyHistory.findMany({ where: { partyName } })) {
      if (row.id === existing.id) continue;
      const current = (row.email ?? "").trim();
      const toAdd = added.filter((c) => !current.toLowerCase().includes(c.toLowerCase()));
      if (toAdd.length) updates.push({ id: row.id, email: current === "" ? toAdd.join(",") : `${current},${toAdd.join(",")}` });
    }
    await prisma.$transaction(updates.map((u) => prisma.supplyHistory.update({ where: { id: u.id }, data: { email: u.email } })));
    const rows = await prisma.supplyHistory.findMany({ where: { partyName } });
    const primary = rows.find((r) => r.id === existing.id) ?? existing;
    return {
      updated: primary, field, saleBillNumber: primary.saleBillNumber, itemCode: primary.itemCode, value: primary.email, previousValue: existing.email,
      updatedEmails: rows.map((r) => ({ saleBillNumber: r.saleBillNumber, itemCode: r.itemCode, partyRefNo: r.partyRefNo, email: r.email })),
      affectedCount: updates.length,
    };
  }
  const updated = await prisma.supplyHistory.update({ where: { id: existing.id }, data: { [field]: normalized } });
  return { updated, field, saleBillNumber: updated.saleBillNumber, itemCode: updated.itemCode, value: normalized, previousValue: existing[field as SupplyEditable], updatedEmails: null, affectedCount: 1 };
}

export const updateSupplyHistory = withLog(runUpdateSupplyHistory, (result) => ({
  action: "UPDATE" as const,
  tableName: "SupplyHistory",
  recordId: `${result.saleBillNumber}|${result.itemCode}`,
  details: `Updated ${result.field} on SupplyHistory ${result.saleBillNumber}|${result.itemCode}: "${result.previousValue ?? ""}" -> "${result.value ?? ""}"`,
}));

type CertRow = { partyRefNo?: string | null; partyRefDate?: string | null; partyName?: string | null; fy?: string | null; invoiceAmt?: number | null; itemName?: string | null; invoiceQty?: number | null; saleBillDate?: string | null };

export function certificateData(rows: CertRow[]): CertificateTemplateData {
  const first = rows[0];
  return {
    partyRefNo: first.partyRefNo ?? "",
    partyRefDate: first.partyRefDate ?? "",
    partyName: first.partyName ?? "",
    fy: first.fy ?? "",
    invoiceAmt: rows.reduce((sum, r) => sum + (r.invoiceAmt ?? 0), 0).toLocaleString("en-IN", { maximumFractionDigits: 2 }),
    items: rows.map((r) => ({ itemName: r.itemName ?? "", invoiceQty: r.invoiceQty ?? 0, saleBillDate: r.saleBillDate ?? "" })),
  };
}

const sanitizeFileName = (name: string) => name.replace(/[<>:"/\\|?*]/g, "_").slice(0, 50);

/** The certificate PDF for these supply rows (one party ref). */
async function renderCertificate(data: CertificateTemplateData): Promise<Buffer> {
  const template = fs.readFileSync(path.join(process.cwd(), "templates", "certificate_of_satisfactory_performance.hbs"), "utf-8");
  const tempPath = path.join(os.tmpdir(), `cert_${Date.now()}_${Math.random().toString(36).slice(2, 10)}.pdf`);
  const pdf = await generateCertificatePdf(template, data, { outputPath: tempPath });
  fs.rmSync(tempPath, { force: true });
  return pdf;
}

async function runGenerateCertificate(rows: CertRow[]) {
  if (!rows?.length) throw fail("No rows provided", 400);
  const data = certificateData(rows);
  const partyRefNo = data.partyRefNo || "NAN";
  const version = (await prisma.activityLog.count({ where: { referenceNo: partyRefNo, action: "GENERATE_CERTIFICATE_PDF" } })) + 1;
  const fileName = `Certificate_${partyRefNo}_${sanitizeFileName(data.partyName || "Unknown")}_v${version}.pdf`;
  const pdfBuffer = await renderCertificate(data);
  const drive = await uploadFileToDrive(fileName, "application/pdf", pdfBuffer.toString("base64"), CERTIFICATE_FOLDER_ID);
  try {
    await DatabaseSupplyService.persistCertificateForPartyRef(partyRefNo, drive.url, fileName);
  } catch (e) {
    console.warn("[generate-certificate] Failed to persist certificateUrl:", e);
  }
  return { partyRefNo, version, fileName, driveUrl: drive.url as string, pdfBuffer, data };
}

export const generateCertificate = withLog(runGenerateCertificate, (result) => ({
  action: "GENERATE_CERTIFICATE_PDF" as const,
  tableName: "SupplyHistory",
  referenceNo: result.partyRefNo,
  details: JSON.stringify({
    version: result.version, partyRefNo: result.data.partyRefNo, partyName: result.data.partyName, fy: result.data.fy,
    itemCount: result.data.items.length, invoiceAmt: result.data.invoiceAmt, driveUrl: result.driveUrl, fileName: result.fileName,
  }),
}));

/** Every supply row of one party ref (the certificate covers all of them, on any page). */
export const rowsOfPartyRef = (partyRefNo: string) => prisma.supplyHistory.findMany({ where: { partyRefNo: partyRefNo.trim() } });

const driveDownloadUrl = (url: string) => {
  const m = url.match(/\/file\/d\/([^/]+)/) || url.match(/[?&]id=([^&]+)/);
  return m ? `https://drive.google.com/uc?export=download&id=${m[1]}` : url;
};

async function fetchPdf(url: string): Promise<Buffer | null> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Drive fetch returned ${res.status}`);
  const ab = await res.arrayBuffer();
  if (ab.byteLength === 0) throw new Error("Empty file from Drive");
  const head = Buffer.from(ab.slice(0, 200)).toString("utf-8").toLowerCase();
  if (head.includes("<html") && head.includes("google")) throw new Error("Drive file not accessible (check sharing permissions)");
  return Buffer.from(ab);
}

async function runSendCertificateEmail({ partyRefNo }: { partyRefNo: string }) {
  const ref = partyRefNo?.trim();
  if (!ref) throw fail("partyRefNo is required", 400);
  const rows = await rowsOfPartyRef(ref);
  if (!rows.length) throw fail(`No SupplyHistory records found for partyRefNo ${ref}`, 404);

  // Distinct addresses over the ref's rows: the first is To, the rest Cc.
  const emails: string[] = [];
  for (const r of rows)
    for (const e of (r.email ?? "").split(/[,;]+/).map((s) => s.trim()).filter((s) => EMAIL_RE.test(s)))
      if (!emails.some((x) => x.toLowerCase() === e.toLowerCase())) emails.push(e);
  if (!emails.length) throw fail("No recipient email found for this party. Please add Email in the dashboard first.", 400);
  const [to, ...cc] = emails;

  const certRow = rows.find((r) => r.certificateUrl) ?? rows[0];
  const driveUrl = certRow.certificateUrl;
  if (!driveUrl) throw fail("Certificate not generated yet. Please generate the certificate first.", 400);
  const fileName = certRow.certificateFileName || `Certificate_${ref}.pdf`;

  // The stored Drive file, else the address as given, else made again here.
  let pdf: Buffer | null = await fetchPdf(driveDownloadUrl(driveUrl)).catch(() => fetchPdf(driveUrl).catch(() => null));
  pdf ??= await renderCertificate(certificateData(rows));

  const data = certificateData(rows);
  const result = await triggerCertificateEmailWebhook(
    { to, cc, partyRefNo: ref, partyName: data.partyName, fy: data.fy, invoiceAmt: data.invoiceAmt, fileName, driveUrl, itemCount: rows.length },
    pdf,
  );
  if (!result.success) throw fail(result.message || "Failed to send email via n8n", 502);

  let certificateSentDate: string | null = null;
  try {
    const sentAt = new Date();
    await prisma.supplyHistory.updateMany({ where: { partyRefNo: ref }, data: { certificateSentDate: sentAt } });
    certificateSentDate = sentAt.toISOString();
  } catch (e) {
    console.warn("[send-certificate-email] Failed to persist certificateSentDate:", e);
  }
  return { partyRefNo: ref, to, cc, fileName, driveUrl, certificateSentDate };
}

export const sendCertificateEmail = withLog(runSendCertificateEmail, (result) => ({
  action: "UPDATE" as const,
  tableName: "SupplyHistory",
  referenceNo: result.partyRefNo,
  details: `Certificate email sent for partyRefNo ${result.partyRefNo} to ${result.to} cc [${result.cc.join(", ")}] file ${result.fileName} at ${result.certificateSentDate ?? new Date().toISOString()}`,
}));
