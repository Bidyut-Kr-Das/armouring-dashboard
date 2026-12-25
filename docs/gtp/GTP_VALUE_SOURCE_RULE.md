# GTP value-source rule (fixed by Puja, 11 Dec 2026; rules by GTP type added 18 Dec 2026)

Applies to every Laser cable GTP made by Claude or the GTP tool. Every GTP carries its type, and each type follows its own rule set:
A. Tender / Quotation GTP (below) · B. Approval GTP (submission for approval / contract stage) · Production floor and Indicative GTP: rules to be added.

## A. TENDER / QUOTATION GTP – RULES (fixed by Puja, 18 Dec 2026)

Purpose: GTP sent with the offer. Must comply with the tender exactly.

1. Source: only what comes from the party (TS, GTP schedule, BOQ, amendments) and the IS it names.
   Not used: Sunilji's earlier GTP values, Specification Master, ERP item list, BOM / SFG, type test list.
2. Where the party's GTP table gives a value, copy it exactly as written, including words like
   "(Min.)", "(Max.)" and units. Example: armour strip "4.0x0.8 (Min.)" stays "4.0x0.8 (Min.)".
3. No IS tolerance is added where the party's table states its own value.
4. IS is used only where the party's documents give no value; cite IS number, table and row.
5. Same value in different words across party documents is NOT a conflict: take the GTP schedule's wording.
   Only a real difference (number, material, type) is a conflict; list it for the tech team.
6. No value found: leave blank and flag. Never guess.
7. Outer sheath, fire properties, markings: exactly as the spec (e.g. "FRLS PVC ST-2" where the spec asks FRLS).
8. Give only what the party's GTP format asks for. Do not add rows or values it does not ask for
   (e.g. overall diameter, weight). Such values stay in the CSD / our calculation and go into the GTP
   only where the party's format asks for them. (Deepak, 22 Dec 2026; seen in ENQ-22064, where
   Sunilji's GTP gives no overall diameter because the format does not ask for it.)

### Design economy (Deepak, 22 Dec 2026)
D1. Where the party's documents do not fix a quantity that costs money (e.g. number of armour strips or wires), design for the
    lowest number we can justify: efficient strip / wire choice and layout, not a habit figure. Every such figure carries its
    calculation and the IS clause it rests on. Example: IS 7098-2:2011 cl. 17.1.1 asks armour "as closely as practicable" and
    gives no coverage %; the coverage taken must be stated and defensible.
D2. Every proposal (design optimisation, benefit, alternative) stays inside the party's spec and the standards it refers to:
    IS, and also ASTM, IEC, BS, EN or any other standard the spec's clauses name. Never propose a size, material or option
    those standards do not provide (e.g. a strip width other than the IS one). Each proposal cites its standard and clause;
    a proposal without one is not made (Deepak, 22 Dec 2026).
D3. Commercial benefit first: wherever a value can be given for commercial benefit, the optimisation MUST be done, unless the
    customer says that value is to be given. Any item that changes the price and that the client has not made compulsory today
    is designed for the lowest value the referred standards allow (or a calculation), and only then is the GTP made (Deepak, 22 Dec 2026).
D4. If the text of a standard or spec the party refers to is not available, demand it (the GTP Manager's token asks for the copy);
    no value is taken from a standard we cannot read (Deepak, 22 Dec 2026).
    Hard gate: the GTP Manager's harness checks (in the app, pull request #10) fail a GTP that uses a standard the party does
    not refer to, or a habit / master figure on a price-bearing row the party does not fix.

### Proposed – under discussion, not final (Deepak, 22 Dec 2026)
P1. CSD sent with the offer: follow Laser's standard CSD practice and show only the layer names,
    with no thickness, diameter or source. Show figures only where the party specifically asks for them.
    The CSD with figures is kept for internal checking only.
P2. Overall diameter: not shown on the CSD sent with the offer, unless the party asks for it.

## B. APPROVAL GTP – RULES (submission for approval / contract stage) (fixed by Puja, 18 Dec 2026)

Purpose: take every benefit the clauses allow, while staying compliant.

1. Start from the quoted Tender / Quotation GTP. Every change is a proposal on one row.
2. Where a clause says the value is "as per IS" (e.g. armour strip to IS 3975), propose the IS limit
   with the IS tolerance (e.g. 4.0x0.8 ±10%).
3. If the party's GTP table or the order states its own figure (e.g. "(Min.)"), the change is still proposed
   but marked "Deviation from GTP table – client acceptance needed", quoting both clauses.
4. Offer at the limit the spec allows (min thickness, max resistance), not a safer value from habit.
5. Where an alternative material or construction is allowed, propose the one cheaper / easier for us.
6. Use drum length and quantity tolerances given in the spec (e.g. ±5% per drum, ±2% total quantity).
7. "Optional" / "if required" tests or features: "Not offered", unless the order asks for them.
8. Never change:
   - rows where the spec allows no negative tolerance (e.g. conductor cross-section, insulation thickness);
   - safety and fire properties (FRLS values);
   - anything fixed by the PO / LOI technical annexure;
   - any value not covered by our type test report.
9. Order of authority: PO / LOI and its technical annexure > tender spec > IS.
10. Every proposal shows: clause and page quote, the benefit, and Puja's Accept / Reject.
    Only accepted changes go into the client's PDF.

---
The general source order below (11 Dec 2026) applies where sections A and B do not say otherwise.

## Before writing any value
Study the docket's tender spec (technical section + GTP schedule), every IS/IEC it references, and any related documents (utility's other specs, amendments).

## Order of sources for each value
1. **Tender spec** – take the value from the spec clause. Cite the clause (e.g. "Spec cl. 12.0").
2. **IS / IEC table or clause** – if the spec gives no value, take it from the referenced standard. For thickness tables, pick the row using the **calculated diameter under that layer** (IS 10462-1 fictitious/calculated method). Cite table + row (e.g. "IS 7098-2 Table 7 row xii, dia under sheath 97.5 > 75").
3. **Calculation** – derived values (diameters, weights, R/X/C, SC ratings). Mark "CALC" and state the method.
4. ~~Laser practice~~ – **withdrawn for the Auto GTP (Puja, 18 Dec 2026).** Sunilji's earlier GTP values and the masters (Specification Master, ERP item list, BOM / SFG, type test list) are **not** taken as a source. If the tender spec (including the party's GTP schedule) and IS do not give a value, it stays blank and flagged. Only Laser's fixed company details (name, works) are filled.

Never fill a value from habit or a guess. If no source is found, leave it blank and flag it.

## Output format
Every GTP row carries a **Source / basis** column. Revised GTPs are saved as a new Rev file next to the old one; the old file is not overwritten.

## IS 7098-2:2011 quick reference (verified from the standard)
- **Table 4 – insulation nominal:** 6.35/11 kV 3.6; 11/11 kV (UE) 5.5; 12.7/22 kV 6.0; 19/33 kV 8.8. Min = tn − (0.1 + 0.1·tn).
- **Table 5 – inner sheath min, by dia over laid-up cores:** ≤25: 0.3 · 25–35: 0.4 · 35–45: 0.5 · 45–55: 0.6 · >55: 0.7.
- **Table 6 – armour, by dia under armour:** method (i) 0.8 strip for all >13 mm; method (ii) ≤13: 1.4 wire; 13–25: 0.8 strip / 1.6 wire; 25–40: 0.8 / 2.0; 40–55: 1.4 / 2.5; 55–70: 1.4 / 3.15; >70: 1.4 / 4.0. Both methods are permitted – spec decides.
- **Table 7 – outer sheath min (armoured, cl. 18.3.2), by dia under sheath:** ≤15: 1.24 · 15–25: 1.40 · 25–35: 1.56 · 35–40: 1.72 · 40–45: 1.88 · 45–50: 2.04 · 50–55: 2.20 · 55–60: 2.36 · 60–65: 2.52 · 65–70: 2.68 · 70–75: 2.84 · >75: 3.00.
- Not fixed by IS 7098-2: semicon screen thickness, copper tape thickness ("as agreed").

## Errors this rule fixed (22040 Rev0 → Rev1)
- Outer sheath 2.68 (wrong row) → 3.0 min (Table 7 row xii).
- Inner sheath 0.8 → 0.7 min (Table 5 row v).
- Screens / copper tape labelled "spec" though spec was silent → Laser practice 0.4 / 0.4 / 0.03.
- Weight typo 125,640 → ≈12,500 kg/km (calc).
