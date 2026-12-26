"use server";

import { redirect } from "next/navigation";
import { changed } from "@/lib/cached";
import { db } from "@/lib/db";
import { withLog, logActivity } from "@/lib/tenderexec/activity-logger";
import { requireAdminAction, requireUserAction } from "@/lib/tenderexec/dal";
import { updateRailwaysErpCode } from "@/lib/tenderexec/actions/railways";
import { updateStatusAndAction, updateTenderMergedStringField } from "@/lib/tenderexec/actions/tender";
import { confirmTenderDelete, rejectTenderDelete } from "@/lib/tenderexec/actions/tender-delete";
import { CURRENT_STATUS_OPTIONS, NEXT_ACTIONS, SOP_SOURCES } from "@/lib/tables/defs-tx-misc";
import { APS_LIST_SETTING } from "@/lib/tender-desk/aps-list";

// The tender desk's edits for Find > AI analysis / Railways, Results and Settings (lib/tables/defs-tx-misc.ts). Each one is
// guarded here as in the Tender Executive Dashboard: tender rows, railways and the daily SOP tick by whoever may change the
// tender desk (requireUserAction); SOP responsibilities and the column set-up by admins and developers (requireAdminAction);
// delete requests by developers (lib/tenderexec/actions/tender-delete.ts). A cell save returns an error or null.

const message = (e: unknown) => (e instanceof Error ? e.message : "Not saved.");
const intId = (id: string) => (/^\d+$/.test(id) ? Number(id) : null);
const blankToNull = (v: string) => (v.trim() ? v.trim() : null);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** The source's parseIstDateToUTC: IST midnight in UTC, which a DATE column keeps as the day before (see tx-sop). */
const istDay = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d) - 5.5 * 3600_000);
};

/** Runs a cell save: the guard's or the database's error comes back as the cell's message. */
async function cell(run: () => Promise<string | null | void>): Promise<string | null> {
  try {
    const why = await run();
    if (why) return why;
  } catch (e) {
    return message(e);
  }
  changed();
  return null;
}

/** Runs a form action and comes back to the tab with what happened (?ok= / ?error=). */
async function form(back: string, run: () => Promise<string>): Promise<never> {
  let to: string;
  try {
    to = `${back}&ok=${encodeURIComponent(await run())}`;
    changed();
  } catch (e) {
    to = `${back}&error=${encodeURIComponent(message(e))}`;
  }
  redirect(to);
}
const str = (f: FormData, k: string) => String(f.get(k) ?? "");

// ------------------------------------------------------------------ Find > Railways
export async function saveRailway(id: string, column: string, value: string) {
  return cell(async () => {
    const key = intId(id);
    if (!key || column !== "erpCode") return "Only the ERP code is edited here.";
    const code = blankToNull(value);
    if (code && !(await db.items.findUnique({ where: { itemcode: code }, select: { id: true } }))) return `"${code}" is not on the master item list.`;
    await updateRailwaysErpCode(key, code);
  });
}

// ------------------------------------------------------------------ Results
const RESULT_TEXT = new Set(["currentStatus", "contractNo", "ourRank", "ourValue", "nameOfRank1", "valueOfRank1", "nameOfRank2", "valueOfRank2", "remarks"]);

export async function saveResult(id: string, column: string, value: string) {
  return cell(async () => {
    const key = intId(id);
    if (!key) return "Unknown tender.";
    await requireUserAction();
    if (column === "tenderUpdateStatus" || column === "nextAction") {
      if (column === "tenderUpdateStatus" && !["OPEN", "CLOSED"].includes(value)) return "Choose Open or Closed.";
      if (column === "nextAction" && value && !(NEXT_ACTIONS as readonly string[]).includes(value)) return "Choose a next action from the list.";
      const t = await db.tenderMerged.findUnique({ where: { id: key }, select: { tenderUpdateStatus: true, nextAction: true, reverseAuctionApplicable: true } });
      if (!t) return "This tender is no longer there.";
      // The source writes status, next action and RA together (updateStatusAndAction).
      await updateStatusAndAction({
        tenderMergedId: key,
        tenderUpdateStatus: column === "tenderUpdateStatus" ? value : t.tenderUpdateStatus || "OPEN",
        nextAction: column === "nextAction" ? value || null : t.nextAction,
        reverseAuctionApplicable: t.reverseAuctionApplicable,
      });
      return;
    }
    if (!RESULT_TEXT.has(column)) return "This column is not edited here.";
    if (column === "currentStatus" && !(CURRENT_STATUS_OPTIONS as readonly string[]).includes(value)) return "Choose a status from the list.";
    if (column === "contractNo") {
      // The source keeps a contract number once it is set (fields.ts KEPT_ONCE_SET).
      const t = await db.tenderMerged.findUnique({ where: { id: key }, select: { contractNo: true } });
      if (t?.contractNo?.trim()) return "The contract number is already set and stays as it is.";
    }
    const res = await updateTenderMergedStringField({ tenderMergedId: key, field: column, value: value.trim() });
    if (!res.ok) return res.error ?? "Not saved.";
  });
}

// ------------------------------------------------------------------ Settings > SOP (api/sop-responsibilities, api/sop-daily-logs/toggle)
const SOP_AUTO = new Set(["AI", "DOCUMENT_PARSE", "RA_AUTOMATION", "SCRAPE_247"]);

const toggleSopLog = withLog(
  async (sopId: number, day: string, isChecked: boolean, checkedBy: string) => {
    const date = istDay(day);
    return db.sopDailyLog.upsert({
      where: { sopResponsibilityId_date: { sopResponsibilityId: sopId, date } },
      update: { isChecked, checkedBy, checkedAt: new Date() },
      create: { sopResponsibilityId: sopId, date, isChecked, checkedBy, checkedAt: new Date() },
    });
  },
  (r, sopId, day, isChecked, checkedBy) => ({ action: "UPDATE" as const, tableName: "SopDailyLog", recordId: String(r.id), details: `Toggle SOP#${sopId} ${day} -> ${isChecked ? "checked" : "unchecked"} by ${checkedBy}` }),
);

/** One SOP field as the source's PATCH /api/sop-responsibilities/[id] checks it. */
function sopField(column: string, value: string): Record<string, unknown> | string {
  const v = value.trim();
  switch (column) {
    case "columnName":
      return !v ? "The column name cannot be empty." : v.length > 200 ? "The column name is too long (200 at most)." : { columnName: v };
    case "description":
    case "allocatedTo":
    case "doneFromWhere":
      return { [column]: v || null };
    case "email":
      return v && !EMAIL.test(v) ? `Not an email: ${v}` : { email: v || null };
    case "source": {
      const s = v.toUpperCase();
      if (s && !(SOP_SOURCES as readonly string[]).includes(s)) return `Unknown source: ${s}`;
      return s && SOP_AUTO.has(s) ? { source: s, dailyLogEnabled: false, dateEnabled: false } : { source: s || null };
    }
    case "isManual":
    case "dailyLogEnabled":
    case "dateEnabled":
      return { [column]: v === "true" };
    case "date":
      return !v ? { date: null } : DAY.test(v) ? { date: istDay(v) } : "Give the date as YYYY-MM-DD.";
    default:
      return "This column is not edited here.";
  }
}

const updateSop = withLog(
  async (id: number, data: Record<string, unknown>) => db.sopResponsibility.update({ where: { id }, data }),
  (r) => ({ action: "UPDATE" as const, tableName: "SopResponsibility", recordId: String(r.id), details: `Updated SOP #${r.id} "${r.columnName}"` }),
);

/** `day`: the IST day the table shows (its ?day=), bound into this action on the server. */
export async function saveSop(day: string, id: string, column: string, value: string) {
  return cell(async () => {
    const key = intId(id);
    if (!key || !DAY.test(day)) return "Unknown SOP row.";
    if (column === "dailyLogCheck") {
      const user = await requireUserAction();
      const sop = await db.sopResponsibility.findUnique({ where: { id: key }, select: { dailyLogEnabled: true } });
      if (!sop) return "This responsibility is no longer there.";
      if (!sop.dailyLogEnabled) return "The daily log is off for this responsibility.";
      await toggleSopLog(key, day, value === "true", user.email || user.name || "unknown");
      return;
    }
    await requireAdminAction();
    const data = sopField(column, value);
    if (typeof data === "string") return data;
    await updateSop(key, data);
  });
}

const BACK_SOP = "/tender-desk/settings?tab=sop";

export async function addSopAction(f: FormData) {
  await form(BACK_SOP, async () => {
    await requireAdminAction();
    const data: Record<string, unknown> = {};
    for (const k of ["columnName", "description", "allocatedTo", "email", "doneFromWhere", "source", "date"]) {
      const one = sopField(k, str(f, k));
      if (typeof one === "string") throw new Error(one);
      Object.assign(data, one);
    }
    const source = data.source as string | null;
    const auto = !!source && SOP_AUTO.has(source);
    const created = await db.sopResponsibility.create({
      data: {
        ...(data as { columnName: string }),
        isManual: source === "MANUAL",
        dailyLogEnabled: !auto,
        dateEnabled: !auto,
      },
    });
    await logActivity({ action: "CREATE", tableName: "SopResponsibility", recordId: String(created.id), details: `Created SOP "${created.columnName}" allocated to ${created.allocatedTo ?? "-"} (${created.email ?? "-"})` });
    return `Added "${created.columnName}"`;
  });
}

export async function deleteSopAction(f: FormData) {
  await form(BACK_SOP, async () => {
    await requireAdminAction();
    const id = intId(str(f, "id"));
    if (!id) throw new Error("Unknown SOP row.");
    const gone = await db.sopResponsibility.delete({ where: { id } });
    await logActivity({ action: "DELETE", tableName: "SopResponsibility", recordId: String(id), details: `Deleted SOP #${id} "${gone.columnName}"` });
    return `Removed "${gone.columnName}"`;
  });
}

// ------------------------------------------------------------------ Settings > Column mappings (api/column-mappings)
const BACK_MAP = "/tender-desk/settings?tab=mappings";
const dup = (e: unknown, what: string) => {
  if ((e as { code?: string })?.code === "P2002") throw new Error(what);
  throw e;
};

export async function saveMapping(id: string, column: string, value: string) {
  return cell(async () => {
    await requireAdminAction();
    const key = intId(id);
    if (!key) return "Unknown mapping.";
    // The pencil on Display name edits this header's own name (ownDisplayName).
    const field = column === "displayName" || column === "ownDisplayName" ? "displayName" : column === "excelHeader" ? "excelHeader" : null;
    if (!field) return "This column is not edited here.";
    if (field === "excelHeader" && !value.trim()) return "The Excel header is required.";
    const m = await db.columnMapping
      .update({ where: { id: key }, data: { [field]: field === "excelHeader" ? value.trim() : blankToNull(value) } })
      .catch((e) => dup(e, "A mapping with this Excel header and DB field already exists."));
    await logActivity({ action: "UPDATE", tableName: "ColumnMapping", recordId: String(m.id), details: `Updated column mapping #${m.id}: ${field}` });
  });
}

export async function addMappingAction(f: FormData) {
  await form(BACK_MAP, async () => {
    await requireAdminAction();
    const excelHeader = str(f, "excelHeader").trim();
    const dbField = str(f, "dbField").trim();
    if (!excelHeader || !dbField) throw new Error("Excel header and DB field are required.");
    const m = await db.columnMapping
      .create({ data: { excelHeader, dbField, displayName: blankToNull(str(f, "displayName")) } })
      .catch((e) => dup(e, "A mapping with this Excel header and DB field already exists."));
    await logActivity({ action: "CREATE", tableName: "ColumnMapping", recordId: String(m.id), details: `Created column mapping "${excelHeader}" -> "${dbField}"` });
    return `Mapped "${excelHeader}" to ${dbField}`;
  });
}

export async function deleteMappingAction(f: FormData) {
  await form(BACK_MAP, async () => {
    await requireAdminAction();
    const id = intId(str(f, "id"));
    if (!id) throw new Error("Unknown mapping.");
    const m = await db.columnMapping.update({ where: { id }, data: { status: "deleted" } });
    await logActivity({ action: "DELETE", tableName: "ColumnMapping", recordId: String(id), details: `Deleted column mapping #${id} ("${m.excelHeader}" -> "${m.dbField}")` });
    return `Removed "${m.excelHeader}"`;
  });
}

// ------------------------------------------------------------------ Settings > Column order (api/column-indices)
const BACK_IDX = "/tender-desk/settings?tab=indices";
const order = (v: string) => {
  const n = Number(v.trim());
  if (!v.trim() || !Number.isInteger(n) || n < 0) throw new Error("The index must be a whole number, 0 or more.");
  return n;
};

export async function saveIndex(id: string, column: string, value: string) {
  return cell(async () => {
    await requireAdminAction();
    const key = intId(id);
    if (!key) return "Unknown column.";
    const data =
      column === "displayName" ? { displayName: blankToNull(value) } : column === "displayOrder" ? { displayOrder: order(value) } : column === "visible" ? { visible: value === "true" } : null;
    if (!data) return "This column is not edited here.";
    await db.columnIndex.update({ where: { id: key }, data });
  });
}

export async function addIndexAction(f: FormData) {
  await form(BACK_IDX, async () => {
    await requireAdminAction();
    const columnName = str(f, "columnName").trim();
    if (!columnName) throw new Error("Choose a column.");
    await db.columnIndex
      .create({ data: { columnName, displayOrder: order(str(f, "displayOrder")), displayName: blankToNull(str(f, "displayName")), visible: f.get("visible") === "on" } })
      .catch((e) => dup(e, "This column already has an index. If it is deleted, restore it."));
    return `Added "${columnName}"`;
  });
}

export async function setIndexStatusAction(f: FormData) {
  await form(BACK_IDX, async () => {
    await requireAdminAction();
    const id = intId(str(f, "id"));
    const status = str(f, "status");
    if (!id || (status !== "active" && status !== "deleted")) throw new Error("Unknown column.");
    const i = await db.columnIndex.update({ where: { id }, data: { status } });
    return status === "deleted" ? `Removed "${i.columnName}"` : `Restored "${i.columnName}"`;
  });
}

// ------------------------------------------------------------------ Settings > Merged columns (api/column-groups)
const BACK_GRP = "/tender-desk/settings?tab=groups";
const fieldList = (v: string) => {
  const list = v.split(",").map((s) => s.trim()).filter(Boolean);
  if (list.length < 2) throw new Error("Merge at least 2 fields, separated by commas.");
  return JSON.stringify(list);
};

export async function saveGroup(id: string, column: string, value: string) {
  return cell(async () => {
    await requireAdminAction();
    const key = intId(id);
    if (!key) return "Unknown merged column.";
    if (column === "label" && !value.trim()) return "The label is required.";
    const data = column === "label" ? { label: value.trim() } : column === "separator" ? { separator: value } : column === "fields" ? { fields: fieldList(value) } : null;
    if (!data) return "This column is not edited here.";
    const g = await db.columnGroup.update({ where: { id: key }, data });
    await logActivity({ action: "UPDATE", tableName: "ColumnGroup", recordId: String(g.id), details: `Updated column group #${g.id}: ${column}` });
  });
}

export async function addGroupAction(f: FormData) {
  await form(BACK_GRP, async () => {
    await requireAdminAction();
    const label = str(f, "label").trim();
    if (!label) throw new Error("The label is required.");
    await db.columnGroup.create({ data: { label, separator: str(f, "separator") || " @ ", fields: fieldList(str(f, "fields")) } });
    return `Added "${label}"`;
  });
}

export async function deleteGroupAction(f: FormData) {
  await form(BACK_GRP, async () => {
    await requireAdminAction();
    const id = intId(str(f, "id"));
    if (!id) throw new Error("Unknown merged column.");
    const g = await db.columnGroup.update({ where: { id }, data: { status: "deleted" } });
    await logActivity({ action: "DELETE", tableName: "ColumnGroup", recordId: String(id), details: `Deleted column group #${id} ("${g.label}")` });
    return `Removed "${g.label}"`;
  });
}

// ------------------------------------------------------------------ Settings > Delete requests (developers)
const BACK_DEL = "/tender-desk/settings?tab=delete-requests";

export async function confirmDeleteAction(f: FormData) {
  await form(BACK_DEL, async () => {
    const id = intId(str(f, "id"));
    if (!id) throw new Error("Unknown tender.");
    return `Deleted ${(await confirmTenderDelete(id)).referenceNo} for good`;
  });
}

export async function rejectDeleteAction(f: FormData) {
  await form(BACK_DEL, async () => {
    const id = intId(str(f, "id"));
    if (!id) throw new Error("Unknown tender.");
    await rejectTenderDelete(id);
    return "Request dropped; the tender shows in the tables again";
  });
}

// ------------------------------------------------------------------ Settings > APS list
/** Who gets the list of tenders waiting for APS on WhatsApp (lib/tender-desk/aps-list.ts): app users with a mobile number. */
export async function saveApsListAction(f: FormData) {
  await form("/tender-desk/settings?tab=aps-list", async () => {
    const me = await requireAdminAction();
    const ids = [...new Set(f.getAll("to").map(String))];
    const users = ids.length ? await db.user.findMany({ where: { id: { in: ids }, mobile: { not: null } }, select: { id: true, name: true, email: true }, orderBy: { email: "asc" } }) : [];
    const value = users.map((u) => u.id);
    await db.setting.upsert({ where: { key: APS_LIST_SETTING }, create: { key: APS_LIST_SETTING, value, description: "Tender desk: users who get the list of tenders waiting for APS on WhatsApp (Settings > APS list)", updatedBy: me.email }, update: { value, updatedBy: me.email } });
    await logActivity({ action: "UPDATE", tableName: "Setting", recordId: APS_LIST_SETTING, details: `APS list on WhatsApp goes to: ${users.map((u) => u.name || u.email).join(", ") || "nobody"}` });
    return users.length ? `Saved. The APS list goes to ${users.length} ${users.length === 1 ? "person" : "people"}.` : "Saved. The APS list goes to nobody.";
  });
}
