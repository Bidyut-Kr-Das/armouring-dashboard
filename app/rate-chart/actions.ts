"use server";

import { auth } from "@/auth";
import { canWrite } from "@/lib/access/pages";
import { changed } from "@/lib/cached";
import { db } from "@/lib/db";
import { parseEdit } from "@/lib/logistics/delivery-edit";

const show = (v: unknown) => (v == null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v));

/**
 * One cell of the deliveries table (user, 16-Dec-26): the fields the transporter app let its users edit. Whoever may change the
 * Rate chart page (the Logistics role; the admin and developers always). An invoice / FO no we do not hold gets its bare row so
 * the FK holds; a transporter name gets its transporter. Each change is kept in delivery_changes. Returns an error or null.
 */
export async function saveDelivery(id: string, column: string, value: string): Promise<string | null> {
  const user = (await auth())?.user;
  if (!canWrite(user, "/rate-chart")) return "You may not change deliveries.";
  if (!/^\d+$/.test(id)) return "Unknown delivery.";
  const edit = parseEdit(column, value);
  if ("error" in edit) return edit.error;
  const key = BigInt(id);
  const before = await db.delivery.findUnique({ where: { id: key }, include: { transporter: true } });
  if (!before) return "This delivery is no longer there.";

  await db.$transaction(async (tx) => {
    let stored: string | number | Date | null = edit.value;
    if (edit.kind === "invoice" && edit.value) await tx.invoice.upsert({ where: { invoiceNo: String(edit.value) }, create: { invoiceNo: String(edit.value) }, update: {} });
    if (edit.kind === "fo" && edit.value) await tx.freightOrder.upsert({ where: { foNo: String(edit.value) }, create: { foNo: String(edit.value) }, update: {} });
    if (edit.kind === "transporter" && edit.value)
      stored = (await tx.transporter.upsert({ where: { name: String(edit.value) }, create: { name: String(edit.value) }, update: {} })).id;
    if (edit.kind === "date" && edit.value) stored = new Date(`${edit.value}T00:00:00Z`);
    await tx.delivery.update({ where: { id: key }, data: { [edit.field]: stored } });
    const old = edit.kind === "transporter" ? (before.transporter?.name ?? null) : show(before[edit.field as keyof typeof before]);
    await tx.deliveryChange.create({ data: { deliveryId: key, userId: user!.id, field: edit.field, oldValue: old, newValue: show(edit.value) } });
  });
  changed();
  return null;
}
