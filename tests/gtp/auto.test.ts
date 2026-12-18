// Port of laser-gtp-generation scratch/test-auto-gtp.ts (its offline checks; the live run against real sources is not ported).
// Made-up utility, file and document text; the item names are ordinary catalogue descriptions.
import { test } from "vitest";
import assert from "node:assert/strict";
import { parseItem, splitNameCode } from "../../lib/gtp/auto/parse-item.ts";
import { buildItem, isVerified, MANUFACTURER, toTables, type ItemData, type Requirement } from "../../lib/gtp/auto/draft.ts";
import { GTP_RULES, studyAgain, tenderFor, sameRequirement, isTenderInput, type Extracted } from "../../lib/gtp/auto/run.ts";

// --- item parser ---
test("item parser, on ERP item names", () => {
assert.deepEqual(splitNameCode("AAAC : RABBIT CONDUCTOR - 55 SQ. MM. (7/3.15)@FC0700003"), {
  name: "AAAC : RABBIT CONDUCTOR - 55 SQ. MM. (7/3.15)", code: "FC0700003",
});
const rabbit = parseItem("AAAC : RABBIT CONDUCTOR - 55 SQ. MM. (7/3.15)");
assert.equal(rabbit.type, "conductor");
assert.equal(rabbit.conductor, "AAAC");
assert.equal(rabbit.codeName, "RABBIT");
assert.equal(rabbit.stranding, "7/3.15");
assert.equal(rabbit.size, "55");
// AACSR is a conductor too, not a cable (ENQ-22325, Puja, 18-Dec-26)
const moose = parseItem("AACSR : MOOSE CONDUCTOR - 520 SQ. MM. (54/7/3.53)");
assert.deepEqual([moose.type, moose.conductor, moose.codeName, moose.stranding], ["conductor", "AACSR", "MOOSE", "54/7/3.53"]);

const ht = parseItem("1 CORE X 300 SQ. MM. AL/UNARD (XLPE) (CWS) - 30 KV");
assert.deepEqual([ht.type, ht.kv, ht.cores, ht.size, ht.conductor, ht.armour, ht.insulation],
  ["cable", "30 kV", "1", "300", "Aluminium", "Unarmoured", "XLPE"]);

const lt = parseItem("1 CORE X 16 SQ. MM. AL/ARD. (PVC)");
assert.deepEqual([lt.kv, lt.armour, lt.insulation], ["1.1 kV", "Armoured", "PVC"]);
assert.equal(parseItem("10 CORE X 2.5 SQ. MM. CU/ARD").conductor, "Copper");
assert.equal(parseItem("4 CORE X 50 SQ MM + 1 CORE X 16 SQ MM (AB CABLES) (INSULATED)").type, "abc");
});

// --- quote check ---
const pages = ["Scope of supply", "3.1 The conductor shall conform to IS 398 (Part 4).\nStandard length shall be 2000 m ± 5 %."];
const req = (over: Partial<Requirement>): Requirement => ({
  param: "drum_length", value: "2000 m ± 5 %", page: 2, clause: "3.1",
  quote: "Standard length shall be 2000 m ± 5 %.", file: "TS.pdf", ...over,
});
test("quote check: a tender value counts only when its quote is on the cited page", () => {
assert.equal(isVerified(req({}), pages), true);
assert.equal(isVerified(req({ quote: "Standard  length shall be\n2000 m ± 5 %." }), pages), true, "whitespace is normalised");
assert.equal(isVerified(req({ value: "2500 m" }), pages), false, "value is not inside the quote");
assert.equal(isVerified(req({ page: 1 }), pages), false, "quote is not on the cited page");
assert.equal(isVerified(req({ quote: "Standard length shall be 2500 m", value: "2500 m" }), pages), false, "invented quote");

assert.equal(isVerified(req({ value: "200" , quote: "Standard length shall be 2000 m ± 5 %." }), pages), false, "200 is not 2000");
assert.equal(isVerified(req({ value: "5 %", quote: "Standard length shall be 2000 m ± 5 %." }), pages), false, "a tolerance is not the value");
assert.equal(isVerified(req({ value: "2000 m", quote: "Standard length shall be 2000 m ± 5 %." }), pages), true);
assert.equal(isVerified(req({ param: "standard", value: "IS 398 (Part 4)", quote: "shall conform to IS 398 (Part 4)." }), pages), true, "brackets in a value");
assert.equal(isVerified(req({ value: "1.5", quote: "11.5" }), ["11.5 and 1.50"]), false, "1.5 is not 11.5");
});

// --- which files the AI reads, and how what it returns is merged ---
test("which files the AI reads, and how what it returns is merged", () => {
assert.deepEqual(["TS", "BOQ", "CLIENT_GTP_FORMAT", "AMENDMENT", "FILLED_GTP", "OTHER", undefined].map((kind) => isTenderInput({ kind: kind as never })),
  [true, true, true, true, false, false, false], "a filled GTP and an unclassified file are never read");
const ext = (name: string, kind: string, reqs: (Partial<Requirement> & { itemIndex: number })[], format?: Extracted["data"]["format"]): Extracted => ({
  file: { name, kind: kind as never, pages },
  data: { requirements: reqs.map((r) => ({ ...req({ file: name, ...r }), itemIndex: r.itemIndex })), format },
});
const std = { param: "standard", value: "IS 398 (Part 4)", quote: "shall conform to IS 398 (Part 4)." };
let merged = tenderFor(0, [
  ext("TS.pdf", "TS", [{ ...std, itemIndex: -1 }, { itemIndex: 1 }, { value: "2500 m", itemIndex: 0 }]),
]);
assert.deepEqual([...merged.requirements.keys()], ["standard"], "only this item's checked requirements; item 1's and the invented one are left out");
assert.equal(merged.dropped.length, 1, "the invented value is counted as dropped");
merged = tenderFor(0, [ext("TS.pdf", "TS", [{ itemIndex: 0 }]), ext("BOQ.xls", "BOQ", [{ value: "2000 m", quote: "Standard length shall be 2000 m ± 5 %.", itemIndex: 0 }])]);
assert.equal(merged.requirements.has("drum_length"), false, "two documents disagree: neither is used");
assert.equal(merged.conflicts.length, 1);
// the same value in other words is no clash (ENQ-22064, 18-Dec-26); a different value still is
assert.ok(sameRequirement("Extruded PVC outer sheath of type ST-2", "PVC Type ST-2 as per IS 5831"), "TS.pdf p.2 and tenderdoc33.pdf p.26 of ENQ-22064");
assert.ok(!sameRequirement("PVC Type ST-2", "FRLSH PVC Type ST-2"), "a word more is another requirement");
assert.ok(sameRequirement("1.80 mm", "1.8mm") && !sameRequirement("3.5 x 1.6 mm", "3.5 x 1.4 mm") && !sameRequirement("XLPE", "PVC"));
merged = tenderFor(0, [ext("TS.pdf", "TS", [{ itemIndex: 0 }]), ext("Amendment.pdf", "AMENDMENT", [{ value: "2000 m", quote: "Standard length shall be 2000 m ± 5 %.", itemIndex: 0 }])]);
assert.equal(merged.requirements.get("drum_length")?.value, "2000 m", "an amendment replaces the tender");
assert.equal(merged.conflicts.length, 0);
merged = tenderFor(1, [ext("Format.xls", "CLIENT_GTP_FORMAT", [], { rows: [{ sl: "1", particulars: "Make", unit: "", param: "manufacturer" }], itemIndexes: [0] })]);
assert.equal(merged.clientFormat, undefined, "a client format for item 0 is not used for item 1");

const fmt = (name: string, first: string, itemIndexes: number[]) => ext(name, "CLIENT_GTP_FORMAT", [], { rows: [{ sl: "1", particulars: first, unit: "", param: "" }], itemIndexes });
const pick = (index: number) => tenderFor(index, [fmt("LV_Fr.xlsx", "LV fr", []), fmt("MV_En for reference only.xlsx", "MV en", [0]), fmt("MV_Fr.xlsx", "MV fr", [0])]).clientFormat?.[0].particulars;
assert.equal(pick(0), "MV fr", "the form that names the item wins, and the copy to be filled beats the one for reference only");
assert.equal(pick(1), "LV fr", "other items fall back to the form for all items");
});

// --- draft ---
const data: ItemData = {
  erp: {
    ref: "ERP 11 row 5", partyItemName: "3C x 400 XLPE", erpName: "3 CORE X 400 SQ. MM. AL/ARD (XLPE) - 33 KV",
    erpCode: "FA1300099", conductor: "", armouring: "", voltage: "", stdLength: "250", qty: "10", unit: "KM",
  },
  family: parseItem("3 CORE X 400 SQ. MM. AL/ARD (XLPE) - 33 KV"),
  utility: "UTILITY A",
  spec: { ref: "Specification Master row 9", otherUtility: false, data: { Utility: "UTILITY A", "Voltage Grade": "33 KV", Conductor: "Aluminium", Insulation: "XLPE", Armouring: "Galvanised Steel Flat Strip" } },
  bom: { ref: "MRP/IS row 40", data: { "Item Code": "FA1300099", SUM: "9870.00" } },
  sfg: [],
  typeTests: [{ ref: "TYPE TESTS AVAILABLE row 7", data: { Laboratory: "CPRI", "Test Certificate No": "X1", Issued: "1-March-16", Expire: "1-March-21", "ERP Code": "FA1300099" } }],
  requirements: new Map([
    ["drum_length", req({})],
    // A numeric requirement outside the four tender-sourced parameters: shown, never guaranteed.
    ["cond_res", req({ param: "cond_res", value: "0.0778", quote: "0.0778" })],
  ]),
};
const item = buildItem(data);
const by = (p: string) => item.values.find((v) => v.param === p)!;

test("draft: every value has a source or is flagged; the client copy carries no flagged value", () => {
assert.equal(by("drum_length").sourceType, "TENDER");
assert.equal(by("drum_length").value, "2000 m ± 5 %");
// GTP value-source rule (Puja, 11-Dec-26): the tender spec is the first source for every value, cited by its clause.
assert.equal(by("cond_res").value, "0.0778", "the tender spec value is the guaranteed value");
assert.equal(by("cond_res").sourceType, "TENDER");
assert.ok(by("cond_res").sourceRef!.startsWith("Spec "));
assert.equal(item.values.find((v) => v.param === "weight"), undefined, "mass is not declared unless the tender or the client form asks (Puja, 16-Dec-26)");
// Laser practice withdrawn (Puja, 18-Dec-26): nothing from the masters (Specification Master, ERP list, BOM / SFG, type-test list) or Sunilji's GTPs
for (const p of ["armour", "type_test", "type"]) assert.deepEqual([by(p).value, by(p).status, by(p).flag], ["", "MISSING", "Not in the tender spec or IS: left blank"], p);
assert.equal(by("manufacturer").sourceType, "CONSTANT", "the company name is still filled");
assert.equal(by("standard").value, "IS 7098 (Part 2)", "the standard by item type is still filled");
// step 2: IS 7098-2 with calculated diameters (17-Dec-26); rows picked by a calculated diameter are for the tech team's check
assert.equal(by("ins_thk").value, "8.8 (nominal) / 7.82 (minimum)");
assert.equal(by("ins_thk").sourceType, "IS");
for (const p of ["inner_sheath_thk", "armour_size", "outer_sheath_thk"]) assert.deepEqual([by(p).sourceType, by(p).status], ["IS", "FLAGGED"], p);
assert.match(by("armour_size").value, /strip/);
assert.deepEqual([by("od").sourceType, by("od").status], ["CALC", "FLAGGED"]);
// step 1b: the same utility's other docket comes before IS, after this docket's own spec
const util = buildItem({ ...data, utilitySpec: { ins_thk: { value: "9.0", docket: "ENQ-2", ref: "Spec TS.pdf p.4" }, cond_res: { value: "0.1", docket: "ENQ-2", ref: "x" }, outer_sheath_thk: { value: "3.2", docket: "ENQ-2", ref: "y", other: "ENQ-1: 3.0" } } });
const ub = (p: string) => util.values.find((v) => v.param === p)!;
assert.deepEqual([ub("ins_thk").value, ub("ins_thk").sourceType, ub("ins_thk").status], ["9.0", "UTILITY_SPEC", "OK"]);
assert.equal(ub("cond_res").value, "0.0778", "this docket's spec is first");
assert.equal(ub("outer_sheath_thk").status, "FLAGGED", "the utility's dockets differ");
// step 4 withdrawn: Sunilji's earlier value is not taken
const prac = buildItem({ ...data, laserPractice: new Map([["bend_radius", { value: "15 x OD", ref: "GTP 1" }]]) }).values.find((v) => v.param === "bend_radius")!;
assert.deepEqual([prac.value, prac.status], ["", "MISSING"]);
// no IS 7098 table for a cable the tender puts under another standard
const iec = buildItem({ ...data, requirements: new Map([["standard", req({ param: "standard", value: "IEC 60502-2" })]]) }).values.find((v) => v.param === "ins_thk")!;
assert.equal(iec.status, "MISSING");
for (const v of item.values) {
  assert.ok(v.status === "MISSING" ? v.value === "" && v.flag : v.sourceType && v.sourceRef, `${v.param}: every value has a source or is flagged`);
}

// Client copy: four columns, flagged and missing values blank. Internal draft: six columns, never a Status column (user, 15-Dec-26).
const [client] = toTables([item], "client");
const [internal] = toTables([item], "internal");
assert.equal(client.rows[1].cells.length, 4);
assert.equal(internal.rows[1].cells.length, 6);
assert.ok(internal.rows.flatMap((r) => r.cells.map((c) => c.text)).every((t) => t !== "Status" && !/^(OK|FLAGGED|MISSING)(:|$)/.test(t)), "no status in the internal draft");
const clientText = JSON.stringify(client);
assert.ok(!clientText.includes("9870.00"), "flagged BOM weight is not in the client copy");
assert.ok(!/FLAGGED|MISSING|SPEC_MASTER/.test(clientText), "no status or source in the client copy");
assert.ok(!JSON.stringify(internal).includes("9870.00"), "mass not asked: the BOM weight is not declared at all");

// Client format: the client's rows and wording, in the client's order.
const formatted = buildItem({ ...data, clientFormat: [
  { sl: "A.1", particulars: "Voltage class", unit: "kV", param: "kv" },
  { sl: "A.2", particulars: "Make of XLPE compound", unit: "", param: "" },
] });
assert.deepEqual(formatted.values.map((v) => [v.sl, v.particulars, v.value, v.status]), [
  ["A.1", "Voltage class", "", "MISSING"],
  ["A.2", "Make of XLPE compound", "", "MISSING"],
]);

// No ERP item proposed: nothing is read from the party's wording. Only the company name and the tender's own values appear.
for (const partyItemName of ["Power Cable - 18/30 (36) kV, 1C x 240 sq.mm. Copper conductor", "2C X 6Cable", "ACSR conductor 100 sqmm"]) {
  const bare = buildItem({
    ...data,
    erp: { ...data.erp, partyItemName, erpName: "", erpCode: "", stdLength: "500", unproposed: true },
    family: parseItem(partyItemName), spec: null, bom: null, typeTests: [],
    clientFormat: partyItemName.startsWith("Power") ? [
      { sl: "1", particulars: "Nominal voltage", unit: "kV", param: "kv", specified: "19/33 (36)", specifiedRef: "GTP.xlsx p.1" },
      { sl: "2", particulars: "4 hour test voltage", unit: "kV", param: "", specified: "54", specifiedRef: "GTP.xlsx p.1" },
      { sl: "3", particulars: "Manufacturer", unit: "", param: "manufacturer" },
    ] : undefined,
  });
  const filled = bare.values.filter((v) => v.value);
  // Without an ERP item only the company name and the tender's own values are filled (rule step 1: the spec value is the guarantee).
  assert.ok(filled.every((v) => (v.param === "manufacturer" && v.sourceType === "CONSTANT") || v.sourceType === "TENDER"), `${partyItemName}: only the company name and tender-sourced values`);
  assert.ok(!JSON.stringify(toTables([bare], "client")).match(/1\.1 kV|Not applicable|IS 1554|IS 7098|IS 398|500/), "no default from the party's wording reaches the client copy");
  assert.deepEqual(bare.flags, ["No ERP item proposed yet: only the tender's values are shown"]);
  if (bare.values.length === 3) {
    assert.deepEqual(bare.values.map((v) => [v.particulars, v.value, v.sourceType ?? ""]), [["Nominal voltage", "19/33 (36)", "TENDER"], ["4 hour test voltage", "54", "TENDER"], ["Manufacturer", MANUFACTURER, "CONSTANT"]], "the client form's specified value is the tender spec value (rule step 1)");
  }
}
});

test("Generate again studies the docket again only when a document came since the last run", () => {
  const f = (name: string, sha?: string) => ({ name, sha, pages: ["text"] });
  const last = { items: "A", files: { a: {} }, docs: ["a", "b"], rules: GTP_RULES, complete: true };
  assert.equal(studyAgain([f("TS.pdf", "a")], "A").kind, "first");
  assert.deepEqual(studyAgain([f("TS.pdf", "a"), f("photo.jpg", "b")], "A", last), { kind: "unchanged", names: [] });
  assert.deepEqual(studyAgain([f("TS.pdf", "a"), f("Corrigendum-1.pdf", "c")], "A", last), { kind: "new", names: ["Corrigendum-1.pdf"] });
  assert.deepEqual(studyAgain([f("TS.pdf", "a"), f("slow.pdf")], "A", last), { kind: "unchanged", names: ["slow.pdf"] }, "a file that did not download is named, not taken as new");
  assert.equal(studyAgain([f("TS.pdf", "a")], "A", { ...last, complete: false }).kind, "continue", "the last run left a document unread");
  assert.equal(studyAgain([f("TS.pdf", "a")], "A", { ...last, rules: "older" }).kind, "continue", "older value rules: made again from what was read");
  assert.equal(studyAgain([f("TS.pdf", "a")], "A\nB", last).kind, "continue", "other items");
});
