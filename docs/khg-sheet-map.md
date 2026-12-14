# KHG Google Sheets – tab and header map

Read 14-Dec-26 with the app's read-only service account; header rows only, no data.

Read path: the same googleapis JWT (scope `spreadsheets.readonly`) as `readSheet` in `lib/khg/sync.ts`; `spreadsheets.get` for the tab list, then `A1:ZZ6` of every tab as FORMATTED_VALUE. Line breaks inside a header cell are shown as a space; `|` is a literal pipe. Blank header cells are left out, so gaps in the letters are blank columns. Key-value / instruction tabs list their column-A labels with the cell instead of a header row.

## Summary

| Code | Sheet title | ID | Tabs | Status |
|---|---|---|---|---|
| CAPGOODS | Capital Goods Vendor Master – Laser Power & Infra | `1P3jGiGkRa4I_MLQy1l4OEd8cq5tOSa3tdZywUzscdD0` | 36 | shared |
| CALLLIST | Purchase – Vendor Call List | `174Ba3ki1kPju6G8zBIA8-RZ122hPlJAaRmjjsZFPN2I` | 7 | shared |
| MASTER | Kharagpur Expansion – Capacity Enhancement Tracker | `1Z4slaGeYNXHO0glHS5lZZvkIzJuZLKemWgB5myIfvPo` | 13 | shared |
| CCVBLDG | CCV Line Building Tracker | `1fH7tO6RNUlNsraVkMd5z3sPUEh-LzeY8e6n9QQYLDN8` | 19 | shared |
| EXTRUDER | CCV Line Extruder Assembly Tracker | `1RJXMlI7NsO7Out5jFXDyEMMPJdDrGHeXm0ETG6DIkPI` | 14 | shared |
| LANDFILL | Land Filling and Landscaping Tracker | `1U_iSHSeLGB8F7cBdZ1k80p_9jenkPCBv91ea55My64o` | – | NOT SHARED (403 PERMISSION_DENIED) |
| WALL | KHG – Boundary Wall Assessment (Sun City side) | `1NgEAbIgtXvXDNQ4e_A6eegPMLV5Ryb3gT8ZscOz8FoQ` | 6 | shared |
| CAGES | Kharagpur — Drum Storage Cage Tracker | `1gdGL6EyRxwMEH_vsffEFro1eByzE4yZP82EWYyXzI34` | 7 | shared |
| LINTUCIV | Lintu shed civil comparison | `1TWv282SHUIrbRtLKLhG3CMEzEt14qGH4bKHFCWTU2lI` | – | NOT SHARED (403 PERMISSION_DENIED) |
| LINTUBOQ | Lintu shed PEB BOQ | `1chnAnSd2vqUUJlolHmkQkEu3INlDRmTPrXd6pNu1T2Q` | – | NOT SHARED (403 PERMISSION_DENIED) |

## CAPGOODS – Capital Goods Vendor Master – Laser Power & Infra

ID `1P3jGiGkRa4I_MLQy1l4OEd8cq5tOSa3tdZywUzscdD0`

Tabs (sheet order): `App – RFQ Vendors`, `App – Pending Items`, `App – Change Log`, `App – Quotations`, `Spoolers – DIN 500`, `Cable Machinery`, `Cable Machinery – Excluded`, `Geared Motors`, `Geared Motors – Excluded`, `Electrical Construction Contractors`, `Mail Log`, `Call List – Avirup`, `Email Found – Batch 2`, `No Email – 72`, `EOT Cranes`, `PEB Shed Vendors – Lean-to`, `Civil Contractors – Kharagpur`, `Precast Boundary Wall Vendors`, `App – Vendor Contacts`, `Extruder Repair Vendors`, `App – Reminder List`, `App – MD Checklist`, `Extruder Service Engineers`, `Extruder Screw Barrels`, `Extruder Barrel Heaters`, `Cable Spark and Diameter Testers`, `Drum Twisters`, `Cable Stranding Machines`, `Cable Taping Machines`, `Trade Fairs`, `Ready Drain Vendors`, `App – Call Log`, `App – Requirement Site`, `App – Alerts`, `HV Test Set – AC Resonant`, `HV Test Set – VLF 0.1 Hz`

### CAPGOODS › App – RFQ Vendors

Grid 335 rows × 14 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Gmail thread ID |
| B | RFQ |
| C | Company |
| D | Our status |
| E | Offer price (Rs, ex-GST) |
| F | Next action |
| G | Remarks |
| H | Updated on |
| I | Updated by |
| J | Last reminder sent |
| K | Delivery period |
| L | Payment terms |
| M | Item-wise prices (Rs each, ex-GST) – item \| qty \| rate ; ... |
| N | Representative (name – mobile) – from quotations, reply mails, sheet |

### CAPGOODS › App – Pending Items

Grid 102 rows × 14 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | ID |
| B | Pending item |
| C | Vendor |
| D | RFQ |
| E | Status |
| F | Decision / note |
| G | Updated on |
| H | Subject |
| I | Type |
| J | Reminder mail draft |
| K | WhatsApp draft |
| L | Reminder send choice (MD) |
| M | Draft decision (MD, from app) |
| N | MD suggestion for redraft |

### CAPGOODS › App – Change Log

Grid 1045 rows × 6 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Date & time |
| B | Tab |
| C | Key |
| D | What changed |
| E | Old |
| F | New |

### CAPGOODS › App – Quotations

Grid 420 rows × 8 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Gmail thread ID |
| B | Company |
| C | RFQ |
| D | File name |
| E | File link |
| F | Received on |
| G | From |
| H | PDF text (start) |

### CAPGOODS › Spoolers – DIN 500

Grid 1000 rows × 26 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | S.No |
| B | Company |
| C | City |
| D | Region |
| E | Product listed |
| F | Listed price (INR) |
| G | Phone |
| H | Source |
| I | Email |
| J | Website |
| K | Address |
| L | Contact source |
| M | Added by |

### CAPGOODS › Cable Machinery

Grid 301 rows × 15 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | S.No |
| B | Company |
| C | City |
| D | State |
| E | Machines made |
| F | Phone |
| G | Email |
| H | Website |
| I | Source |
| J | Spooler |
| K | Take-up |
| L | Pay-off |
| M | Machine evidence |
| N | Background check |
| O | Added by |

### CAPGOODS › Cable Machinery – Excluded

Grid 50 rows × 10 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Old S.No |
| B | Company |
| C | City |
| D | State |
| E | Actually makes |
| F | Phone |
| G | Email |
| H | Website |
| I | Reason excluded |

### CAPGOODS › Geared Motors

Grid 407 rows × 16 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | S.No |
| B | Company |
| C | City |
| D | State |
| E | Type |
| F | Products / brands |
| G | IEC B5/B14 input |
| H | Inline helical |
| I | Max kW |
| J | Phone |
| K | Email |
| L | Website |
| M | Source |
| N | Priority |
| O | Remarks |
| P | Added by |

### CAPGOODS › Geared Motors – Excluded

Grid 200 rows × 6 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | S.No |
| B | Company |
| C | City |
| D | Products |
| E | Reason excluded |
| F | Source |

### CAPGOODS › Electrical Construction Contractors

Grid 40 rows × 14 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | S.No |
| B | Company |
| C | City |
| D | Licence (as stated) |
| E | Industrial / factory experience |
| F | Phone |
| G | Email |
| H | Website |
| I | Source |
| J | Found via |
| K | Priority |
| L | Status |
| M | Remarks |
| N | Added by |

### CAPGOODS › Mail Log

Grid 517 rows × 10 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | S.No |
| B | Date & time (IST) |
| C | Company |
| D | Sent to |
| E | Mail type |
| F | Sent from |
| G | Status |
| H | Gmail thread ID |
| I | Reply status |
| J | Date & time |

### CAPGOODS › Call List – Avirup

Grid 120 rows × 10 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | S.No |
| B | Priority |
| C | Company |
| D | City |
| E | Phone |
| F | Makes |
| G | Email (fill after call) |
| H | Contact person |
| I | Called on |
| J | Remarks |

### CAPGOODS › Email Found – Batch 2

Grid 1000 rows × 26 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | S.No |
| B | Company |
| C | City |
| D | Email found |
| E | Phone |
| F | Source page |
| G | Confidence |
| H | Batch 2 mail status |

### CAPGOODS › No Email – 72

Grid 1000 rows × 26 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | S.No |
| B | Company |
| C | City |
| D | Website |
| E | Status |
| F | Email found |
| G | Phone found |
| H | Source |

### CAPGOODS › EOT Cranes

Grid 71 rows × 13 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | S.No |
| B | Company |
| C | City |
| D | What they make (as stated) |
| E | Phone |
| F | Email |
| G | Website |
| H | Source |
| I | Found via |
| J | Priority |
| K | Status |
| L | Remarks |
| M | Added by |

### CAPGOODS › PEB Shed Vendors – Lean-to

Grid 60 rows × 13 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | S.No |
| B | Company |
| C | City |
| D | Eastern India presence |
| E | Phone |
| F | Email |
| G | Website |
| H | Source |
| I | Found via |
| J | Priority |
| K | Status |
| L | Remarks |
| M | Added by |

### CAPGOODS › Civil Contractors – Kharagpur

Grid 60 rows × 13 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | S.No |
| B | Company |
| C | City |
| D | What they do |
| E | Phone |
| F | Email |
| G | Website |
| H | Source |
| I | Found via |
| J | Priority |
| K | Status |
| L | Remarks |
| M | Added by |

### CAPGOODS › Precast Boundary Wall Vendors

Grid 200 rows × 14 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | S.No |
| B | Company |
| C | City |
| D | State |
| E | Products |
| F | Phone |
| G | Email |
| H | Website |
| I | Contact person |
| J | Experience / projects done |
| K | Distance from Kharagpur (approx. road km) |
| L | Source link |
| M | Remarks |
| N | Added by |

### CAPGOODS › App – Vendor Contacts

Grid 262 rows × 8 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Gmail thread ID |
| B | Company |
| C | From |
| D | Mail text (end) |

### CAPGOODS › Extruder Repair Vendors

Grid 211 rows × 12 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Company |
| B | City |
| C | State |
| D | Services |
| E | Contact person |
| F | Phone |
| G | Email |
| H | Website |
| I | Source |
| J | Remarks |
| K | Service category |
| L | Added by |

### CAPGOODS › App – Reminder List

Grid 400 rows × 8 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | RFQ (mail type) |
| B | Company |
| C | Email (RFQ sent to) |
| D | RFQ sent on |
| E | Thread ID |
| F | Phone in vendor tab |
| G | Status in app |
| H | Reminder sent |

### CAPGOODS › App – MD Checklist

Grid 101 rows × 8 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | ID |
| B | Part |
| C | Item |
| D | Subject |
| E | Date |
| F | Ticked (MD) |
| G | Ticked on |
| H | Note |

### CAPGOODS › Extruder Service Engineers

Grid 200 rows × 12 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Name |
| B | City |
| C | State |
| D | Current / last company |
| E | Skills – extruder related (as stated by them) |
| F | Experience |
| G | Phone |
| H | Email |
| I | Source / profile link |
| J | Fit for our CCV extruder job |
| K | Remarks |
| L | Added by |

### CAPGOODS › Extruder Screw Barrels

Grid 16 rows × 15 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | S.No |
| B | Company |
| C | City |
| D | State/Province |
| E | Machines made |
| F | Phone |
| G | Email |
| H | Website |
| I | Source |
| J | Spooler |
| K | Take-up |
| L | Pay-off |
| M | Machine evidence |
| N | Background check |
| O | Added by |

### CAPGOODS › Extruder Barrel Heaters

Grid 16 rows × 15 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | S.No |
| B | Company |
| C | City |
| D | State/Province |
| E | Machines made |
| F | Phone |
| G | Email |
| H | Website |
| I | Source |
| J | Spooler |
| K | Take-up |
| L | Pay-off |
| M | Machine evidence |
| N | Background check |
| O | Added by |

### CAPGOODS › Cable Spark and Diameter Testers

Grid 16 rows × 15 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | S.No |
| B | Company |
| C | City |
| D | State/Province |
| E | Machines made |
| F | Phone |
| G | Email |
| H | Website |
| I | Source |
| J | Spooler |
| K | Take-up |
| L | Pay-off |
| M | Machine evidence |
| N | Background check |
| O | Added by |

### CAPGOODS › Drum Twisters

Grid 16 rows × 15 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | S.No |
| B | Company |
| C | City |
| D | State/Province |
| E | Machines made |
| F | Phone |
| G | Email |
| H | Website |
| I | Source |
| J | Spooler |
| K | Take-up |
| L | Pay-off |
| M | Machine evidence |
| N | Background check |
| O | Added by |

### CAPGOODS › Cable Stranding Machines

Grid 16 rows × 15 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | S.No |
| B | Company |
| C | City |
| D | State/Province |
| E | Machines made |
| F | Phone |
| G | Email |
| H | Website |
| I | Source |
| J | Spooler |
| K | Take-up |
| L | Pay-off |
| M | Machine evidence |
| N | Background check |
| O | Added by |

### CAPGOODS › Cable Taping Machines

Grid 16 rows × 15 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | S.No |
| B | Company |
| C | City |
| D | State/Province |
| E | Machines made |
| F | Phone |
| G | Email |
| H | Website |
| I | Source |
| J | Spooler |
| K | Take-up |
| L | Pay-off |
| M | Machine evidence |
| N | Background check |
| O | Added by |

### CAPGOODS › Trade Fairs

Grid 53 rows × 4 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Fair |
| B | Year |
| C | City |
| D | Exhibitor list link |

### CAPGOODS › Ready Drain Vendors

Grid 100 rows × 12 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Vendor |
| B | Location |
| C | Product |
| D | Size / spec seen |
| E | Price seen (web) |
| F | MOQ |
| G | Phone |
| H | Source link |
| I | Fit for KHG |
| J | Remarks |
| K | Added by |
| L | Email |

### CAPGOODS › App – Call Log

Grid 2000 rows × 10 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Logged at (IST) |
| B | Call ID |
| C | Company |
| D | RFQ |
| E | Phone called |
| F | Result |
| G | Promised / call-back date |
| H | What the vendor said |
| I | Called by |
| J | Copied on |

### CAPGOODS › App – Requirement Site

Grid 200 rows × 4 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Requirement (as shown in app) |
| B | Plant / site |
| C | Updated on |
| D | Updated by |

### CAPGOODS › App – Alerts

Grid 2010 rows × 4 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Time (IST) |
| B | Type |
| C | Alert |
| D | Source |

### CAPGOODS › HV Test Set – AC Resonant

Grid 200 rows × 13 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | S.No |
| B | Company |
| C | City |
| D | What they make (as stated) |
| E | Phone |
| F | Email |
| G | Website |
| H | Source |
| I | Found via |
| J | Priority |
| K | Status |
| L | Remarks |
| M | Added by |

### CAPGOODS › HV Test Set – VLF 0.1 Hz

Grid 200 rows × 13 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | S.No |
| B | Company |
| C | City |
| D | What they make (as stated) |
| E | Phone |
| F | Email |
| G | Website |
| H | Source |
| I | Found via |
| J | Priority |
| K | Status |
| L | Remarks |
| M | Added by |

## CALLLIST – Purchase – Vendor Call List

ID `174Ba3ki1kPju6G8zBIA8-RZ122hPlJAaRmjjsZFPN2I`

Tabs (sheet order): `Calls Due`, `Not Responding`, `To Verify`, `Call Log`, `How to use`, `Control`, `WhatsApp Log`

### CALLLIST › Calls Due

Grid 1000 rows × 26 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Call ID |
| B | RFQ |
| C | Our mail subject |
| D | Company |
| E | Contact person |
| F | Phone |
| G | Mail sent to |
| H | First mail on |
| I | Reminder sent on |
| J | Days since last mail |
| K | Why on list |
| L | Last call result |
| M | Last call on |
| N | Promised / call-back date |
| O | What to say |

### CALLLIST › Not Responding

Grid 1000 rows × 15 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Call ID |
| B | RFQ |
| C | Our mail subject |
| D | Company |
| E | Contact person |
| F | Phone |
| G | Mail sent to |
| H | First mail on |
| I | Reminder sent on |
| J | Days since last mail |
| K | Why on list |
| L | Last call result |
| M | Last call on |
| N | Times not responding |
| O | What to say |

### CALLLIST › To Verify

Grid 1000 rows × 10 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Call ID |
| B | RFQ |
| C | Company |
| D | Email |
| E | Spooler |
| F | Take-up |
| G | Pay-off |
| H | Machine evidence |
| I | Background check |
| J | Why not on call list |

### CALLLIST › Call Log

Grid 2010 rows × 10 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Logged at (IST) |
| B | Call ID |
| C | Company |
| D | RFQ |
| E | Phone called |
| F | Result |
| G | Promised / call-back date |
| H | What the vendor said |
| I | Called by |
| J | Copied to master |

### CALLLIST › How to use

Grid 30 rows × 2 columns.
Key-value / instruction tab – column-A labels (values sit in column B):

| Cell | Label |
|---|---|
| A1 | Last refreshed (IST) |

### CALLLIST › Control

Grid 10 rows × 3 columns.
Key-value / instruction tab – column-A labels (values sit in column B):

| Cell | Label |
|---|---|
| A1 | Call list switch (only Deepak ji can change) |
| A2 | Changed on |
| A3 | Changed by |
| A4 | Trial: wait before calling |

### CALLLIST › WhatsApp Log

Grid 3021 rows × 9 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Sent at (IST) |
| B | Call ID |
| C | Company |
| D | RFQ |
| E | WhatsApp no. |
| F | Sending day no. |
| G | Status |
| H | n8n run |
| I | Message text |

## MASTER – Kharagpur Expansion – Capacity Enhancement Tracker

ID `1Z4slaGeYNXHO0glHS5lZZvkIzJuZLKemWgB5myIfvPo`

Tabs (sheet order): `How to Use`, `Gate Summary`, `Tracker`, `Urgent Messages`, `Items Required`, `Machine Load`, `Coverage Check`, `Questions & Answers`, `Gate Master`, `Responsible Person Master`, `Vendor / Agency Master`, `Lists`, `Meeting Updates`

### MASTER › How to Use

Grid 61 rows × 2 columns.
Key-value / instruction tab – column-A labels (values sit in column B):

| Cell | Label |
|---|---|
| A1 | Kharagpur Expansion – Capacity Enhancement Tracker – How to Use |
| A2 | START HERE – order of work |
| A3 | Step 1 |
| A4 | Step 2 |
| A5 | Step 3 |
| A6 | Step 4 |

### MASTER › Gate Summary

Grid 18 rows × 12 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Gate Code |
| B | Gate Name |
| C | Total Activities |
| D | Completed |
| E | In Progress |
| F | Blocked |
| G | Not Started |
| H | Overdue |
| I | Red |
| J | Owner Unassigned |
| K | % Complete |
| L | Gate Status |

### MASTER › Tracker

Grid 221 rows × 27 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Sr No |
| B | Activity ID |
| C | Gate |
| D | Activity / Milestone |
| E | Workstream |
| F | Department |
| G | Priority |
| H | Scope / Immediate Next Step |
| I | Responsible Person |
| J | Vendor / Agency |
| K | Depends On (Activity ID) |
| L | Needs (main blocker type) |
| M | Planned Start |
| N | Planned Finish |
| O | Actual Start |
| P | Actual Finish |
| Q | Status |
| R | Gate Check |
| S | Delay Status |
| T | Days Delay |
| U | RAG |
| V | Blocker / Delay Reason |
| W | Next Action |
| X | Target Date for Next Action |
| Y | Source Ref (meeting topic) |
| Z | Remarks |
| AA | Last Meeting Update |

### MASTER › Urgent Messages

Grid 100 rows × 6 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | PERSON |
| B | MOBILE NO |
| C | MESSAGE |
| D | SEND ON WHATSAPP |
| E | SENT |
| F | SENT DATE |

### MASTER › Items Required

Grid 101 rows × 16 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Item No |
| B | Linked Activity ID |
| C | Gate |
| D | Activity / Milestone |
| E | Item / Requirement |
| F | Specification |
| G | Unit |
| H | Required Qty |
| I | Available Qty |
| J | Balance Qty |
| K | Required By |
| L | Procurement Status |
| M | Expected Arrival |
| N | Responsible Person |
| O | Vendor / Agency |
| P | Remarks |

### MASTER › Machine Load

Grid 89 rows × 10 columns.
Rows 1–3 are title and notes (in column B); row 5 is a section banner.
Header row: **4**.

| Col | Header |
|---|---|
| A | Ignore – low power (tick) |
| B | Machine code |
| C | Machine |
| D | Section |
| E | Plant |
| F | Connected load (kW) |
| G | Running hours / day |
| H | kWh / day |
| I | Days with labour (23–26 Oct) |
| J | Remarks |

### MASTER › Coverage Check

Grid 60 rows × 4 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Source Ref |
| B | Topic discussed in the Expansion meeting of 16-Nov-2026 |
| C | Tracker rows mapped |
| D | Covered? |

### MASTER › Questions & Answers

Grid 300 rows × 12 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Q No (auto) |
| B | Date Asked |
| C | Asked By |
| D | Activity ID (optional) |
| E | Question – type here |
| F | Answer (filled by Claude) |
| G | Answered On |
| H | Follow-up Question (if answer not clear) |
| I | Follow-up Answer (filled by Claude) |
| J | Status (auto) |

### MASTER › Gate Master

Grid 10 rows × 2 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Gate Code |
| B | Gate Name |

### MASTER › Responsible Person Master

Grid 100 rows × 2 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Responsible Person |
| B | WhatsApp Mobile No. (10 digits, e.g. <example number redacted>) |

### MASTER › Vendor / Agency Master

Grid 100 rows × 1 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Vendor / Agency |

### MASTER › Lists

Grid 30 rows × 16 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Status |
| B | Priority |
| C | Workstream |
| D | Department |
| E | Unit |
| F | Procurement Status |
| G | MQP Data Status |
| H | Format Status |
| I | Confirmation |
| J | Yes / No |
| K | WI Action |
| L | WI Type |
| M | Needs |
| N | Equipment Requirement |
| O | Available at Plant |
| P | Calibration Agency |

### MASTER › Meeting Updates

Grid 1123 rows × 7 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Meeting Date |
| B | Activity ID |
| C | Activity |
| D | Update |
| E | Approve |
| F | Approved By |
| G | Applied On |

## CCVBLDG – CCV Line Building Tracker

ID `1fH7tO6RNUlNsraVkMd5z3sPUEh-LzeY8e6n9QQYLDN8`

Tabs (sheet order): `How to Use`, `Call Script`, `Daily Progress`, `Labour Log`, `Labour Dashboard`, `Labour Summary`, `Labour Register`, `Daily Trend`, `Daily Log`, `Gate Summary`, `Tracker`, `Items Required`, `Coverage Check`, `Contractor Master`, `Responsible Person Master`, `Gate Master`, `Lists`, `Meeting Updates`, `Bio Punch`

### CCVBLDG › How to Use

Grid 50 rows × 4 columns.
Key-value / instruction tab – column-A labels (values sit in column B):

| Cell | Label |
|---|---|
| A1 | CCV Line Building Tracker |
| A2 | Documents folder |
| A4 | START HERE – order of work |
| A5 | Step 1 |
| A6 | Step 2 |

### CCVBLDG › Call Script

Grid 120 rows × 10 columns.
Rows 1–3 are title, opening line and how-to.
Header row: **5**.

| Col | Header |
|---|---|
| A | Call No |
| B | Talk to |
| C | Activity ID |
| D | Subject |
| E | Q No |
| F | Question |
| G | Answer (dictate with Wispr Flow) |
| H | New committed date |
| I | Help needed from us |
| J | Tracker updated? |

### CCVBLDG › Daily Progress

Grid 40 rows × 21 columns.
Rows 1–2 are title and colour legend.
Header row: **4**.

| Col | Header |
|---|---|
| A | Work item |
| B | Shed |
| C | Activity ID |
| D | Unit |
| E | Total qty |
| F | Done till 25-Oct (baseline) |
| G | Target date |
| H | Labour required / day |
| I | Done since 26-Oct |
| J | Total done |
| K | Balance |
| L | Days left (incl. today) |
| M | Required / day |
| N | Done today |
| O | 3-day avg / day |
| P | Labour today |
| Q | Teams today |
| R | Hours lost today |
| S | Last reported |
| T | RAG |
| U | What it means |

### CCVBLDG › Labour Log

Grid 400 rows × 14 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Date |
| B | Area |
| C | Labour required (auto) |
| D | Contractor labour – biometric (auto) |
| E | Contractor labour – as claimed by contractor |
| F | Laser civil team on site (nos) |
| G | Shortfall (auto) |
| H | % present (auto) |
| I | RAG (auto) |
| J | Claim check (auto) |
| K | Qty done today |
| L | Hours lost / reason |
| M | Remarks |

### CCVBLDG › Labour Dashboard

Grid 60 rows × 10 columns.
Rows 1–2 title/notes; row 3 is a date selector (A3 "Date", value in B3).
Header row: **5**.

| Col | Header |
|---|---|
| A | Required |
| B | Present (biometric) |
| C | Claimed by contractor |
| D | Laser civil team |
| E | Shortfall |
| F | % present |
| G | Man-days short (till date) |
| H | Registered workers |
| I | Status |

### CCVBLDG › Labour Summary

Grid 120 rows × 14 columns.
Two blocks: row 2 holds the right-hand block's headers (E onward) and a block title in A2; the left block's headers (Area / Required per day / Basis) are in row 3, A–C.
Header row: **2**.

| Col | Header |
|---|---|
| A | Labour plan (edit required numbers here) |
| E | Date |
| F | Required |
| G | Contractor – biometric |
| H | Contractor – claimed |
| I | Laser civil team |
| J | Shortfall |
| K | % present |
| L | Man-days short (cumulative) |

### CCVBLDG › Labour Register

Grid 500 rows × 10 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Biometric card no |
| B | Name |
| C | Contractor |
| D | Trade |
| E | Assigned area (one only) |
| F | Registered on |
| G | Active? |
| H | Area changed on |
| I | Remarks |
| J | Today (auto) |

### CCVBLDG › Daily Trend

Grid 60 rows × 15 columns.
Two-row header: row 1 = work item (spans two columns), row 2 = Done / Required.
Header row: **1** (sub-header row 2).

| Col | Header (row 1) | Sub-header (row 2) |
|---|---|---|
| A | Date |  |
| B | Shed A – Pile breaking | Done |
| C |  | Required |
| D | Shed A – Pile caps cast | Done |
| E |  | Required |
| F | Shed A – Pedestals with bolts | Done |
| G |  | Required |
| H | Shed B – Tie beam & bolt fixing (9 main) | Done |
| I |  | Required |
| J | Shed C – Foundations cast (all 86) | Done |
| K |  | Required |
| L | Shed C – Middle pedestals with bolts | Done |
| M |  | Required |
| N | Shed C – Road & Jindal pedestals with bolts | Done |
| O |  | Required |

### CCVBLDG › Daily Log

Grid 1000 rows × 10 columns.
Rows 1–2 are title and instructions.
Header row: **3**.

| Col | Header |
|---|---|
| A | Date |
| B | Work item |
| C | Activity ID (auto) |
| D | Labour present |
| E | Teams working |
| F | Qty done today |
| G | Hours lost |
| H | Reason for lost hours |
| I | Remarks |
| J | Entered by |

### CCVBLDG › Gate Summary

Grid 45 rows × 14 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Gate |
| B | Area / Zone |
| C | Activities |
| D | Completed |
| E | In Progress |
| F | Blocked |
| G | Not Started |
| H | Overdue |
| I | Red |
| J | Owner Unassigned |
| K | % Complete |
| L | Planned Gate Finish |
| M | Gate Status |
| N | Docs Pending |

### CCVBLDG › Tracker

Grid 172 rows × 30 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Sr No |
| B | Activity ID |
| C | Gate (auto) |
| D | Activity / Milestone |
| E | Workstream |
| F | Area / Zone |
| G | Department |
| H | Responsible Person |
| I | Confirmed by Responsible Person? |
| J | Confirmation Date |
| K | Contractor / Vendor |
| L | Depends On (Activity ID) |
| M | Needs (main blocker type) |
| N | Planned Start |
| O | Planned Finish |
| P | Actual Start |
| Q | Actual Finish |
| R | Status |
| S | Gate Check |
| T | Delay Status |
| U | Days Delay |
| V | RAG |
| W | Delay / Blocker Reason |
| X | Next Action |
| Y | Target Date for Next Action |
| Z | Source Ref |
| AA | Remarks |
| AB | Last Meeting Update |

### CCVBLDG › Items Required

Grid 31 rows × 15 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Related Activity ID |
| B | Gate (auto) |
| C | Activity (auto) |
| D | Item / Requirement |
| E | Specification |
| F | Unit |
| G | Required Qty |
| H | Available Qty |
| I | Balance Qty (auto) |
| J | Required By |
| K | Procurement Status |
| L | Expected Arrival |
| M | Responsible Person |
| N | Vendor / Source |
| O | Remarks |

### CCVBLDG › Coverage Check

Grid 40 rows × 5 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Source ID |
| B | Source |
| C | Source item |
| D | Tracker rows citing it |
| E | Coverage |

### CCVBLDG › Contractor Master

Grid 30 rows × 2 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Contractor / Vendor |
| B | Scope / Remarks |

### CCVBLDG › Responsible Person Master

Grid 50 rows × 13 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Role ID |
| B | Management role needed |
| C | Nos needed |
| D | Responsibilities |
| E | Person allocated |
| F | Mobile (WhatsApp) |
| G | Email |
| H | Allocated? (auto) |
| I | Remarks |
| K | Summary |

### CCVBLDG › Gate Master

Grid 12 rows × 3 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Gate Code |
| B | Gate Name |
| C | What it covers |

### CCVBLDG › Lists

Grid 30 rows × 9 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Workstream |
| B | Area / Zone |
| C | Status |
| D | Procurement Status |
| E | Needs |
| F | Department |
| G | Confirmed |
| H | Unit |

### CCVBLDG › Meeting Updates

Grid 139 rows × 7 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Meeting Date |
| B | Activity ID |
| C | Activity |
| D | Update |
| E | Approve |
| F | Approved By |
| G | Applied On |

### CCVBLDG › Bio Punch

Grid 36271 rows × 12 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | ALLOC_DATE |
| B | CARD_NO |
| C | NAME |
| D | WTYPE |
| E | PREFIX |
| F | AREA_CODE |
| G | AREA_NAME |
| H | SHIFT_CODE |
| I | IN_TIME |
| J | OUT_TIME |
| K | ALLOC_NAME |
| L | ALLOC_ON |

## EXTRUDER – CCV Line Extruder Assembly Tracker

ID `1RJXMlI7NsO7Out5jFXDyEMMPJdDrGHeXm0ETG6DIkPI`

Tabs (sheet order): `How to Use`, `Gate Summary`, `Questions & Answers`, `Urgent Messages`, `Tracker`, `Items Required`, `Discussion Notes`, `Screw Barrel Vendors`, `Heater Vendors`, `Coverage Check`, `Gate Master`, `Responsible Person Master`, `Vendor Master`, `Lists`

### EXTRUDER › How to Use

Grid 1000 rows × 26 columns.
Key-value / instruction tab – column-A labels (values sit in column B):

| Cell | Label |
|---|---|
| A1 | CCV Line Extruder Assembly Tracker |
| A2 | START HERE – order of work |
| A3 | Step 1 |
| A4 | Step 2 |
| A5 | Step 3 |
| A6 | Step 4 |

### EXTRUDER › Gate Summary

Grid 1000 rows × 26 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Gate |
| B | Gate Name |
| C | Activities |
| D | Completed |
| E | In Progress |
| F | Blocked |
| G | Not Started |
| H | Overdue |
| I | Red |
| J | Owner Unassigned |
| K | % Complete |
| L | Planned Gate Finish |
| M | Gate Status |
| N | Docs Pending |

### EXTRUDER › Questions & Answers

Grid 1000 rows × 26 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Q No (auto) |
| B | Date Asked |
| C | Asked By |
| D | Activity ID (optional) |
| E | Question |
| F | Answer (Claude) |
| G | Answered On |
| H | Follow-up Question |
| I | Follow-up Answer (Claude) |
| J | Status (auto) |

### EXTRUDER › Urgent Messages

Grid 1000 rows × 26 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | PERSON |
| B | MOBILE NO |
| C | MESSAGE |
| D | SEND ON WHATSAPP |
| E | SENT |
| F | SENT DATE |

### EXTRUDER › Tracker

Grid 60 rows × 26 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Sr No |
| B | Activity ID |
| C | Gate (auto) |
| D | Activity / Milestone |
| E | Workstream |
| F | Department |
| G | Priority |
| H | Scope / Immediate Next Step |
| I | Responsible Person |
| J | Contractor / Vendor |
| K | Depends On (Activity ID) |
| L | Needs (main blocker type) |
| M | Planned Start |
| N | Planned Finish |
| O | Actual Start |
| P | Actual Finish |
| Q | Status |
| R | Gate Check (auto) |
| S | Delay Status (auto) |
| T | Days Delay (auto) |
| U | RAG (auto) |
| V | Delay / Blocker Reason |
| W | Next Action |
| X | Target Date for Next Action |
| Y | Source Ref |
| Z | Remarks |

### EXTRUDER › Items Required

Grid 60 rows × 15 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Item ID |
| B | Related Activity ID |
| C | Gate (auto) |
| D | Item / Requirement |
| E | Suggested type & specification (Claude – to confirm) |
| F | Available / actual (filled by plant) |
| G | Unit |
| H | Required Qty |
| I | Available Qty |
| J | Balance Qty (auto) |
| K | Procurement Status |
| L | Required By |
| M | Responsible Person |
| N | Remarks / Vendor |
| O | Phase |

### EXTRUDER › Discussion Notes

Grid 200 rows × 9 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Note ID |
| B | Date |
| C | Topic |
| D | Linked Activity / Item ID |
| E | What was discussed / decided |
| F | Decision status |
| G | Owner |
| H | Next step |
| I | Source |

### EXTRUDER › Screw Barrel Vendors

Grid 40 rows × 10 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Sr |
| B | Country |
| C | Vendor |
| D | City / area (as stated on site) |
| E | What their site says (not verified) |
| F | Website / source |
| G | Found by |
| H | Contacted? / Reply |
| I | Remarks |
| J | Added by |

### EXTRUDER › Heater Vendors

Grid 40 rows × 10 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Sr |
| B | Country |
| C | Vendor |
| D | City / area (as stated on site) |
| E | What their site says (not verified) |
| F | Website / source |
| G | Found by |
| H | Contacted? / Reply |
| I | Remarks |
| J | Added by |

### EXTRUDER › Coverage Check

Grid 1000 rows × 26 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Source ID |
| B | Source item (MD voice notes, 12-Dec-2026) |
| C | Tracker rows citing it (auto) |
| D | Coverage (auto) |

### EXTRUDER › Gate Master

Grid 1000 rows × 26 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Gate Code |
| B | Gate Name |
| C | What it covers |

### EXTRUDER › Responsible Person Master

Grid 1000 rows × 26 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Responsible Person |
| B | WhatsApp Mobile No. (10 digits, e.g. <example number redacted>) |

### EXTRUDER › Vendor Master

Grid 1000 rows × 26 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Contractor / Vendor |
| B | What they supply / do |
| C | Contact person |
| D | Mobile No. |

### EXTRUDER › Lists

Grid 1000 rows × 26 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Workstream |
| B | Department |
| C | Priority |
| D | Status |
| E | Needs |
| F | Procurement Status |
| G | Unit |

## LANDFILL – Land Filling and Landscaping Tracker

ID `1U_iSHSeLGB8F7cBdZ1k80p_9jenkPCBv91ea55My64o`

**NOT SHARED** with the service account: `403 PERMISSION_DENIED` on spreadsheets.get. Tabs not known.

## WALL – KHG – Boundary Wall Assessment (Sun City side)

ID `1NgEAbIgtXvXDNQ4e_A6eegPMLV5Ryb3gT8ZscOz8FoQ`

Tabs (sheet order): `How to Use`, `Summary`, `Segment Survey`, `Repair of Old Wall`, `New Wall Options`, `Quotations`

### WALL › How to Use

Grid 1000 rows × 26 columns.
Key-value / instruction tab – column-A labels (values sit in column B):

| Cell | Label |
|---|---|
| A1 | Boundary Wall Assessment – Sun City side, KHG |
| A2 | START HERE – order of work |
| A3 | Step 1 |
| A4 | Step 2 |
| A5 | Step 3 |
| A6 | Step 4 |

### WALL › Summary

Grid 1000 rows × 26 columns.
Key-value / instruction tab – column-A labels (values sit in column B):

| Cell | Label |
|---|---|
| A1 | Boundary length by action |
| A2 | Total length surveyed (m) |
| A3 | Keep as is (m) |
| A4 | Repair (m) |
| A5 | Demolish & rebuild (m) |
| A6 | New wall to build (m) = new + rebuild |

### WALL › Segment Survey

Grid 1000 rows × 26 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Segment No. |
| B | From (pillar / landmark) |
| C | To (pillar / landmark) |
| D | Length (m) |
| E | Height (m) |
| F | Side |
| G | Wall exists today? |
| H | Wall type |
| I | Condition |
| J | Foundation visible? |
| K | Action |
| L | Photo link |
| M | Remarks |

### WALL › Repair of Old Wall

Grid 1000 rows × 26 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Segment No. |
| B | Problem |
| C | Repair method |
| D | Quantity |
| E | Unit |
| F | Rate (Rs) |
| G | Amount (Rs) |
| H | Temporary or permanent? |
| I | Quotation / basis |
| J | Remarks |

### WALL › New Wall Options

Grid 1000 rows × 26 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Item |
| B | Unit |
| C | Brick – Qty |
| D | Brick – Rate (Rs) |
| E | Brick – Amount (Rs) |
| F | Precast – Qty |
| G | Precast – Rate (Rs) |
| H | Precast – Amount (Rs) |
| I | Remarks |

### WALL › Quotations

Grid 1001 rows × 26 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Vendor |
| B | Quotation date |
| C | Wall type |
| D | Length quoted (m) |
| E | Total amount (Rs) |
| F | Per metre (Rs) |
| G | GST included? |
| H | Validity (days) |
| I | Completion time (days) |
| J | Quotation file link |
| K | Remarks |

## CAGES – Kharagpur — Drum Storage Cage Tracker

ID `1gdGL6EyRxwMEH_vsffEFro1eByzE4yZP82EWYyXzI34`

Tabs (sheet order): `How to Use`, `Cage Work`, `Contractor Master`, `Responsible Person Master`, `Stage Master`, `Status Master`, `Meeting Updates`

### CAGES › How to Use

Grid 29 rows × 2 columns.
Key-value / instruction tab – column-A labels (values sit in column B):

| Cell | Label |
|---|---|
| A1 | Kharagpur — Drum Storage Cage Tracker |
| A2 | Purpose |
| A3 | Step 1 — Cage Work tab |
| A4 | Step 2 — Contractor Master |
| A5 | Auto-filled (do not type) |
| A6 | Status |

### CAGES › Cage Work

Grid 200 rows × 18 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Sr No (auto) |
| B | Cage ID |
| C | Stage |
| D | Work Description |
| E | Contractor |
| F | Responsible Person |
| G | Start Date |
| H | Target Date |
| I | Status |
| J | Done Date |
| K | Days Overdue (auto) |
| L | Remarks |
| M | Last Meeting Update |

### CAGES › Contractor Master

Grid 50 rows × 8 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Contractor Name |
| B | Work Type |
| C | Contact Person |
| D | Phone |

### CAGES › Responsible Person Master

Grid 30 rows × 5 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Responsible Person |

### CAGES › Stage Master

Grid 20 rows × 3 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Stage |

### CAGES › Status Master

Grid 20 rows × 3 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Status |

### CAGES › Meeting Updates

Grid 1030 rows × 7 columns.
Header row: **1**.

| Col | Header |
|---|---|
| A | Meeting Date |
| B | Activity ID |
| C | Activity |
| D | Update |
| E | Approve |
| F | Approved By |
| G | Applied On |

## LINTUCIV – Lintu shed civil comparison

ID `1TWv282SHUIrbRtLKLhG3CMEzEt14qGH4bKHFCWTU2lI`

**NOT SHARED** with the service account: `403 PERMISSION_DENIED` on spreadsheets.get. Tabs not known.

## LINTUBOQ – Lintu shed PEB BOQ

ID `1chnAnSd2vqUUJlolHmkQkEu3INlDRmTPrXd6pNu1T2Q`

**NOT SHARED** with the service account: `403 PERMISSION_DENIED` on spreadsheets.get. Tabs not known.
