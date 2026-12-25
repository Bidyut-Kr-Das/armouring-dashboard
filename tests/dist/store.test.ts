// The import (guide ground rule 3: ERP is master; the module adds only follow-up, ownership, logs and flags): source
// columns only, so a re-import never loses the follow-up, and a bill missing from a later extract is kept.
import { describe, expect, it } from "vitest";
import { normalise, SOURCE_TABLES, SPECS } from "../../lib/dist/import.ts";

describe("reading an extract", () => {
  const bill = SPECS.find((s) => s.table === "dist_bill")!;
  it("leaves out, and lists, a row it cannot read: unknown type, missing balance, typed number, twice", () => {
    const base = { billNo: "X", projectId: "P1", billDate: "2026-10-30", type: "RA", amount: 100, allocated: 0, balance: 100 };
    const { rows, skipped } = normalise(bill, [base, { ...base, billNo: "Y", type: "Advance" }, { ...base, billNo: "Z", balance: null }, { ...base, billNo: "W", amount: "1,00,000" }, base]);
    expect(rows).toEqual([{ bill_no: "X", project_id: "P1", bill_date: "2026-10-30", party_bill_no: null, type: "RA", amount: 100, allocated: 0, balance: 100 }]);
    expect(skipped).toEqual(['Y: type "Advance" is not one of Supply, Erection, RA, PV, Final', "Z: balance missing", 'W: amount "1,00,000" not readable', "X: twice in the extract – first kept"]);
  });
  it("covers the guide's source tables and none of the website's own", () => {
    expect(SOURCE_TABLES).toHaveLength(16);
    for (const t of ["dist_followup_log", "dist_flag", "dist_rule", "dist_change", "dist_sync_run"]) expect(SOURCE_TABLES).not.toContain(t);
    const cols = SPECS.flatMap((s) => s.cols.map((c) => `${s.table}.${c.col}`));
    for (const app of ["dist_bill.followup_stage", "dist_bill.owner_user_id", "dist_bill.next_action_date", "dist_bill.last_contact_at", "dist_project.hod_user_id", "dist_location.supervisor_user_id", "dist_contractor_payment.on_hold", "dist_contractor_payment.hold_reason"])
      expect(cols).not.toContain(app);
  });
});
