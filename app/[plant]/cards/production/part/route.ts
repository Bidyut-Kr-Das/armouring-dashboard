import { cachedCards5, cachedIssues } from "@/lib/cached";
import { dbFor } from "@/lib/db";
import { loadPartInput } from "@/lib/cards/parts/load";
import { renderPart } from "@/lib/cards/parts/render";
import { readLive } from "@/lib/cards/parts/sfg-live";
import { plantOf } from "@/lib/plant-request";

// Parts 10–15 of the Production Card (MD 12-Dec-26) as their template HTML: opened from the Production Cards folder,
// printed by app/cards/pdf (card=p-10 … p-15). ?part=10..15&issue=<id> (newest issue when unset).
export async function GET(req: Request, { params }: { params: Promise<{ plant: string }> }) {
  const plant = await plantOf(params);
  const q = new URL(req.url).searchParams;
  const no = Number(q.get("part"));
  if (!Number.isInteger(no) || no < 10 || no > 15) return new Response("Part must be 10 to 15", { status: 400 });
  const asked = q.get("issue");
  const issues = await cachedIssues(plant);
  const issue = asked ? issues.find((i) => String(i.id) === asked) : issues[0];
  const data = issue && (await cachedCards5(plant, issue.id));
  if (!data) return new Response("No such card issue", { status: 404 });
  const input = await loadPartInput(dbFor(plant), data);
  input.header.plant = plant;
  // Parts 10, 11, 13 read their actuals live from the remote SFG; Kharagpur godowns only.
  if (plant === "kgp" && [10, 11, 13].includes(no)) input.live = await readLive();
  return new Response(renderPart(no, input), { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
