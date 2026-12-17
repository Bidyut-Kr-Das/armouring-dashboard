// Capital goods purchase – a vendor-search prompt run on the server (MD's word, 17-Dec-26): the same prompt the MD used to
// paste into ChatGPT / Gemini goes to Claude with web search, and the answer comes back to the app page. Server only.
// Rules kept from the prompts: real companies only, never an invented phone / e-mail / name, a source link per row.
// The answer is shown and saved as a 'App – Manager Runs' row for the manager to merge; nothing is written into a vendor
// tab and nothing is sent to anyone from here.
import Anthropic from "@anthropic-ai/sdk";

/** The model (never Fable: MD's standing rule). Override with KHG_SEARCH_MODEL. */
export const SEARCH_MODEL = process.env.KHG_SEARCH_MODEL || "claude-sonnet-5-5";
const key = () => process.env.KHG_ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY || "";
export const searchConfigured = () => !!key();

const SYSTEM = `You run vendor-search prompts for the purchase team of Laser Power & Infra Ltd (power cable and conductor maker, West Bengal, India), on their website.
You cannot open or edit their Google Sheet: the companies already in the named tabs are listed after the prompt, so skip them.
Search the web for real companies only. Never invent a company, person, phone number, e-mail or link; write "Not found" when you could not find a value. Every row carries the exact source URL where you found it.
Answer only with what the prompt asks for (paste-ready Markdown tables with the columns it names, in its order), then its summary line. No preamble.`;

export type SearchResult = { ok: true; text: string; model: string; searches: number } | { ok: false; message: string };

/** Run one prompt with web search. `known`: tab → companies already in the sheet (so the answer skips them). */
export async function runVendorSearch(prompt: string, known: Record<string, string[]>): Promise<SearchResult> {
  if (!searchConfigured()) return { ok: false, message: "Not configured: no Anthropic API key on this server." };
  const client = new Anthropic({ apiKey: key() });
  const have = Object.entries(known)
    .filter(([, n]) => n.length)
    .map(([t, n]) => `Tab "${t}" already has (${n.length}): ${n.slice(0, 400).join("; ")}`)
    .join("\n\n");
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: `${prompt}\n\n---\nCOMPANIES ALREADY IN THE SHEET (do not repeat them):\n${have || "(none read)"}` }];
  let searches = 0;
  try {
    // A server-side web search can pause a long turn: continue it, at most a few times.
    for (let i = 0; i < 4; i++) {
      const m = await client.messages
        .stream({ model: SEARCH_MODEL, max_tokens: 16000, system: SYSTEM, messages, tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 20 }] })
        .finalMessage();
      searches += m.usage?.server_tool_use?.web_search_requests ?? 0;
      if (m.stop_reason === "pause_turn") {
        messages.push({ role: "assistant", content: m.content });
        continue;
      }
      const text = m.content
        .filter((b): b is Anthropic.TextBlock => b.type === "text")
        .map((b) => b.text)
        .join("")
        .trim();
      return text ? { ok: true, text, model: SEARCH_MODEL, searches } : { ok: false, message: "The search gave no answer – try again." };
    }
    return { ok: false, message: "The search took too long – try again, or split the prompt." };
  } catch (e) {
    const s = (e as { status?: number })?.status;
    return { ok: false, message: s === 401 ? "The Anthropic API key on this server was refused." : s === 429 ? "Too many searches just now – try again in a minute." : "The search could not run just now – try again." };
  }
}

/** The vendor tabs a prompt names (by its exact tab names), so their companies can be passed as "already in the sheet". */
export const tabsNamed = (prompt: string, tabs: readonly string[]) => tabs.filter((t) => prompt.includes(`"${t}"`) || prompt.includes(`'${t}'`) || prompt.includes(`tab ${t}`));
