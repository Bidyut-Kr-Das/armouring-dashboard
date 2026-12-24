"use client";

// Purchase > Packing material > Drum (guide of 23-Dec-26): the tables of Orders to place, Order tracker and Receipts with
// their row buttons, and the side sheets a button opens (the page keeps its one table). Everything is checked again on
// the server (lib/drum-purchase/orders-write.ts); what is worked out here only helps the person filling the form.
import { Check, Copy, Image as ImageIcon, Plus, TriangleAlert } from "lucide-react";
import { useState, useTransition, type ReactNode } from "react";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import { Button } from "@/components/ui/button";
import { showDay } from "@/components/ui/calendar";
import { Checkbox, Field, Input, Select } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import type { RateRow, ToOrderRow, VendorInfo } from "@/lib/drum-purchase/orders-load";
import type { VendorRule } from "@/lib/drum-purchase/orders";
import { TO_FILL } from "@/lib/drum-purchase/settings";
import { shrinkPhoto } from "@/lib/photo-shrink";
import type { Row } from "@/lib/tables/shared";
import { Said } from "../../../[plant]/drum-purchase/_parts";
import { acceptExcess, addReceipt, cancelOrder, cancelReceipt, linkGrn, matchGrn, placeOrder, saveOrderRemark, setOrderVendor, setPoNo, setPromised, shortClose } from "./actions";

export type OrderDesk = { rows: ToOrderRow[]; vendors: VendorInfo[]; rates: RateRow[] };
/** An open order line, for the forms that pick one. */
export type LineChoice = { lineId: number; itemCode: string; label: string };

const q = (n: number) => String(Math.round(n * 1000) / 1000);
const PLANT = { kgp: "Kharagpur", dhulagori: "Poly Park" } as const;

/** One part of a sheet: a small title, then its fields. */
function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="text-label font-semibold text-ink">{title}</h3>
      {children}
    </section>
  );
}

/** A note that does not stop the save: amber, with its word. */
function Warn({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="flex items-start gap-2 text-label text-warning">
      <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

/** A draft message with its copy button (the app sends nothing). */
function Draft({ title, text }: { title: string; text: string }) {
  const [done, setDone] = useState(false);
  return (
    <Part title={title}>
      <pre className="whitespace-pre-wrap rounded-sm border border-line-2 bg-ground p-3 font-sans text-label text-ink">{text}</pre>
      <Button onClick={() => void navigator.clipboard.writeText(text).then(() => (setDone(true), setTimeout(() => setDone(false), 2000)), () => {})}>
        {done ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
        {done ? "Copied" : "Copy"}
      </Button>
    </Part>
  );
}

/** A small form inside a sheet or a row: one action that answers null or why it was refused. */
function useAct(after?: () => void) {
  const [error, setError] = useState<string | null>(null);
  const [pending, go] = useTransition();
  const run = (f: () => Promise<string | null>) =>
    go(async () => {
      const why = await f();
      setError(why);
      if (!why) after?.();
    });
  return { error, pending, run, setError };
}

// ---------------------------------------------------------------------------------------------------------------------
// Orders to place

/** The vendor's rule for an item at a plant: of the item code, else of its group. */
const ruleOf = (v: VendorInfo | undefined, r: { itemCode: string | null; kind: string; plant: string }): VendorRule | undefined =>
  v?.rules.find((x) => x.plant === r.plant && x.itemGroup === r.itemCode) ?? v?.rules.find((x) => x.plant === r.plant && x.itemGroup === r.kind);

export function ToOrderTable({ table, mayChange, desk }: { table: ServerDataTableProps; mayChange: boolean; desk: OrderDesk }) {
  const [row, setRow] = useState<ToOrderRow | null>(null);
  const [open, setOpen] = useState(false);
  const pick = (r: Row) => {
    const hit = desk.rows.find((x) => x.reqNo === Number(r.reqNo));
    if (!hit) return;
    setRow(hit);
    setOpen(true);
  };
  return (
    <>
      <ServerDataTable
        {...table}
        rowActions={
          mayChange
            ? {
                header: "",
                width: 150,
                first: true, // the table is wide and scrolls sideways: the row's button stays in sight
                cell: (r) =>
                  r.itemCode === "not matched" ? (
                    <span className="text-label text-ink-3">Item not matched</span>
                  ) : (
                    <Button variant="primary" onClick={() => pick(r)}>
                      Place order
                    </Button>
                  ),
              }
            : undefined
        }
      />
      <Sheet open={open} onClose={() => setOpen(false)} title={row ? `Place order · requisition ${row.reqNo}` : "Place order"} width="46rem">
        {row && <PlaceOrder key={row.reqNo} row={row} desk={desk} onClose={() => setOpen(false)} />}
      </Sheet>
    </>
  );
}

function PlaceOrder({ row, desk, onClose }: { row: ToOrderRow; desk: OrderDesk; onClose: () => void }) {
  const [vendor, setVendor] = useState(row.vendor ?? "");
  const [ticked, setTicked] = useState<number[]>([]);
  const [qty, setQty] = useState<Record<string, string>>({});
  const [rate, setRate] = useState<Record<string, string>>({});
  const [promisedOn, setPromisedOn] = useState("");
  const [remark, setRemark] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [placed, setPlaced] = useState<{ orderNo: string; vendorMessage: string; poRequest: string } | null>(null);
  const [pending, go] = useTransition();
  const close = useAct(onClose);
  const [why, setWhy] = useState("");

  const v = desk.vendors.find((x) => x.name === vendor);
  const lastOf = (name: string, code: string | null) => desk.rates.find((x) => x.vendor === name && x.itemCode === code && x.plant === row.plant)?.rate ?? null;
  // Vendors of this item at this plant first, by the master's priority; the rest can still be picked.
  const vendors = [...desk.vendors].sort((a, b) => (ruleOf(a, row)?.priority ?? 99) - (ruleOf(b, row)?.priority ?? 99) || a.name.localeCompare(b.name));
  const vendorLabel = (x: VendorInfo) => {
    const r = ruleOf(x, row);
    const last = lastOf(x.name, row.itemCode);
    return [x.name + (x.name === row.vendor ? " (suggested)" : ""), r ? r.speed : "not in the master for this item", r?.moq ? `minimum ${q(r.moq)} ${r.moqUnit ?? row.unit}` : null, last !== null ? `last Rs ${q(last)}` : null].filter(Boolean).join(" · ");
  };
  // Other requisitions of the plant this vendor supplies: ticked, they go on the same order.
  const others = desk.rows.filter((r) => r.reqNo !== row.reqNo && r.plant === row.plant && r.itemCode && !!ruleOf(v, r));
  const included = [row, ...others.filter((r) => ticked.includes(r.reqNo))];
  const items = [...new Set(included.map((r) => r.itemCode!))].map((code) => {
    const rs = included.filter((r) => r.itemCode === code);
    const need = rs.reduce((a, r) => a + r.toOrder, 0);
    const last = lastOf(vendor, code);
    return { code, name: rs[0].item, unit: rs[0].unit, kind: rs[0].kind, need, tol: Math.max(...rs.map((r) => r.tol)), qty: qty[code] ?? q(need), rate: rate[code] ?? (last === null ? "" : q(last)), lastRate: rs[0].lastRate };
  });

  // What to know before saving; none of it stops the order.
  const warnings: string[] = [];
  const total = new Map<string, { qty: number; min: number }>();
  for (const it of items) {
    const r = ruleOf(v, { itemCode: it.code, kind: it.kind, plant: row.plant });
    if (!r?.moq) continue;
    const unit = r.moqUnit ?? it.unit;
    const was = total.get(unit) ?? { qty: 0, min: 0 };
    total.set(unit, { qty: was.qty + (Number(it.qty) || 0), min: Math.max(was.min, r.moq) });
  }
  for (const [unit, t] of total) if (t.qty < t.min) warnings.push(`${q(t.min - t.qty)} ${unit} short of ${vendor}'s minimum order of ${q(t.min)} ${unit}.${others.some((r) => !ticked.includes(r.reqNo)) ? " Other open requisitions of this vendor can be ticked above." : ""}`);
  if (promisedOn) for (const r of included) if (r.needBy && promisedOn > r.needBy) warnings.push(`Promised after requisition ${r.reqNo} is needed (${showDay(r.needBy)}).`);
  for (const it of items) {
    const n = Number(it.rate);
    if (it.rate !== "" && it.lastRate && n > it.lastRate * 1.05) warnings.push(`${it.name}: Rs ${q(n)} is ${Math.round((n / it.lastRate - 1) * 100)}% above the last rate (Rs ${q(it.lastRate)}).`);
    if ((Number(it.qty) || 0) > it.need + it.tol) warnings.push(`${it.name}: ${q(Number(it.qty) - it.need)} ${it.unit} more than the requisitions need. Say why in the remark.`);
  }

  const save = () =>
    go(async () => {
      const r = await placeOrder({ plant: row.plant, vendor, promisedOn, remark, reqs: included.map((x) => ({ reqNo: x.reqNo, seen: x.toOrder })), items: items.map((it) => ({ itemCode: it.code, qty: Number(it.qty), rate: it.rate === "" ? null : Number(it.rate) })) });
      if ("error" in r) return setError(r.error);
      setPlaced(r);
    });

  if (placed)
    return (
      <>
        <p role="status" className="text-label text-good">
          Order {placed.orderNo} is saved. It waits for its PO number in Order tracker.
        </p>
        <Draft title={`Message to ${vendor}`} text={placed.vendorMessage} />
        <Draft title="PO request" text={placed.poRequest} />
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      </>
    );

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <p className="num text-label text-ink-2">
        {row.item} · {q(row.toOrder)} {row.unit} to order of {q(row.qty)} · {PLANT[row.plant]} · {row.needBy ? `needed by ${showDay(row.needBy)}` : "no needed-by date"} · requested by {row.requester}
      </p>
      <Part title="Vendor">
        <Field label="Order from">
          <Select value={vendor} onChange={(e) => (setVendor(e.target.value), setTicked([]), setRate({}), setError(null))} className="w-full" required>
            {!vendor && <option value="">Pick a vendor</option>}
            {vendors.map((x) => (
              <option key={x.name} value={x.name}>
                {vendorLabel(x)}
              </option>
            ))}
          </Select>
        </Field>
        {row.vendorNote && row.vendor === vendor && <p className="text-caption text-ink-2">Suggested by the master: {row.vendorNote}.</p>}
      </Part>
      {others.length > 0 && (
        <Part title="Other requisitions on this order">
          <div className="flex flex-col">
            {others.map((r) => (
              <Checkbox
                key={r.reqNo}
                checked={ticked.includes(r.reqNo)}
                onChange={(e) => (setTicked((t) => (e.target.checked ? [...t, r.reqNo] : t.filter((x) => x !== r.reqNo))), setQty({}), setError(null))}
                label={
                  <span className="num">
                    {r.reqNo} · {r.item} · {q(r.toOrder)} {r.unit} to order{r.needBy ? ` · needed by ${showDay(r.needBy)}` : ""}
                  </span>
                }
              />
            ))}
          </div>
        </Part>
      )}
      <Part title="Items">
        {items.map((it) => (
          <div key={it.code} className="grid grid-cols-[1fr_8rem_8rem] items-end gap-3">
            <p className="pb-2 text-label text-ink">
              {it.name}
              <span className="num block text-caption text-ink-2">
                {q(it.need)} {it.unit} to order
              </span>
            </p>
            <Field label={`Quantity (${it.unit})`}>
              <Input type="number" min="0" step="any" required value={it.qty} onChange={(e) => (setQty((x) => ({ ...x, [it.code]: e.target.value })), setError(null))} className="num" />
            </Field>
            <Field label="Rate (Rs)">
              <Input type="number" min="0" step="any" value={it.rate} onChange={(e) => (setRate((x) => ({ ...x, [it.code]: e.target.value })), setError(null))} placeholder="to confirm" className="num" />
            </Field>
          </div>
        ))}
      </Part>
      <Part title="Delivery">
        <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
          <Field label="Promised date">
            <Input type="date" value={promisedOn} onChange={(e) => (setPromisedOn(e.target.value), setError(null))} />
          </Field>
          <Field label="Remark">
            <Input value={remark} onChange={(e) => (setRemark(e.target.value), setError(null))} maxLength={500} />
          </Field>
        </div>
      </Part>
      {warnings.length > 0 && (
        <div className="space-y-1.5">
          {warnings.map((w) => (
            <Warn key={w}>{w}</Warn>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" loading={pending} disabled={!vendor}>
          Save order
        </Button>
        <Said error={error} />
      </div>
      <div className="space-y-3 border-t border-line-2 pt-5">
        <h3 className="text-label font-semibold text-ink">Not ordering the rest</h3>
        <div className="grid items-end gap-3 sm:grid-cols-[1fr_auto]">
          <Field label={`Reason to close requisition ${row.reqNo} short`}>
            <Input value={why} onChange={(e) => (setWhy(e.target.value), close.setError(null))} maxLength={500} />
          </Field>
          <Button loading={close.pending} onClick={() => close.run(() => shortClose(row.reqNo, why))}>
            Close short
          </Button>
        </div>
        <Said error={close.error} />
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Order tracker

type OrderRow = { orderId: number; orderNo: string; vendor: string; poNo: string; promised: string };

/** The order lines of one tab. `closed`: the Completed tab, nothing to change. `vendors`: the master's vendors, for an opening order whose vendor is still to fill. */
export function OrderTable({ table, mayChange, closed, vendors = [] }: { table: ServerDataTableProps; mayChange: boolean; closed?: boolean; vendors?: string[] }) {
  const [order, setOrder] = useState<OrderRow | null>(null);
  const [open, setOpen] = useState(false);
  const can = mayChange && !closed;
  return (
    <>
      <ServerDataTable
        {...table}
        edit={can ? { key: "id", save: saveOrderRemark } : undefined}
        rowActions={
          can
            ? {
                header: "",
                width: 150,
                first: true,
                cell: (r) => (
                  <Button
                    variant={r.poNo ? "secondary" : "primary"}
                    onClick={() => (setOrder({ orderId: Number(r.orderId), orderNo: String(r.orderNo), vendor: String(r.vendor), poNo: String(r.poNo ?? ""), promised: String(r.promised ?? "") }), setOpen(true))}
                  >
                    {r.poNo ? "Change" : "Enter PO no."}
                  </Button>
                ),
              }
            : undefined
        }
      />
      <Sheet open={open} onClose={() => setOpen(false)} title={order ? `Order ${order.orderNo} · ${order.vendor}` : "Order"} width="32rem">
        {order && <OrderForm key={order.orderId} order={order} vendors={vendors} onClose={() => setOpen(false)} />}
      </Sheet>
    </>
  );
}

function OrderForm({ order, vendors, onClose }: { order: OrderRow; vendors: string[]; onClose: () => void }) {
  const toFill = order.vendor === TO_FILL;
  const [vendor, setVendor] = useState("");
  const who = useAct(onClose);
  const [poNo, setPo] = useState(order.poNo);
  const [promised, setDay] = useState(order.promised);
  const [reason, setReason] = useState("");
  const [warning, setWarning] = useState<string | null>(null);
  const po = useAct();
  const day = useAct(onClose);
  const cancel = useAct(onClose);
  return (
    <>
      {toFill && (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            who.run(() => setOrderVendor(order.orderId, vendor));
          }}
        >
          <Field label="Vendor this order was placed with">
            <Select value={vendor} onChange={(e) => (setVendor(e.target.value), who.setError(null))} className="w-full" required>
              <option value="">Pick the vendor</option>
              {vendors.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
          <p className="text-caption text-ink-2">This order was placed before the move to the app; the sheet does not say with whom.</p>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="primary" loading={who.pending}>
              Save vendor
            </Button>
            <Said error={who.error} />
          </div>
        </form>
      )}
      <form
        className={toFill ? "space-y-3 border-t border-line-2 pt-5" : "space-y-3"}
        onSubmit={(e) => {
          e.preventDefault();
          po.run(async () => {
            const r = await setPoNo(order.orderId, poNo);
            if ("error" in r) return r.error;
            setWarning(r.warning);
            if (!r.warning) onClose();
            return null;
          });
        }}
      >
        <Field label="PO number raised in ERP">
          <Input value={poNo} onChange={(e) => (setPo(e.target.value), po.setError(null), setWarning(null))} required maxLength={40} placeholder="e.g. PF26Y-1234" autoFocus={!order.poNo} />
        </Field>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="primary" loading={po.pending}>
            {order.poNo ? "Change PO no." : "Save PO no."}
          </Button>
          <Said error={po.error} />
        </div>
        {warning && <Warn>Saved. {warning}</Warn>}
      </form>
      <form
        className="space-y-3 border-t border-line-2 pt-5"
        onSubmit={(e) => {
          e.preventDefault();
          day.run(() => setPromised(order.orderId, promised));
        }}
      >
        <Field label="Promised date">
          <Input type="date" value={promised} onChange={(e) => (setDay(e.target.value), day.setError(null))} />
        </Field>
        <p className="text-caption text-ink-2">The earlier date stays in the change log.</p>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" loading={day.pending}>
            Change promised date
          </Button>
          <Said error={day.error} />
        </div>
      </form>
      <form
        className="space-y-3 border-t border-line-2 pt-5"
        onSubmit={(e) => {
          e.preventDefault();
          cancel.run(() => cancelOrder(order.orderId, reason));
        }}
      >
        <Field label="Reason to cancel the order">
          <Input value={reason} onChange={(e) => (setReason(e.target.value), cancel.setError(null))} maxLength={500} />
        </Field>
        <p className="text-caption text-ink-2">Only while nothing of it has come. Its requisitions go back to Orders to place.</p>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" loading={cancel.pending}>
            Cancel order
          </Button>
          <Said error={cancel.error} />
        </div>
      </form>
    </>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Receipts

/** A row's one button that answers null or why it was refused. */
function RowAct({ label, act, primary }: { label: string; act: () => Promise<string | null>; primary?: boolean }) {
  const x = useAct();
  return (
    <span className="flex flex-col gap-1">
      <span>
        <Button variant={primary ? "primary" : "secondary"} loading={x.pending} onClick={() => x.run(act)}>
          {label}
        </Button>
      </span>
      <Said error={x.error} />
    </span>
  );
}

/** The arrivals typed in: the invoice photo opens through the app; an entry with no GRN yet can be taken out. */
export function ReceiptsTable({ table, mayChange }: { table: ServerDataTableProps; mayChange: boolean }) {
  return (
    <ServerDataTable
      {...table}
      cells={{
        photo: (r) =>
          r.photo ? (
            <a href={`/api/purchase/drum/invoice?id=${String(r.photo)}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-primary hover:underline">
              <ImageIcon className="size-3.5" aria-hidden />
              Open
            </a>
          ) : null,
      }}
      rowActions={mayChange ? { header: "", width: 150, cell: (r) => (r.state === "GRN awaited" ? <RowAct label="Cancel entry" act={() => cancelReceipt(Number(r.id))} /> : null) } : undefined}
    />
  );
}

/** "Material arrived": the page's button and its sheet. */
export function ArrivedButton({ lines, today }: { lines: LineChoice[]; today: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}>
        <Plus className="size-3.5" aria-hidden />
        Material arrived
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Material arrived" width="36rem">
        {open && <ArrivedForm lines={lines} today={today} onClose={() => setOpen(false)} />}
      </Sheet>
    </>
  );
}

function ArrivedForm({ lines, today, onClose }: { lines: LineChoice[]; today: string; onClose: () => void }) {
  const [find, setFind] = useState("");
  const [lineId, setLineId] = useState("");
  const [qty, setQty] = useState("");
  const [arrivedOn, setArrivedOn] = useState(today);
  const [invoiceNo, setInvoiceNo] = useState("");
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const x = useAct(onClose);
  const shown = lines.filter((l) => String(l.lineId) === lineId || l.label.toLowerCase().includes(find.trim().toLowerCase()));
  const save = () =>
    x.run(async () => {
      let photoPath: string | null = null;
      if (photo) {
        // The photo is made smaller here, then put in Google Drive by the app (a server route takes 4.5 MB at most).
        try {
          const body = new FormData();
          body.set("photo", await shrinkPhoto(photo), "invoice");
          body.set("ref", lines.find((l) => String(l.lineId) === lineId)?.label ?? "");
          const res = await fetch("/api/purchase/drum/invoice", { method: "POST", body });
          const r = (await res.json().catch(() => null)) as { photo?: string; error?: string } | null;
          if (!res.ok || !r?.photo) return r?.error ?? "The photo could not be uploaded.";
          photoPath = r.photo;
        } catch (e) {
          return (e as Error).message || "The photo could not be uploaded.";
        }
      }
      return addReceipt({ lineId: Number(lineId), qty: Number(qty), arrivedOn, invoiceNo, photoPath, note });
    });
  if (!lines.length) return <p className="text-label text-ink-2">No order is open. An arrival is entered on an order: place the order first (Orders to place).</p>;
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <Field label="Find the order by PO no. or vendor">
        <Input value={find} onChange={(e) => setFind(e.target.value)} placeholder="PO no., vendor or item" />
      </Field>
      <Field label="Order line">
        <Select value={lineId} onChange={(e) => (setLineId(e.target.value), x.setError(null))} className="w-full" required>
          <option value="">{shown.length ? "Pick the order line" : "No open order matches"}</option>
          {shown.map((l) => (
            <option key={l.lineId} value={l.lineId}>
              {l.label}
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Quantity">
          <Input type="number" min="0" step="any" required value={qty} onChange={(e) => (setQty(e.target.value), x.setError(null))} className="num" />
        </Field>
        <Field label="Arrived on">
          <Input type="date" required max={today} value={arrivedOn} onChange={(e) => (setArrivedOn(e.target.value), x.setError(null))} />
        </Field>
      </div>
      <Field label="Invoice no.">
        <Input value={invoiceNo} onChange={(e) => setInvoiceNo(e.target.value)} maxLength={60} />
      </Field>
      <Field label="Invoice photo (JPEG, PNG or WebP; kept in Google Drive)">
        <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} className="text-label text-ink file:mr-3 file:h-9 file:rounded-control file:border file:border-line file:bg-surface file:px-3.5 file:text-label file:font-medium file:text-ink" />
      </Field>
      <Field label="Note">
        <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
      </Field>
      <p className="text-caption text-ink-2">The quantity counts at once on the order. When the ERP GRN comes it is matched to this entry, and the GRN quantity counts instead.</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" loading={x.pending}>
          Save arrival
        </Button>
        <Said error={x.error} />
      </div>
    </form>
  );
}

type Grn = { vrNo: string; slNo: string; qty: string; day: string };
const grnsOf = (r: Row): Grn[] =>
  String(r.grns ?? "")
    .split("\n")
    .filter(Boolean)
    .map((l) => l.split("|"))
    .map(([vrNo, slNo, qty, day]) => ({ vrNo, slNo, qty, day }));

/** What needs a person, with the row's way out: match a GRN, cancel the entry, link a GRN to an order, accept an excess. */
export function CheckTable({ table, mayChange, lines }: { table: ServerDataTableProps; mayChange: boolean; lines: LineChoice[] }) {
  const [grn, setGrn] = useState<(Grn & { itemCode: string }) | null>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <ServerDataTable
        {...table}
        rowActions={
          mayChange
            ? {
                header: "",
                width: 300,
                first: true,
                cell: (r) => {
                  const gs = grnsOf(r);
                  if (r.reason === "Quantity differs" && gs[0]) return <RowAct primary label={`Accept GRN ${gs[0].qty}`} act={() => matchGrn(Number(r.receiptId), gs[0].vrNo, gs[0].slNo)} />;
                  if (r.reason === "Arrival without GRN") return <MatchOrCancel receiptId={Number(r.receiptId)} grns={gs} />;
                  if (r.reason === "GRN without order" && gs[0])
                    return (
                      <Button variant="primary" onClick={() => (setGrn({ ...gs[0], itemCode: String(r.itemCode) }), setOpen(true))}>
                        Link to an order
                      </Button>
                    );
                  if (r.reason === "Excess received") return <AcceptExcess lineId={Number(r.lineId)} />;
                  return null;
                },
              }
            : undefined
        }
      />
      <Sheet open={open} onClose={() => setOpen(false)} title={grn ? `Link GRN ${grn.vrNo} to an order` : "Link to an order"} width="36rem">
        {grn && <LinkForm key={`${grn.vrNo}|${grn.slNo}`} grn={grn} lines={lines.filter((l) => l.itemCode === grn.itemCode)} onClose={() => setOpen(false)} />}
      </Sheet>
    </>
  );
}

function MatchOrCancel({ receiptId, grns }: { receiptId: number; grns: Grn[] }) {
  const [pick, setPick] = useState("");
  const x = useAct();
  const g = grns.find((y) => `${y.vrNo}|${y.slNo}` === pick);
  return (
    <span className="flex flex-col gap-1">
      {grns.length > 0 && (
        <Select value={pick} onChange={(e) => (setPick(e.target.value), x.setError(null))} aria-label="GRN line to match" className="w-full">
          <option value="">Pick the GRN</option>
          {grns.map((y) => (
            <option key={`${y.vrNo}|${y.slNo}`} value={`${y.vrNo}|${y.slNo}`}>
              {y.vrNo} · {y.qty} · {showDay(y.day)}
            </option>
          ))}
        </Select>
      )}
      <span className="flex items-center gap-2">
        {grns.length > 0 && (
          <Button variant="primary" disabled={!g || x.pending} onClick={() => g && x.run(() => matchGrn(receiptId, g.vrNo, g.slNo))}>
            Match GRN
          </Button>
        )}
        <Button loading={x.pending} onClick={() => x.run(() => cancelReceipt(receiptId))}>
          Cancel entry
        </Button>
      </span>
      <Said error={x.error} />
    </span>
  );
}

function AcceptExcess({ lineId }: { lineId: number }) {
  const [reason, setReason] = useState("");
  const x = useAct();
  return (
    <span className="flex flex-col gap-1">
      <Input value={reason} onChange={(e) => (setReason(e.target.value), x.setError(null))} placeholder="Reason" aria-label="Reason to accept the excess" maxLength={500} />
      <span>
        <Button variant="primary" loading={x.pending} onClick={() => x.run(() => acceptExcess(lineId, reason))}>
          Accept with reason
        </Button>
      </span>
      <Said error={x.error} />
    </span>
  );
}

function LinkForm({ grn, lines, onClose }: { grn: Grn; lines: LineChoice[]; onClose: () => void }) {
  const [lineId, setLineId] = useState("");
  const x = useAct(onClose);
  if (!lines.length) return <p className="text-label text-ink-2">No open order has this item. Place or reopen the order first, then link the GRN.</p>;
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        x.run(() => linkGrn(Number(lineId), grn.vrNo, grn.slNo));
      }}
    >
      <p className="num text-label text-ink-2">
        GRN {grn.vrNo} · {grn.qty} · {showDay(grn.day)}. Its quantity will count on the order line picked here.
      </p>
      <Field label="Order line">
        <Select value={lineId} onChange={(e) => (setLineId(e.target.value), x.setError(null))} className="w-full" required>
          <option value="">Pick the order line</option>
          {lines.map((l) => (
            <option key={l.lineId} value={l.lineId}>
              {l.label}
            </option>
          ))}
        </Select>
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" loading={x.pending}>
          Link GRN
        </Button>
        <Said error={x.error} />
      </div>
    </form>
  );
}
