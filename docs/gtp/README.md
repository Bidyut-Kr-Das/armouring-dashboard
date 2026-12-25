# GTP and CSD rules (source of truth for the GTP / CSD Managers)

Copied from the claude.ai Project "LASER – Costing & BOM" on 24 Dec 2026. The Project docs are kept by Claude as the MD
(Deepak Goel) decides each rule; this folder is the copy the code follows. When a rule changes there, change it here in
the same pull request as the code. A reference in these files to `claude/<NAME>.md` means the file of the same name here.

| File | What it holds |
|---|---|
| GTP_VALUE_SOURCE_RULE.md | Rules by GTP type: A (tender / quotation), B (approval), D1-D4 design economy, source order, IS 7098-2 quick reference |
| GTP_MANAGER.md | GTP Manager and Executive: roles, guardrails (Manager), harness (Executive), skills, tools, 14-point checklist, decided values, ENQ-21909 test |
| GTP_MANAGER_TRAINING.md | Every correction the MD has taught the GTP Manager, proposed points, parallel runs |
| CSD_MANAGER.md | CSD Manager and Executive: token, drawing standard, checklist, error log |
| AI_RESEARCH_MANAGER.md | Prompts for outside AI tools: written only, run by a person, never a value |
| DOCUMENTS_NEEDED.md | Standards and company data we still need (rule D4) |

Where the code follows them:
- `lib/gtp/manager.ts`: GTP Manager (token, checklist, release).
- `lib/gtp/generate-for-record.ts`: release guardrail on the party copy and the GTP mail.
- `lib/gtp/harness.ts`: Executive harness (85% armour coverage, tape overlap, IEC 60949 SC, nominal floor).
- `lib/research/manager.ts`: AI Research Manager prompts.
- `lib/tender/csd.ts`, `lib/tender/csd-manager.ts`: CSD Executive and Manager.
