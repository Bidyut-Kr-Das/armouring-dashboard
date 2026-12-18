import { db } from "@/lib/db";
import { prismaDb } from "@/lib/tender/sql";
import { costingFilesToUpload, uploadCostingFile } from "@/lib/tender/costing-files";
import { jobAuthorized, probe, unauthorized } from "@/lib/tender/sync/job-auth";
import { switchedOff } from "@/lib/connectors";

// The costing files on the office share, for the office scheduler (infrastructure ofelia/scripts/api/armouring-costing.sh);
// Authorization: Bearer JOB_SECRET. Text bodies, because the scheduler has only a shell and wget, which cannot post bytes.
//   POST            body: the share's listing, one relative path per line  ->  "<row id>\t<path>" per file to send
//   POST ?upload=1  body: one such line, then the file in base64           ->  the file in Google Drive, its link on the docket
// A file is at most about 1 MB (15-Dec-26: 1,669 files, 104 MB in all), well inside the 4.5 MB a request may carry on Vercel.
export const maxDuration = 300;

export const GET = probe;

export async function POST(req: Request) {
  if (!jobAuthorized(req)) return unauthorized();
  const off = await switchedOff("costing-files");
  if (off) return off;
  const text = await req.text();
  if (!new URL(req.url).searchParams.has("upload")) {
    const picks = await costingFilesToUpload(prismaDb(db), text.split(/\r?\n/));
    return new Response(picks.map((p) => `${p.id}\t${p.path}\n`).join(""), { headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  const end = text.indexOf("\n");
  const [id, path] = text.slice(0, end).trim().split("\t");
  if (end < 0 || !id || !path) return Response.json({ ok: false, error: 'the first line must be "<row id>\\t<path>"' }, { status: 400 });
  try {
    const r = await uploadCostingFile(prismaDb(db), id, path, Buffer.from(text.slice(end + 1), "base64"));
    if (!r.ok) console.warn(`[CostingFiles] ${path}: ${r.error}`);
    return Response.json(r, { status: r.ok ? 200 : r.status });
  } catch (e) {
    console.error(`[CostingFiles] ${path}: ${e instanceof Error ? e.message : e}`);
    return Response.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
