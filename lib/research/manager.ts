// AI Research Manager (Deepak, 23-Dec-26). Serves the GTP Manager, the CSD Manager and costing alike.
// - It only WRITES prompts for outside AI tools (Gemini, DeepSeek, Manus, ChatGPT ...). It never runs them itself:
//   an employee opens the prompt, runs it, and brings the answer back to the Manager who asked.
// - An outside AI's answer never becomes a GTP / CSD value. It only points to the standard and clause to read; the value is
//   taken only from the real standard or the party's document (rules A1, D2).
// - Every prompt asks for the standard's number, edition and clause, and says "not found" rather than guessing.

export type ResearchNeed =
  | { kind: "value"; what: string; unit?: string; cable?: string; standards: string[]; why?: string }
  | { kind: "standard"; standard: string; cable?: string };

const RULES = [
  "Answer only from published standards or the named document. Give the standard's number, edition (year) and clause / table for every figure.",
  "If the standard does not state it, say \"not stated\". Do not estimate, and do not take it from a manufacturer's catalogue unless asked.",
  "Quote at most one short line; otherwise give the figure and the clause.",
  "End with: the exact clause to open in the standard to confirm.",
];

/** The prompt an employee runs in an outside AI tool. */
export function researchPrompt(n: ResearchNeed): string {
  const cable = n.cable ? ` for this cable: ${n.cable}` : "";
  const head = n.kind === "standard"
    ? `Find what ${n.standard} requires${cable}, as it bears on a cable's Guaranteed Technical Particulars (GTP). List each requirement with its clause / table: construction, dimensions, tolerances, test values.`
    : `Find the value of "${n.what}"${n.unit ? ` (${n.unit})` : ""}${cable}.${n.standards.length ? ` Search only in these standards, which the buyer's specification refers to: ${n.standards.join(", ")}.` : ""}${n.why ? ` Context: ${n.why}.` : ""}`;
  return [head, "", "Rules:", ...RULES.map((r, i) => `${i + 1}. ${r}`)].join("\n");
}

/** Shown next to every prompt: how the answer may be used. */
export const RESEARCH_USE = "Run this prompt in Gemini, DeepSeek, Manus or another AI yourself, then read the clause it names in the real standard. Only the standard's own text may go into the GTP.";
