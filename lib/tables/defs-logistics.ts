import { Prisma } from "../generated/prisma/client.ts";
import type { SqlTableDef } from "./defs.ts";

// 0 Logistics (user, 16-Dec-26): the transporter delivery log (docs/delivery-log-merge-plan.md). One row per delivery;
// DI, invoice and FO come through their FK tables, so "ERP" says whether our side knows the invoice yet.
const sqlDef = (d: SqlTableDef) => d;

export const LOGISTICS_TABLES = {
  deliveries: sqlDef({
    name: "deliveries",
    title: "Deliveries",
    source: () => Prisma.sql`(
      SELECT d.id::text AS id, d.invoice_no AS "invoiceNo", to_char(d.invoice_date, 'YYYY-MM-DD') AS "invoiceDate",
             d.di_no AS "diNo", d.fo_no AS "foNo", coalesce(di.contract_no, i.contract_no) AS "contractNo", di.mc_no AS "mcNo",
             d.buyer_name AS buyer, d.item_name AS item, d.drums, tr.name AS transporter, d.truck_no AS "truckNo",
             d.driver_phone AS "driverPhone", d.lr_no AS "lrNo", d.to_place AS "toPlace",
             CASE d.status WHEN 'delivered' THEN 'Delivered' ELSE 'Pending' END AS status,
             to_char(d.vehicle_reached_on, 'YYYY-MM-DD') AS "reachedOn", to_char(d.delivered_on, 'YYYY-MM-DD') AS "deliveredOn",
             CASE WHEN d.invoice_no IS NULL THEN 'No invoice' WHEN i.seen_only THEN 'Not in ERP yet' ELSE 'Linked' END AS erp,
             d.remarks, d.delivery_remarks AS "deliveryRemarks", d.store_remarks AS "storeRemarks", d.store_other AS "storeOther"
      FROM public.deliveries d
      LEFT JOIN public.invoices i ON i.invoice_no = d.invoice_no
      LEFT JOIN public.dispatch_instructions di ON di.di_no = d.di_no
      LEFT JOIN public.transporters tr ON tr.id = d.transporter_id) t`,
    columns: [
      { key: "invoiceNo", label: "Invoice no", kind: "text", editText: true, copy: true },
      { key: "invoiceDate", label: "Invoice date", kind: "day", editText: true },
      { key: "diNo", label: "DI no", kind: "text", copy: true },
      { key: "foNo", label: "FO no", kind: "text", editText: true },
      { key: "contractNo", label: "Contract", kind: "text" },
      { key: "mcNo", label: "MC", kind: "text", hidden: true },
      { key: "buyer", label: "Buyer", kind: "text", editText: true },
      { key: "item", label: "Item", kind: "text", editText: true },
      { key: "drums", label: "Drums", kind: "number", editText: true, format: "int" },
      { key: "transporter", label: "Transporter", kind: "text", editText: true },
      { key: "truckNo", label: "Truck", kind: "text", editText: true },
      { key: "driverPhone", label: "Driver", kind: "text", editText: true, format: "phone" },
      { key: "lrNo", label: "LR no", kind: "text", editText: true },
      { key: "toPlace", label: "To", kind: "text", editText: true },
      { key: "status", label: "Status", kind: "text", edit: ["Pending", "Delivered"], tones: { Delivered: "good", Pending: "warning" } },
      { key: "reachedOn", label: "Vehicle reached", kind: "day", editText: true },
      { key: "deliveredOn", label: "Delivered on", kind: "day", editText: true },
      { key: "erp", label: "ERP", kind: "text", tones: { Linked: "good", "Not in ERP yet": "warning", "No invoice": "critical" } },
      { key: "remarks", label: "Remarks", kind: "text", editText: "multiline", hidden: true },
      { key: "deliveryRemarks", label: "Delivery remarks", kind: "text", editText: "multiline", hidden: true },
      { key: "storeRemarks", label: "Store remarks", kind: "text", editText: "multiline", hidden: true },
      { key: "storeOther", label: "Store other", kind: "text", editText: "multiline", hidden: true },
      { key: "id", label: "Row", kind: "time", hidden: true },
    ],
    defaultOrder: Prisma.sql`"invoiceDate" DESC NULLS LAST`,
    defaultSort: { key: "invoiceDate", dir: "desc" },
    tiebreak: Prisma.sql`"id" DESC`,
    defaultSize: 50,
    stats: [
      { label: "Deliveries", sql: Prisma.sql`count(*)`, filter: { key: "status", values: [] } },
      { label: "Pending", sql: Prisma.sql`count(*) FILTER (WHERE "status" = 'Pending')`, filter: { key: "status", values: ["Pending"] } },
      { label: "Delivered", sql: Prisma.sql`count(*) FILTER (WHERE "status" = 'Delivered')`, filter: { key: "status", values: ["Delivered"] } },
      { label: "Not in ERP yet", sql: Prisma.sql`count(*) FILTER (WHERE "erp" <> 'Linked')`, filter: { key: "erp", values: ["Not in ERP yet", "No invoice"] } },
    ],
  }),
};
