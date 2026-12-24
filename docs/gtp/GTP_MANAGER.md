# GTP Manager

Laser Power & Infra Limited · Set up by Deepak Goel (MD) · 22 Dec 2026 · Updated 23 Dec 2026 · Status: in the app as pull request #10 (waiting for the team's check)

## 1. The two roles

The GTP is never checked by the one who made it (same way as the CSD Manager, claude/CSD_MANAGER.md).

### 1.1 GTP Manager – responsibilities
- Fixes the GTP type first: Tender / Quotation, Approval, Production floor or Indicative (rules A, B and the proposed C / D in claude/GTP_VALUE_SOURCE_RULE.md).
- Asks every open point together in one **clarification token**:
  - the GTP type;
  - every row the draft left without a source: give the value, or leave it blank and flagged;
  - a copy of every standard the party's spec refers to that we don't hold (rule D4). Each one also goes on claude/DOCUMENTS_NEEDED.md.
- Instructs the GTP Executive when the docket has no finished draft.
- Checks the draft against its checklist (sec. 2); releases only a GTP that passes every point (RELEASED), else SENT BACK with the fault list.
- **Every mistake found, every time, is added to the checklist**, so it is not repeated.
- Technical answers are given only after a full check against the standards, with clause and calculation. Never a rushed answer (MD, 22 Dec 2026).

### 1.2 Guardrails (on the Manager, MD 23 Dec 2026)
- The guardrails sit on the Manager, because the Manager releases. The Executive gets the same rules from the start, but the Manager is the final stop.
- A GTP the Manager has not RELEASED cannot go to the party: the party's PDF copy and the GTP mail are both blocked in the app.
- Released means this very draft: if the draft changes after release, it must be checked again.
- No override: open questions or a SENT BACK result must be cleared first. The internal draft copy stays open for checking.

### 1.3 GTP Executive – responsibilities
- Is the AUTO GTP run: makes the draft only on the Manager's instruction, and redraws on the Manager's fault list.
- Reads the party's tender / spec, its GTP format, and every standard the spec refers to (IS, IEC, ASTM, IEEE, NEMA, BS, EN…).
- Fills only the rows the party's format asks for (rule A8). Adds nothing extra: no duct / trench current, overall diameter or weight unless asked.
- Gives every value with its source: party table, spec clause, standard clause, calculation or company constant.
- Copies party values exactly (rules A2, A3), including voltage / frequency variation and embossing text.
- Where the customer has not fixed a value, proposes the lowest figure it can justify (rules D1, D3), with calculation and clause.
- Proposes only what the referred standards and the party's spec allow (rule D2). No size or option they don't provide.
- Leaves a row blank and flagged when no source is found. Never guesses.

### 1.4 Harness (on the Executive, MD 23 Dec 2026)
The Executive works only inside this, so it can't pick up a value from outside:
- **Inputs:** the party's tender / spec, its GTP format, and the standards the spec refers to (no masters or Laser habit for a tender GTP).
- **Decided values:** armour coverage minimum 85%; copper tape overlap minimum 10%; never under the spec / IS nominal thickness.
- **Calculation tools** (lib/gtp/harness.ts):
  - armour strip / wire count at 85% coverage, rounded up so coverage is at least 85%, never more than fit side by side;
  - copper tape screen area (lapped tape);
  - screen / armour short-circuit rating, IEC 60949 adiabatic (copper K 226, beta 234.5), with working shown;
  - check that a thickness is not under nominal.
- Every calculated value carries its working, so the Manager can recalculate it.

### 1.5 Skills
| Skill | Executive | Manager |
|---|---|---|
| Read the party's spec, GTP format and referred standards | Yes | Yes (to check) |
| Read IS tables (conductor, insulation, sheath, armour) | Yes | Yes |
| Calculations: armour count, weights, diameters, SC ratings, derating | Yes | Yes (recalculate every key value) |
| Optimisation: lowest justifiable figure | Yes | Checks it was done |
| Fill the party's format exactly, nothing extra (A8) | Yes | Checks it |
| Ask: clarification token | No | Yes |
| Write AI research prompts | No | Yes, through the AI Research Manager |

### 1.6 Tools
| Tool | Executive | Manager |
|---|---|---|
| Spec / PDF reader, standards library | Yes | Yes |
| Calculation tools (harness) | Yes | Yes |
| Fill GTP in the party's format | Yes | No |
| Checklist run, compare with real / old GTP | No | Yes |
| Clarification token, add mistake to checklist | No | Yes |
| Release (guardrail) | No | Yes |
| Send mail / message to the party | **No** | **No**: only after the MD's or Puja's approval |

## 2. Checklist

| # | Check | Automatic |
|---|---|---|
| 1 | Company name "Laser Power & Infra Limited" (not Ltd, Pvt or Laser Electric) | Yes |
| 2 | Every value given has a source | Yes |
| 3 | Every blank row is flagged | Yes |
| 4 | Tender GTP: only the party's documents and the standards they refer to used (rule A1) | Yes |
| 5 | Tender GTP: the party's table value copied exactly (rules A2, A3) | Yes |
| 6 | Tolerances and variations written as per cent (−2%, not -0.02) | Yes |
| 7 | Voltage and frequency variation exactly as the spec | Learned (ENQ-21909) |
| 8 | Embossing text exactly as the spec, company name right | Learned (ENQ-21909) |
| 9 | Number of armour strips / wires matches the design, at the company minimum coverage (sec. 3) | Learned (ENQ-21909) |
| 10 | SC ratings of screen and armour show their basis (method, area, temperatures, time) | Learned (ENQ-21909) |
| 11 | Every proposal is inside the party's spec and every standard it refers to (IS, IEC, ASTM…), with the clause cited | Yes (D2) |
| 12 | Every price-bearing value the customer did not fix is optimised to the lowest justifiable figure | Yes (D1, D3) |
| 13 | Every referred standard we don't hold is asked for and listed on DOCUMENTS_NEEDED | Yes (D4) |
| 14 | Only rows the party's format asks for are filled; nothing extra added | Learned (A8) |

Learned points are ticked by a person on the GTP until they can be checked automatically.

## 3. Decided design values (MD)

| Item | Decision | Date |
|---|---|---|
| Armour coverage | Company minimum **85%**. Strips / wires counted at 85% coverage (IS 7098-2 cl. 17.1.1 sets no %) | 22 Dec 2026 |
| XLPE insulation | Never below the spec / IS nominal. 33 kV (earthed): 8.8 mm average, thinnest point 7.82 mm. No optimisation here | 22 Dec 2026 |
| Copper tape overlap | 10% minimum (common figure in other standards; IS and JBVNL silent) | 22 Dec 2026 |

## 4. First test: ENQ-21909-25-26 (JBVNL 3C × 300 sq mm 33 kV), 22 Dec 2026

AI GTP against Sunilji's real GTP ("REV GTP-21909.xlsx"). MD: all other data in the real GTP is right.

| # | Point | Result |
|---|---|---|
| 1 | Voltage / frequency variation ±10% / ±5% vs spec cl. 1.5.10.1 (+10% −15% / ±3%) | Mistake in real GTP: copy the spec |
| 2 | Embossing "LASER ELECTRIC" | Allowed only if it is a trade-mark on our BIS licence (IS 7098-2 cl. 21.1). Mail sent; replies due 24 Dec 2026 |
| 3 | "LTD" for "Limited" | Mistake |
| 4 | Armour strips 58 (about 88% coverage) | JBVNL format row 9.04 asks for it. At 85%: about **56 strips** |
| 5 | Screen SC rating 0.58 kA | Our calculation (IEC 60949 adiabatic, 0.03 mm tape, 10% overlap, 80 → 200°C, 3 s): about 0.91 kA for 3 cores. Basis must be shown |
| 6 | Duct / trench current 317 A | Not asked in the format: drop (A8) |
| 7 | Overall diameter 96 ± 2 mm vs about 94 mm calculated | Use the calculated figure |
| 8 | Quantity tolerance "-0.02" | Write −2% |
| 9 | XLPE 8.8 mm, inner sheath 0.7, outer sheath 3.0 | Same as spec / IS |

## 5. Open points
- **Copper tape thickness:** may we offer 0.02 mm instead of 0.03 mm? Screen SC would still be about 0.6–0.7 kA (3 cores). NEMA WC5 official copy needed to confirm (on DOCUMENTS_NEEDED).
- Inner and outer sheath (ENQ-21909), checked 23 Dec 2026: the JBVNL spec (cl. 1.5.5) fixes no thickness, only "adequate". The real GTP's 0.7 mm inner and 3.0 mm outer are already the IS 7098-2 values for this size, so there is no room below them in the GTP.
- Embossing: decide after the 24 Dec 2026 replies.
- Pull request #10 (now with the release guardrail) to be checked and merged by the team; then add the 85% coverage and the A8 check to the app.
- Approval-type checks (rule B proposals) to be added.
- Final rules to go to Puja and Asmita only after the MD's discussion is complete.
