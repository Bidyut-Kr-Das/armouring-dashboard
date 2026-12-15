"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { addFiles, reloadReal, removeFile, saveField, saveTitleBlock, type Fail, type GtpUser } from "@/lib/gtp/desk";
import { gtpFileInfo, removeGtpFile } from "@/lib/gtp/files";
import { readRealGtpSheet } from "@/lib/gtp/real-sheet";
import { prismaDb } from "@/lib/tender/sql";

// The GTP page's small writes (lib/gtp/desk.ts checks the edit.gtp right on each). The table is read fresh on every view
// (app/gtp/page.tsx), so nothing cached is cleared here; the page asks for its rows again after a change.

/** null = saved; otherwise why not. */
async function act(fn: (user: GtpUser) => Promise<{ ok: true } | Fail>): Promise<string | null> {
  try {
    const r = await fn((await auth())?.user);
    return r.ok ? null : r.error;
  } catch (e) {
    console.error("[GTP]", e);
    return "Could not save. Try again.";
  }
}

/** A typed cell of the table (Reference No/LOI No/PO No, Project). */
export const saveGtpField = async (id: string, column: string, value: string) => act((user) => saveField(prismaDb(db), user, id, column, value));
export const saveGtpTitleBlock = async (id: string, mode: string, rows: { label: string; value: string }[]) => act((user) => saveTitleBlock(prismaDb(db), user, id, mode, rows));
/** Records Excel files the browser has just put in the store through /api/gtp/upload. */
export const addGtpFiles = async (id: string, files: { pathname: string; name: string }[]) => act((user) => addFiles(prismaDb(db), user, id, files, gtpFileInfo));
export const dropGtpFile = async (attachmentId: string) => act((user) => removeFile(prismaDb(db), user, attachmentId, removeGtpFile));

/** "Reload Real GTPs" (user, 15-Dec-26): the Real GTP list from the GTP sheet now, as the daily job does. */
export const reloadGtpReal = async () => act((user) => reloadReal(prismaDb(db), user, readRealGtpSheet));
