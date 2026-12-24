# AI Research Manager

Laser Power & Infra Limited · Set up by Deepak Goel (MD) · 23 Dec 2026 · Status: in the app with pull request #10

## Role
- Writes prompts for outside AI tools (Gemini, DeepSeek, Manus, ChatGPT and others) when a Manager needs information we don't have.
- Serves every Manager: GTP Manager, CSD Manager, costing.
- **Never runs the prompts itself.** An employee opens the prompt, runs it in the AI tool, and brings the answer back to the Manager who asked.

## Rules
1. The outside AI's answer never becomes a GTP or CSD value. It only points to the standard and clause to read.
2. A value is taken only from the real standard or the party's document (rules A1, D2).
3. Every prompt asks for the standard's number, edition and clause for each figure.
4. Every prompt tells the AI to say "not stated" rather than guess, and not to use catalogues unless asked.
5. Where the party's spec refers to standards, the prompt searches only in those.
6. If the answer names a standard we don't hold, it goes on claude/DOCUMENTS_NEEDED.md (rule D4).

## In the app
- In the GTP Manager's clarification token, every open question has an "AI research prompt" with a Copy button.
  - For a missing value: what, unit, cable, and the standards the spec refers to.
  - For a standard we don't hold: what it requires for the GTP, clause by clause.
- Code: lib/research/manager.ts (researchPrompt, RESEARCH_USE).

## Open points
- Add the same prompts to the CSD Manager's token and to costing.
- A place for the employee to paste the AI's answer and the clause, so the Manager can see it.
