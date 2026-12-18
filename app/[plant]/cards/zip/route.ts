import { cachedCards5, cachedIssues, cachedSupply } from "@/lib/cached";
import { attachment, printPdf, zip } from "@/lib/cards/pdf";
import { buildModel } from "@/lib/cards/v5/model";
import { machineCards, no2File } from "@/lib/cards/v5/no2";
import { cardsFor, card5File, PART3 } from "@/lib/cards/v5/render";
import { rmjList } from "@/lib/cards/v5/supply3";
import { plantOf } from "@/lib/plant-request";

// Every card of one issue as PDFs in one zip, in the folders of the issued Card No. 2 on Drive (28-Nov-26):
// "Part n - <card>/…"; cards 4–8 split into "1 For process head", "2 For machine", "3 For inspection".
export const maxDuration = 300;

export async function GET(req: Request, { params }: { params: Promise<{ plant: string }> }) {
  const plant = await plantOf(params);
  const q = new URL(req.url).searchParams;
  const asked = q.get("issue");
  // One card's files only (user, 18-Dec-26): the whole set in one ZIP ran the Vercel function out of memory.
  const only = q.get("card");
  const issues = await cachedIssues(plant, );
  const issue = asked ? issues.find((i) => String(i.id) === asked) : issues[0];
  const data = issue && (await cachedCards5(plant, issue.id));
  if (!data) return new Response("No such card issue", { status: 404 });
  const m = buildModel(data);
  const rmj = rmjList(m, await cachedSupply(plant, data.issue.id));
  const page = (q: Record<string, string>) => new URL(`/${plant}/cards/production/v5?${new URLSearchParams({ issue: String(data.issue.id), ...q })}`, req.url).href;
  const files = cardsFor(plant).filter((c) => (!only || String(c.no) === only) && (c.no < 4 || data.r2.sections.some((x) => x.cardNo === c.no))).flatMap((c) => {
    const s = data.r2.sections.find((x) => x.cardNo === c.no);
    // ASCII hyphen, not Drive's en dash: older Windows unzip garbles non-ASCII folder names.
    const part = `Part ${c.shown ?? c.no} - ${s?.title ?? c.folder ?? c.fileKey}`;
    const head = { name: `${part}/${s ? "1 For process head/" : ""}${card5File(c.no, data, plant)}.pdf`, url: page({ card: String(c.no) }) };
    // Part 3 as the issued Card No. 3 folder: issue card, drum assembly, supply plan, then the justifications in their own folder.
    if (c.no === 3)
      return [
        head,
        ...PART3.map((p) => ({ name: `${part}/${p.file(data.issue.cardNo, plant)}.pdf`, url: page({ card: "3", view: p.view }) })),
        ...rmj.map((x) => ({ name: `${part}/Raw Material Requirement Justification/${x.key}.pdf`, url: page({ card: "3", view: "rmj", machine: x.key }) })),
      ];
    if (!s) return [head];
    return [
      head,
      ...machineCards(m, c.no).map((mv) => ({ name: `${part}/2 For machine/${no2File(m, c.no, "machine", mv.name)}.pdf`, url: page({ card: String(c.no), view: "machine", machine: mv.name }) })),
      { name: `${part}/3 For inspection/${no2File(m, c.no, "insp")}.pdf`, url: page({ card: String(c.no), view: "insp" }) },
    ];
  });

  if (!files.length) return new Response("No such card", { status: 404 });
  try {
    // All pages at once; printPdf's pool caps how many Chrome prints together.
    const out = await Promise.all(files.map(async (f) => ({ name: f.name.replace(/[\\:*?"<>|]/g, "_"), data: await printPdf(f.url, req.headers.get("cookie")) })));
    const all = card5File(0, data, plant).replace(/^0_(\w+?)_Card0_/, "$1_Production_Cards_");
    const name = only ? card5File(Number(only), data, plant) : all;
    return new Response(zip(out), { headers: { "Content-Type": "application/zip", "Content-Disposition": attachment(`${name}.zip`) } });
  } catch (e) {
    return new Response((e as Error).message, { status: 502 });
  }
}
