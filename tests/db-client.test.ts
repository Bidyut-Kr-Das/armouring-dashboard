// lib/db.ts keeps one Prisma client per plant, made for the DATABASE_URL of that moment. A script loads its .env after
// this module is imported, so a client made at import time (no address yet) must not be the one handed out afterwards.
import { afterAll, expect, it } from "vitest";

const was = process.env.DATABASE_URL;
afterAll(() => {
  if (was === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = was;
});

it("hands out one client per plant, and a new one when the database address changes", async () => {
  delete process.env.DATABASE_URL; // as in a script, before its process.loadEnvFile
  const { dbFor } = await import("../lib/db.ts");
  const early = dbFor("kgp");
  process.env.DATABASE_URL = "postgres://u:p@127.0.0.1:1/one";
  const a = dbFor("kgp");
  expect(a).not.toBe(early);
  expect(dbFor("kgp")).toBe(a); // not a new client, with connections of its own, on every call
  process.env.DATABASE_URL = "postgres://u:p@127.0.0.1:1/two";
  expect(dbFor("kgp")).not.toBe(a);
});
