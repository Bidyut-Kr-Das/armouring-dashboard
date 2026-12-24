# CSD Manager

Laser Power & Infra Limited · Set up by Deepak Goel (MD) · 22 Dec 2026 · Status: draft, under discussion

## 1. Purpose and the two roles

A CSD (cable cross-section drawing) shows every layer of a cable in order. The work is split in two so that the drawing is never checked by the one who made it.

Both roles are to live in the app (armouring-dashboard), not outside it (Deepak, 22 Dec 2026).

### 1.1 CSD Manager – responsibilities
- Receives the request: docket / ERP item.
- Asks all questions first, before any drawing, together in one **clarification token**:
  - drawing number to be used;
  - colour or black and white;
  - with dimensions (thickness, diameter) or without;
  - party copy or internal copy;
  - any value the GTP / spec leaves open (semicon and copper tape thickness, filler solid / hollow, sheath colour, armour type);
  - other such questions as they come up (list grows).
- Waits for the token to be answered; the drawing is not started before that.
- Instructs the CSD Executive which item's CSD to make, with the answers.
- Checks the finished drawing against the checklist (sec. 6), on the drawing image.
- Sends faults back to the Executive; releases only a CSD that passes every point.
- **Every fault found, every time, is added to the Manager's checklist (sec. 6) and error log (sec. 7), so the same fault is not repeated.**
- Is responsible that the released CSD is right.

### 1.2 CSD Executive – responsibilities
- Makes a CSD only on the Manager's instruction.
- Follows the rules (sec. 3), skills (sec. 4) and tools (sec. 5).
- Redraws against the Manager's fault list until it passes.
- Does not check or release its own drawing.

### 1.3 Flow
- Request (docket / ERP item) → Manager.
- Manager raises clarification token → answers received.
- Manager instructs Executive → Executive draws.
- Manager checks → faults back to Executive → fault added to checklist.
- Pass → released (internal copy kept; party copy as per sec. 3.4) → Approved By filled by a person.

### 1.4 Clarification token – contents (proposed)
- Token no.
- Docket / ERP item.
- Raised by: CSD Manager; date.
- Addressed to.
- Questions, one per line, each with why it is needed (e.g. "copper tape thickness – GTP silent, IS does not fix it").
- Answers.
- Status: open / answered / closed.

## 2. Inputs

- ERP item name and code (e.g. FA1300004 – 3 CORE X 300 SQ. MM. AL/ARM - STRIP (XLPE) - 11 KV).
- The docket's tender spec and GTP (for a tender CSD).
- Laser's standard CSD of the item (app library `lib/tender/standard/csd.json`; 2,208 entries, of which 70 files do not open, 27 belong to another item and 43 codes are not in the item master).

## 3. Rules for the Drawing Executive

### 3.1 Construction (which layers, in what order)
Tender spec first, then IS 7098 (Part 2), then Laser's standard CSD of the item. Layer order for an armoured 3-core HT XLPE cable:
1 conductor · 2 conductor screen · 3 XLPE insulation · 4 insulation screen · 5 metallic screen (copper tape) · 6 identification tape · 7 filler · 8 inner sheath · 9 armour · 10 outer sheath.

### 3.2 Values (thickness, diameter)
Same source order as the GTP rule (claude/GTP_VALUE_SOURCE_RULE.md): party's GTP / spec → IS table (cite table and row) → calculation (marked CALC). No value from habit or guess: a value no source fixes is drawn at a nominal size and flagged red "to be confirmed".

### 3.3 Drawing standard (agreed by Deepak, 22 Dec 2026 – final)
1. **Colour:** layers drawn in their real colours – aluminium conductor silver, semicon black, XLPE natural, copper tape copper-brown, identification tape in the core colours (red, yellow, blue), inner sheath light grey, GI strip armour silver.
   - **Outer sheath colour: exactly as written in the GTP** (e.g. blue). Not taken from habit (Deepak, 22 Dec 2026). If the GTP is silent, ask in the clarification token.
2. **Filler:** **always black**, and it must **contrast** with what is around it, otherwise it cannot be seen (Deepak, 22 Dec 2026). Each outer gap between two cores has **3 round black fillers**: one large in the middle and one smaller on each side (as Laser's standard CSD), drawn on a **light background** for the rest of the laid-up space. Never black over the whole space; never 5 in a gap; never just one.
3. **Cores:** laid close together, touching each other.
4. **Copper tape and armour:** clearly visible at normal size.
5. **Drawing number:** inside its own box in the title block; docket and edition in separate boxes, no text overlapping.
6. Kept as they are (not changed): conductor size and position, the fuller layer labels (e.g. "PVC OUTER SHEATH (ST-2), BLUE, FRLS"), title block wording ("LASER POWER & INFRA LIMITED", Designed By, Checked By, Approved By left blank until approved).
7. Each pointer (leader) line must end on its own layer.

### 3.4 Under discussion – not final (Deepak, 22 Dec 2026)
- P1. The CSD sent to the party follows Laser's standard practice: layer names only, no thickness, diameter or source, unless the party asks. The CSD with figures is kept for internal checking.
- P2. Overall diameter not shown on the party's CSD unless the party asks.
- Filler drawn as separate outlined / hatched shapes in the three gaps (proposed, not yet agreed).

## 4. Skills (knowledge the Executive needs)

- **IS 7098-2 tables** (verified, see GTP rule doc): Table 4 insulation (11 kV 3.6, 33 kV 8.8); Table 5 inner sheath by dia over laid-up cores; Table 6 armour (strip 0.8; wire by dia under armour); Table 7 outer sheath (armoured) by dia under sheath. Table 7 is for armoured cable only – unarmoured value to be confirmed.
- Not fixed by IS 7098-2: semicon screen thickness, copper tape thickness, identification tape thickness → from GTP or flagged.
- **Geometry:** compacted conductor dia = √(4A / (π × 0.9)); laid-up dia over 3 cores = core dia × 2.155; core centres at core dia / √3 from the cable centre (cores touching).
- Conductor wires: IS 8130 class 2 compacted (min wires as used in GTP rows, e.g. 300 sq mm Al = 30).
- 1-core cable: aluminium (non-magnetic) wire armour, no filler or identification tape.
- **Filler:** solid non-hygroscopic PVC by default. Hollow filler may be used unless the party's spec or GTP asks for solid / extruded filler or bars hollow filler; the type test must cover the same construction. Hollow filler does not change the laid-up dia but lowers filler weight (affects BOM and costing).

## 5. Tools

| Tool | What it does | Where |
|---|---|---|
| CSD script (`csd_manager.py`) | Builds the layers from the ERP name + GTP values and draws the CSD (SVG → PNG) in the agreed standard | Claude workspace; copy saved in the claude.ai Project as claude/csd_manager.py |
| Laser standard CSD library | Existing approved drawings per ERP item | App: `lib/tender/standard/csd.json` |
| App CSD Executive and CSD Manager | The drawing (`lib/tender/csd.ts`), the Manager with token and checklist (`lib/tender/csd-manager.ts`, `/api/enquiry/csd-manager`), tables `csd_token` and `csd_check_item` | Pull request #7 (merged) |
| rsvg-convert | Turns the SVG drawing into PNG | Workspace |

## 6. CSD Manager checklist (checked on the drawing image, enlarged)

| # | Check | Pass when |
|---|---|---|
| 1 | Title | Matches the ERP item name exactly |
| 2 | Layers | All layers of sec. 3.1 present, in order, none extra |
| 3 | Values | Every figure has a source; red only where no source; matches the docket GTP |
| 4 | Colour | Each layer in its colour as sec. 3.3-1; outer sheath colour same as written in the GTP |
| 5 | Filler | Black; 3 in each outer gap (one large, one smaller each side); on a light background so it contrasts; whole space never black |
| 6 | Cores | Touching each other, evenly placed |
| 7 | Copper tape, ID tape, armour | Each clearly visible and distinct |
| 8 | Pointer lines | Each ends on its own layer, none crossing onto another layer |
| 9 | Title block | ERP code, drawing no., docket, edition in their own boxes; no overlapping text; Approved By blank |
| 10 | Party copy | As per sec. 3.4 once decided |
| 11 | Compare | Side by side with Laser's standard CSD of the item; every difference listed |

New faults are added here as new checklist points (rule in sec. 1.1), with the date found.

## 7. Error log (faults found so far – recheck these every time)

| Date | Fault | Found by | Status |
|---|---|---|---|
| 20 Dec | No colour, drawing looked grey | Deepak | Fixed 22 Dec |
| 20 Dec | Filler rods did not fill the space between cores | Deepak | Fixed 22 Dec |
| 20 Dec | Cores too far apart | Compare | Fixed 22 Dec |
| 20 Dec | Copper tape and armour hardly visible | Compare | Fixed 22 Dec |
| 20 Dec | Drawing no. text ran into the Edition box | Compare | Fixed 22 Dec |
| 22 Dec | Filler pointer ended on a core | Self-check | Fixed 22 Dec |
| 22 Dec | Copper tape and ID tape pointers on the same ring | Self-check | Fixed 22 Dec |
| 22 Dec | Filler, drawn as one flat colour, looks like background – not visible as filler | Deepak | Fixed 22 Dec (filler black) |
| 22 Dec | Black filler merged with the cores – cores not visible | Deepak | Fixed 22 Dec (white gap around each core) |
| 22 Dec | Filler space filled completely in one colour (one solid black area) | Deepak | Fixed 22 Dec |
| 22 Dec | 5+ filler pieces drawn; a 3-core cable uses 3 fillers | Deepak | Fixed 22 Dec |
| 22 Dec | Whole filler space made black, so the filler cannot be seen (no contrast) | Deepak | Fixed 22 Dec |
| 22 Dec | Only one filler per gap after the contrast fix | Deepak | Fixed 22 Dec (3 fillers per gap) – confirmed by Deepak |
| 22 Dec | Drawing date fixed at 20.12.2026 | Self-check | Fixed 22 Dec (today's date) |
| 22 Dec | Items with no GTP: outer sheath colour unknown, drawn black next to the black filler | Self-check | Open – Manager to ask sheath colour in the token |

## 8. Open points (need Deepak / Puja's decision or inputs)

- Filler drawing style (sec. 3.4).
- P1 / P2: figures and overall diameter on the party's CSD.
- Red values: semicon and copper tape thickness where the GTP is silent; identification tape thickness; unarmoured outer sheath.
- Which items / sizes Laser makes with hollow filler.
