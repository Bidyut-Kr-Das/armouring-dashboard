"use client";

import { Plus } from "lucide-react";
import { useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { ServerDataTable, type ServerDataTableProps } from "@/components/table/server-data-table";
import type { RaiseItem } from "@/lib/drum-purchase/data";
import { confirmVendorRate, decideRequisition, raiseRequisition, saveSettings, saveVendor, saveVendorRate, saveVendorRule, type RateForm, type RuleForm, type SettingsForm, type VendorForm } from "./actions";

/** Error / done line under a form or a row action. */
export function Said({ error, done }: { error: string | null; done?: string | null }) {
  if (error)
    return (
      <span role="alert" className="text-label text-critical">
        {error}
      </span>
    );
  return done ? (
    <span role="status" className="text-label text-good">
      {done}
    </span>
  ) : null;
}

/** A small form: fields, one submit button, the answer of the action. */
function useForm<T extends Record<string, string>>(start: T, save: (f: T) => Promise<string | null>, doneText: string) {
  const [f, setF] = useState(start);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, go] = useTransition();
  const set = (patch: Partial<T>) => (setF((x) => ({ ...x, ...patch })), setError(null), setDone(null));
  const submit = () =>
    go(async () => {
      const why = await save(f);
      if (why) return setError(why);
      setDone(doneText);
    });
  return { f, set, submit, pending, error, done };
}

function Form({ onSubmit, children, button, pending, error, done }: { onSubmit: () => void; children: ReactNode; button: string; pending: boolean; error: string | null; done: string | null }) {
  return (
    <form
      className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      {children}
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-4">
        <Button type="submit" variant="primary" loading={pending}>
          {button}
        </Button>
        <Said error={error} done={done} />
      </div>
    </form>
  );
}

/** Requisitions with Approve / Cancel for the approvers on open rows; an extra row asks for a reason first. */
export function RequisitionTable({ table, approver }: { table: ServerDataTableProps; approver: boolean }) {
  return (
    <ServerDataTable
      {...table}
      rowActions={
        approver
          ? {
              header: "",
              width: 260,
              cell: (r) => (r.stage !== "Closed" && r.stage !== "Cancelled" ? <Decide reqNo={Number(r.reqNo)} extra={r.check === "Extra" || r.check === "No card need" || r.check === "Item not matched"} approved={r.stage !== "Awaiting approval"} /> : null),
            }
          : undefined
      }
    />
  );
}

function Decide({ reqNo, extra, approved }: { reqNo: number; extra: boolean; approved: boolean }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, go] = useTransition();
  const act = (d: "APPROVED" | "CANCELLED") => go(async () => setError(await decideRequisition(reqNo, d, reason)));
  return (
    <span className="flex flex-col gap-1">
      {extra && !approved && <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (above plan)" aria-label={`Reason for requisition ${reqNo}`} />}
      <span className="flex items-center gap-2">
        {!approved && (
          <Button variant="primary" loading={pending} onClick={() => act("APPROVED")}>
            Approve
          </Button>
        )}
        <Button variant="quiet" disabled={pending} onClick={() => act("CANCELLED")}>
          Cancel
        </Button>
      </span>
      <Said error={error} />
    </span>
  );
}

const KIND: Record<string, string> = { flange: "Flanges", inner_batten: "Inner leggings", outer_batten: "Outer leggings", gutka: "Packing gutka", tie_rod: "Tie rods", bush_plate: "Plates" };
const n = (x: number) => String(Math.round(x * 1000) / 1000);

/** "Raise requisition": the page's button and its sheet. The item is picked from the item list, never typed. */
export function RaiseRequisition({ plant, plantName, items, today }: { plant: string; plantName: string; items: RaiseItem[]; today: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}>
        <Plus className="size-3.5" aria-hidden />
        Raise requisition
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title={`Raise requisition · ${plantName}`} width="36rem">
        {open && <RaiseForm plant={plant} items={items} today={today} onDone={() => setOpen(false)} />}
      </Sheet>
    </>
  );
}

function RaiseForm({ plant, items, today, onDone }: { plant: string; items: RaiseItem[]; today: string; onDone: () => void }) {
  const [f, setF] = useState({ itemCode: "", qty: "", needBy: "", mcNo: "", reason: "" });
  const [error, setError] = useState<string | null>(null);
  const [pending, go] = useTransition();
  const set = (patch: Partial<typeof f>) => (setF((x) => ({ ...x, ...patch })), setError(null));
  const item = items.find((i) => i.code === f.itemCode);
  const kinds = [...new Set(items.map((i) => i.kind))];
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        go(async () => {
          const why = await raiseRequisition({ plant, itemCode: f.itemCode, qty: Number(f.qty), needBy: f.needBy, mcNo: f.mcNo, reason: f.reason });
          if (why) return setError(why);
          onDone();
        });
      }}
    >
      <Field label="Item">
        <Select value={f.itemCode} onChange={(e) => set({ itemCode: e.target.value })} className="w-full" required>
          <option value="">Pick the item</option>
          {kinds.map((k) => (
            <optgroup key={k} label={KIND[k] ?? k}>
              {items.filter((i) => i.kind === k).map((i) => (
                <option key={i.code} value={i.code}>
                  {i.name} ({i.code})
                </option>
              ))}
            </optgroup>
          ))}
        </Select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={`Quantity${item ? ` (${item.unit})` : ""}`}>
          <Input type="number" min="0" step="any" required value={f.qty} onChange={(e) => set({ qty: e.target.value })} className="num" />
        </Field>
        <Field label="Needed by">
          <Input type="date" required min={today} value={f.needBy} onChange={(e) => set({ needBy: e.target.value })} />
        </Field>
      </div>
      <Field label="MC no. (if for one order)">
        <Input value={f.mcNo} onChange={(e) => set({ mcNo: e.target.value })} maxLength={60} />
      </Field>
      <Field label="Reason">
        <Input value={f.reason} onChange={(e) => set({ reason: e.target.value })} required maxLength={500} placeholder="Why the plan's own indent does not cover it" />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" loading={pending}>
          Send for approval
        </Button>
        <Said error={error} />
      </div>
      {item && (
        <dl className="num grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 border-t border-line-2 pt-4 text-label">
          <dt className="text-ink-2">Stock here (ERP)</dt>
          <dd className="text-ink">{item.stock === null ? "not read yet" : `${n(item.stock)} ${item.unit}`}</dd>
          <dt className="text-ink-2">Stock at the other plant</dt>
          <dd className="text-ink">{item.otherStock === null ? "not read yet" : `${n(item.otherStock)} ${item.unit}`}</dd>
          <dt className="text-ink-2">The plan needs</dt>
          <dd className="text-ink">{item.need === null ? "nothing on the latest card" : `${n(item.need)} ${item.unit}, ${n(item.toArrange ?? 0)} still to arrange`}</dd>
          <dt className="text-ink-2">Open requisitions</dt>
          <dd className="text-ink">{item.open.length ? item.open.map((o) => `${o.reqNo}: ${n(o.balance)} to come (${o.stage.toLowerCase()})`).join(" · ") : "none"}</dd>
        </dl>
      )}
    </form>
  );
}

/** One row of the vendor / delivery-time master: per vendor, item group (or item code) and plant. */
export function VendorRuleForm() {
  const empty: RuleForm = { vendor: "", itemGroup: "flange", plant: "kgp", priority: "1", speed: "", leadDays: "", perQty: "", capPerDay: "", moq: "", moqUnit: "", note: "" };
  const x = useForm(empty, saveVendorRule, "Saved. Delivery times on the board use it from now on.");
  return (
    <Form onSubmit={x.submit} button="Save vendor row" pending={x.pending} error={x.error} done={x.done}>
      <Field label="Vendor">
        <Input value={x.f.vendor} onChange={(e) => x.set({ vendor: e.target.value })} required placeholder="e.g. Jay Maa Kali" />
      </Field>
      <Field label="Item group or item code">
        <Input value={x.f.itemGroup} onChange={(e) => x.set({ itemGroup: e.target.value })} required list="dp-groups" />
        <datalist id="dp-groups">
          {["flange", "inner_batten", "outer_batten", "gutka", "tie_rod", "bush_plate"].map((g) => (
            <option key={g} value={g} />
          ))}
        </datalist>
      </Field>
      <Field label="Plant">
        <Select value={x.f.plant} onChange={(e) => x.set({ plant: e.target.value })} className="w-full">
          <option value="kgp">Kharagpur</option>
          <option value="dhulagori">Poly Park</option>
        </Select>
      </Field>
      <Field label="Priority (1 = first)">
        <Input type="number" min="1" value={x.f.priority} onChange={(e) => x.set({ priority: e.target.value })} />
      </Field>
      <Field label="Delivery days">
        <Input type="number" min="0" step="any" value={x.f.leadDays} onChange={(e) => x.set({ leadDays: e.target.value })} placeholder="blank = default" />
      </Field>
      <Field label="per quantity (blank = flat)">
        <Input type="number" min="0" step="any" value={x.f.perQty} onChange={(e) => x.set({ perQty: e.target.value })} placeholder="e.g. 100" />
      </Field>
      <Field label="Speed">
        <Select value={x.f.speed} onChange={(e) => x.set({ speed: e.target.value })} className="w-full">
          <option value="">–</option>
          <option value="fast">fast</option>
          <option value="slow">slow</option>
        </Select>
      </Field>
      <Field label="Capacity per day">
        <Input type="number" min="0" step="any" value={x.f.capPerDay} onChange={(e) => x.set({ capPerDay: e.target.value })} />
      </Field>
      <Field label="MOQ">
        <Input type="number" min="0" step="any" value={x.f.moq} onChange={(e) => x.set({ moq: e.target.value })} />
      </Field>
      <Field label="MOQ unit">
        <Input value={x.f.moqUnit} onChange={(e) => x.set({ moqUnit: e.target.value })} placeholder="NO / CFT" />
      </Field>
      <Field label="Note">
        <Input value={x.f.note} onChange={(e) => x.set({ note: e.target.value })} maxLength={300} />
      </Field>
    </Form>
  );
}

/** A button that opens a side sheet with one form (the page keeps its one table). */
function SheetButton({ label, title, children }: { label: string; title: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus className="size-3.5" aria-hidden />
        {label}
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title={title} width="32rem">
        {open && children(() => setOpen(false))}
      </Sheet>
    </>
  );
}

export type VendorLite = { name: string; supplierCode: string | null; phone: string | null; email: string | null };

/** A vendor's supplier code (it goes on the PO request), phone and mail. Picking a vendor fills what is saved. */
export function VendorDetails({ vendors }: { vendors: VendorLite[] }) {
  return (
    <SheetButton label="Vendor details" title="Vendor details">
      {() => <VendorDetailsForm vendors={vendors} />}
    </SheetButton>
  );
}

function VendorDetailsForm({ vendors }: { vendors: VendorLite[] }) {
  const empty: VendorForm = { name: "", supplierCode: "", phone: "", email: "" };
  const x = useForm(empty, saveVendor, "Saved. The PO request carries the supplier code.");
  const pick = (name: string) => {
    const v = vendors.find((y) => y.name === name);
    x.set(v ? { name, supplierCode: v.supplierCode ?? "", phone: v.phone ?? "", email: v.email ?? "" } : { name });
  };
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        x.submit();
      }}
    >
      <Field label="Vendor (pick one, or type a new name)">
        <Input value={x.f.name} onChange={(e) => pick(e.target.value)} required list="dp-vendors" maxLength={120} />
        <datalist id="dp-vendors">
          {vendors.map((v) => (
            <option key={v.name} value={v.name} />
          ))}
        </datalist>
      </Field>
      <Field label="Supplier code (ERP)">
        <Input value={x.f.supplierCode} onChange={(e) => x.set({ supplierCode: e.target.value })} maxLength={40} />
      </Field>
      <Field label="Phone">
        <Input type="tel" value={x.f.phone} onChange={(e) => x.set({ phone: e.target.value })} maxLength={40} />
      </Field>
      <Field label="Mail">
        <Input type="email" value={x.f.email} onChange={(e) => x.set({ email: e.target.value })} maxLength={120} />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" loading={x.pending}>
          Save vendor
        </Button>
        <Said error={x.error} done={x.done} />
      </div>
    </form>
  );
}

/** A vendor's rate of an item at a plant, typed in by the person who knows it. */
export function AddRate({ vendors, items, plant }: { vendors: string[]; items: { code: string; name: string; kind: string }[]; plant: string }) {
  return (
    <SheetButton label="Add rate" title="Vendor rate">
      {() => <RateFormView vendors={vendors} items={items} plant={plant} />}
    </SheetButton>
  );
}

function RateFormView({ vendors, items, plant }: { vendors: string[]; items: { code: string; name: string; kind: string }[]; plant: string }) {
  const empty: RateForm = { vendor: "", itemCode: "", plant, rate: "", asOf: "" };
  const x = useForm(empty, saveVendorRate, "Saved. It shows as the last rate in Orders to place.");
  const kinds = [...new Set(items.map((i) => i.kind))];
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        x.submit();
      }}
    >
      <Field label="Vendor">
        <Select value={x.f.vendor} onChange={(e) => x.set({ vendor: e.target.value })} className="w-full" required>
          <option value="">Pick the vendor</option>
          {vendors.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Item">
        <Select value={x.f.itemCode} onChange={(e) => x.set({ itemCode: e.target.value })} className="w-full" required>
          <option value="">Pick the item</option>
          {kinds.map((k) => (
            <optgroup key={k} label={KIND[k] ?? k}>
              {items.filter((i) => i.kind === k).map((i) => (
                <option key={i.code} value={i.code}>
                  {i.name} ({i.code})
                </option>
              ))}
            </optgroup>
          ))}
        </Select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Plant">
          <Select value={x.f.plant} onChange={(e) => x.set({ plant: e.target.value })} className="w-full">
            <option value="kgp">Kharagpur</option>
            <option value="dhulagori">Poly Park</option>
          </Select>
        </Field>
        <Field label="Rate (Rs)">
          <Input type="number" min="0" step="any" required value={x.f.rate} onChange={(e) => x.set({ rate: e.target.value })} className="num" />
        </Field>
        <Field label="As of (blank = today)">
          <Input type="date" value={x.f.asOf} onChange={(e) => x.set({ asOf: e.target.value })} />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" loading={x.pending}>
          Save rate
        </Button>
        <Said error={x.error} done={x.done} />
      </div>
    </form>
  );
}

/** The vendor rates; a rate that is not confirmed (an imported one) gets its Confirm button for the people who keep the master. */
export function RatesTable({ table, mayEdit }: { table: ServerDataTableProps; mayEdit: boolean }) {
  return <ServerDataTable {...table} rowActions={mayEdit ? { header: "", width: 130, cell: (r) => (r.state === "Not confirmed" ? <Confirm id={Number(r.id)} /> : null) } : undefined} />;
}

function Confirm({ id }: { id: number }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, go] = useTransition();
  return (
    <span className="flex flex-col gap-1">
      <span>
        <Button variant="primary" loading={pending} onClick={() => go(async () => setError(await confirmVendorRate(id)))}>
          Confirm
        </Button>
      </span>
      <Said error={error} />
    </span>
  );
}

/** The drum purchase settings. */
export function SettingsEditor({ start }: { start: SettingsForm }) {
  const x = useForm(start, saveSettings, "Settings saved.");
  const num = (k: keyof SettingsForm, label: string) => (
    <Field label={label}>
      <Input type="number" min="0" step="any" value={x.f[k]} onChange={(e) => x.set({ [k]: e.target.value } as Partial<SettingsForm>)} required />
    </Field>
  );
  return (
    <Form onSubmit={x.submit} button="Save settings" pending={x.pending} error={x.error} done={x.done}>
      {num("readyByCableDays", "Drum ready: days before outer sheath")}
      {num("readyByRaccoonDays", "ACSR Raccoon: days before run")}
      {num("battenCftPerDay", "Outer batten fitting: CFT per day")}
      {num("receiveDays", "Receiving buffer days")}
      {num("assemblyKgp", "Drum assembly days – Kharagpur")}
      {num("assemblyPp", "Drum assembly days – Poly Park")}
      {num("flangeDays", "Default flange delivery: days")}
      <Field label="… per quantity (blank = flat)">
        <Input type="number" min="0" step="any" value={x.f.flangePerQty} onChange={(e) => x.set({ flangePerQty: e.target.value })} />
      </Field>
      {num("graceDays", "Grace days on every delivery")}
      <Field label="Approvers (emails)">
        <Input value={x.f.approvers} onChange={(e) => x.set({ approvers: e.target.value })} placeholder="sanjay@…, sambhu@laserpowerinfra.com" />
      </Field>
      {num("cftTol", "Closing tolerance of CFT items: CFT")}
      {num("cftTolPct", "… or % of the quantity (the larger counts)")}
      <Field label="Daily list goes to (sign-in emails)">
        <Input value={x.f.dailyListTo} onChange={(e) => x.set({ dailyListTo: e.target.value })} placeholder="the purchase person's sign-in email" />
      </Field>
      <fieldset className="sm:col-span-2 lg:col-span-4">
        <legend className="text-label font-medium text-ink">The system raises indents for</legend>
        <div className="mt-1 flex flex-wrap gap-x-6 gap-y-1">
          <Checkbox label="Flanges" checked={!!x.f.indentFlange} onChange={(e) => x.set({ indentFlange: e.target.checked ? "1" : "" })} />
          <Checkbox label="Inner leggings" checked={!!x.f.indentInner} onChange={(e) => x.set({ indentInner: e.target.checked ? "1" : "" })} />
          <Checkbox label="Tie rods and plates" checked={!!x.f.indentRods} onChange={(e) => x.set({ indentRods: e.target.checked ? "1" : "" })} />
        </div>
        <p className="mt-1 text-caption text-ink-2">Leggings, tie rods and plates only after the drum BOM is confirmed: until then a requisition is raised by hand.</p>
      </fieldset>
    </Form>
  );
}
