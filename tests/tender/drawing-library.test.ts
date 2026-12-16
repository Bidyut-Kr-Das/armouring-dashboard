// Saved CSDs and drum drawings (user, 16-Dec-26): made once, selected again by item code or specification.
import { expect, test, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import type { Db } from "../../lib/tender/sql.ts";
import { schemaSql } from "./_schema.ts";
import { csdKeys, findSaved, saveDrawing, uploadSaved } from "../../lib/tender/drawing-library.ts";
import { csdSpec } from "../../lib/tender/csd.ts";
import { addItem, createEnquiry } from "../../lib/tender/enquiry-write.ts";
import { requestItemDocument, savedForDocket } from "../../lib/tender/item-docs.ts";
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const pg = new PGlite();
const db = pg as unknown as Db;
const NAME = "4 CORE X 240 SQ. MM. CC/AL/ARD - STRIP (XLPE)";
const typed = { insThk: "1.7", innerThk: "0.5", outerThk: "2.2", armour: "4 x 0.8 strip", conductorDia: "18.5" };
const ME = { email: "a@example.com", role: "admin" };

test("a drawing is selected by specification, with dimensions only when they match", async () => {
  await pg.exec(schemaSql());
  const full = csdKeys(csdSpec(NAME, typed), null, true);
  const thicker = csdKeys(csdSpec(NAME, { ...typed, outerThk: "2.40" }), null, true);
  const blank = csdKeys(csdSpec(NAME, {}), null, false);
  expect(csdKeys(csdSpec(NAME, { ...typed, outerThk: "2.20" }), null, true)).toEqual(full); // 2.2 = 2.20
  expect(thicker.spec).toBe(full.spec);
  const id = await saveDrawing(db, { kind: "CSD", code: "AB1", name: NAME, docket: "D-1", keys: full, withDims: '<p class="draftnote">Docket D-1 - Alpha EPC.</p>', withoutDims: "plain" });
  expect(await saveDrawing(db, { kind: "CSD", code: "ab1", name: NAME, docket: "D-2", keys: full, withDims: "x", withoutDims: "x" })).toBe(id); // once
  expect(await findSaved(db, "CSD", "OTHER", full)).toMatchObject({ id, exact: true });
  expect(await findSaved(db, "CSD", "OTHER", thicker)).toMatchObject({ id, exact: false });
  expect(await findSaved(db, "CSD", "AB1", { spec: "", dims: "" })).toMatchObject({ id, exact: false });
  expect(await findSaved(db, "CSD", "", { spec: "", dims: "" })).toBeNull();
  expect(blank.dims).toBe("");
  expect((await db.query("SELECT with_dimensions AS c FROM drawing_library")).rows[0].c).not.toContain("Alpha");

  // Drive: a failure keeps its reason; the next try uploads what is missing, once
  const put = vi.fn(async (name: string) => `https://drive/${name.includes("without") ? "plain" : "dims"}`);
  const pdf = async () => new Uint8Array([1]);
  await uploadSaved(db, id, pdf, async () => { throw new Error("no folder"); });
  expect((await db.query("SELECT drive_error AS e FROM drawing_library")).rows[0].e).toBe("no folder");
  await uploadSaved(db, id, pdf, put);
  await uploadSaved(db, id, pdf, put);
  expect(put).toHaveBeenCalledTimes(2);
  expect(await findSaved(db, "CSD", "AB1", full)).toMatchObject({ withUrl: "https://drive/dims", withoutUrl: "https://drive/plain" });

  // a drum drawing needs the same dimensions
  await saveDrawing(db, { kind: "DD", code: "AB1", name: NAME, docket: "D-1", keys: { spec: full.spec, dims: "drum|50|500" }, withDims: "ga", withoutDims: null });
  expect(await findSaved(db, "DD", "AB1", { spec: full.spec, dims: "drum|50|1000" })).toBeNull();
  expect(await findSaved(db, "DD", "ZZ", { spec: full.spec, dims: "drum|50|500" })).toMatchObject({ exact: true });
});

test("a CSD drawn on one docket is offered on the next docket of the same item", async () => {
  await pg.exec("DROP SCHEMA public CASCADE; CREATE SCHEMA public;" + schemaSql());
  const line = async (party: string) => {
    const { docketNo } = await createEnquiry(db, { party_name: party, csd_requirement: "Required" }, "mail-ingest");
    return { docketNo, id: (await addItem(db, docketNo, { party_item_name: NAME, qty: 3, unit: "KM" }, "mail-ingest")).id };
  };
  const a = await line("Alpha EPC"), b = await line("Beta");
  expect((await savedForDocket(db, b.docketNo))[b.id]).toBeUndefined();
  const made = await requestItemDocument(db, ME, a.id, "CSD", typed);
  expect(made.ok && made.savedId).toBeTruthy();
  expect((await savedForDocket(db, b.docketNo))[b.id].CSD).toMatchObject({ exact: false, docket: a.docketNo });
  await requestItemDocument(db, ME, b.id, "CSD", typed);
  expect((await savedForDocket(db, b.docketNo))[b.id].CSD).toMatchObject({ exact: true });
  expect((await db.query("SELECT count(*)::int AS n FROM drawing_library")).rows[0].n).toBe(1);
});
