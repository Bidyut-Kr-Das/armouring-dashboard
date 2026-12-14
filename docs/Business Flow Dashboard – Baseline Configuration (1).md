# Business Flow Dashboard – Baseline Configuration

Dec 9, 2026 · @Deepak

## Purpose aur waterproof ke 6 niyam

Yeh dashboard Enquiry se Payment tak ka poora business cycle 16 stages mein ek hi jagah dikhayega. Cycle waterproof tab mana jaayega jab koi bhi item do stages ke beech gum na ho sake, aur har gap ka koi zimmedar ho.

1. **Ek item, ek stage:** har contract line har waqt theek ek hi current stage par dikhe. Kisi stage par na ho, ya do stages par ho, to woh turant red hai.
2. **Ek number ki dori:** har stage pichle stage ka document number apne andar rakhe (Golden thread, neeche).
3. **Har stage ka owner aur ek backup owner:** kaam kabhi ek hi vyakti par atka na rahe.
4. **Har gap ki ghadi:** pichla stage band hote hi ghadi chalu ho, aur handoff mail ya document aane par band ho.
5. **Do source, ek sach:** har stage ka data kam se kam do jagah se milaya jaaye (ERP, terminal, sheet). Farak dikhe to flag.
6. **Har badlaav ka log:** kisne, kab, kya aur kyon badla, sab record ho. Purana data kabhi mita kar nahi likha jaaye.

## Terminal ka logic (Phase A ke liye)

Terminal (192.168.1.190:4173, "LASERPOWER ENQUIRY") Phase A aur kuch aage ke stages pehle se chala raha hai. Isliye isey dobara banana nahi hai, iska data aur niyam Business Flow mein jodne hain. 9 Dec 2026 ko terminal mein 6,101 enquiry records aur 585 sales contract lines thi.

**Data kahan se aata hai:** Smartsheet pipeline ("Smartsheet live"), aur ERP ki teen reports: ERP tenders, ERP quotation lines, ERP contract lines.

**Enquiry kaise banti hai:**

- Do raaste: "New enquiry" form (haath se), aur "Enquiry mails" (AI aane wale mail padh kar khud enquiry banata hai).
- Jo mail purani enquiry jaisa lage, ya AI ko cable/conductor enquiry na lage, woh insaan ke faisle ke liye alag list mein rukta hai. Yeh terminal ka pehla backup hai.
- Har enquiry ko docket number milta hai: `ENQ-xxxxx-25-26`.

**Enquiry ke fields:** enquiry date, party, docket no., location/utility, quotation no., contract no., Lost / Still Scope, quotation date, account holder (marketing), allocated to, status, email ID, email subject, contact no., reverse auction (Yes/No), CVA value, type (Tender / Purchase / Budgetary / Laser Tender), item, tender qty, attachment, price basis, RM rate (AL aur CU, Rs/kg).

**Allocation:** "Allocate tender" se enquiry kisi ek vyakti ko di jaati hai (PRITIKANA, TASHMITA, AKASH, RITWICK, ANISH KUKREJA, ANIRUDH BANNERJEE). Left panel mein totals dikhte hain: total, tenders, purchases, unallocated, with quotation, aur har vyakti ke paas kitne.

**Terminal ke menu aur Business Flow mein unki jagah:**

| Terminal menu | Pages | Business Flow mein |
| --- | --- | --- |
| Enquiry | Home, New enquiry, Enquiry mails, Item wise breakup, No ERP code | Stage 1 Enquiry |
| Quotation and Cost | Quotation history, Auto quotation, Cost calculation sheet, Cost calculation tender & budgetary, Quotation export and review, Today's rate chart | Stage 2 Quotation |
| Masters | BOM, CSD, BOM quad, DD, Drums per truck, Item, Specification | Sab stages ke master data |
| Attachments and Approvals | Type test, Pre-approved GTP, Costing sheet, Board attachment | Stage 2 ke backup documents |
| Supply and Performance | Supply history, Performance history | Stage 2 (party ka record) |
| Contract Execution | Sales contract, Lot review, Pending order, TVA, RM req against balance MC | Stage 3 SC se Stage 5 tak, aur RM cost center |
| Logistics | Ready to ship, Planning, Pre-planning, Booking deadlines, Schedule overdue, Gap list (7 days) | Stage 12 se 14, aur Logistics cost center |
| PV | PV | Stage 15 Invoice (price variation) |
| Reports | Page status, ERP tenders, ERP quotation lines, ERP contract lines | Data health aur sync check |

**Sabse zaroori baat:** chain pehle se judi hui hai. Enquiry row mein Quotation no. aur Contract no. dono hain, aur Sales contract mein Quotation no. hai (jaise S426Y-00136 → LQ26Y-00749). Isliye Enquiry → Quotation → SC ka link ERP se automatic ban sakta hai.

Sales contract mein yeh quantities bhi pehle se hain: contract qty, MFG clearance qty, balance contract qty, pending offer MC, pending DI insp, pending DI cont, balance dispatch qty, cancelled qty, invoice qty, % balance. Inhi se aage ke leak checks banenge.

## Tender dashboard (Stage 0, Enquiry se pehle)

Tender Executive Dashboard (192.168.1.190:3126/v2/tenders) Enquiry se pehle ka stage chalata hai: tender dhoondhna, chhaantna, participate karna aur result. Isliye Business Flow mein yeh **Stage 0: Tender** banega, aur jeete ya participate kiye tender Docket No. ke zariye Stage 1 Enquiry se judenge. 9 Dec 2026 ko isme 1,909 tenders the (upload 1 Jan se 9 Dec 2026).

**Iska logic:**

- Tender upload hote hain (GeM aur doosre portals), aur AI har tender ki relevance batata hai (Yes / No, kaaran ke saath).
- Teen approval kadam: APP, APS, APM (Y / N), phir tender kisi vyakti ko assign hota hai (By person).
- Har tender teen haalat mein se ek mein hota hai: Pre (participation se pehle), Post (participate kiya), Not participated (kaaran ke saath).
- Upar ke counts: AI relevance yes (all / unallocated), APM yes (allocated / unallocated).

**Mukhya fields (103 columns mein se):** reference no. (jaise GEM/2026/B/8128109), organization, tender brief, deadline, location, value, EMD aur uska payment mode / BG / UTR, document fees, bid validity, contract period, RA (reverse auction), turnover aur experience shartein, inspection required, docket no., contract no., LOI / PO no., our rank, our value, L1 / L2 aur farak %, competitors, proposed ERP item name aur quantity, CVA, raw materials, next action.

**Menu:** Tenders (New design, Tenders, Pre Participation, Post Participation, Not Participated, Quotation Pending, AI Analysis), Operations (Supply History, Railways, Master Item List, Performance Certificates, EMD Merged), Reference (Links and Password, Activity, SOP).

**Business Flow mein jagah:**

| Tender dashboard | Business Flow |
| --- | --- |
| Reference no., AI relevance, APP / APS / APM, assign | Stage 0 Tender |
| Docket no. | Stage 1 Enquiry se link (ENQ docket) |
| Quotation Pending | Stage 2 Quotation ka gap |
| Our rank, L1 / L2, competitors, result | Stage 0 ka result: jeeta / haara, aur haare ka kaaran |
| LOI / PO no., Contract no. | Stage 3 Sales Contract se link |
| EMD, BG / UTR, EMD Merged | Finance cost center (paisa jo tender mein ruka hai) |
| Performance Certificates, Supply History | Stage 0 aur 2 ke supporting documents |

Golden thread ab Tender reference no. se shuru hogi: Tender ref. no. → ENQ docket → Quotation no. → SC line. Haare hue tender bhi record mein rahenge, taaki win / loss ka hisaab Flow Home par dikhe.

## Golden thread: document number ki dori

Har stage ka document pichle stage ka number apne andar rakhega, aur SC line poori chain ki chaabi hogi. Enquiry aur Quotation SC se Quotation no. ke zariye judte hain, jo ERP mein pehle se hai.

&#91;embedded content: Golden thread · 16 stages, 6 phases\]

Kisi bhi item par click karne se yahi chain us item ke asli numbers aur dates ke saath khulegi.

## 16 stages ka template

Har stage ka kaam ek hi template par likha jaayega. Neeche start trigger, done proof aur data source suggested hain. Owner, backup owner aur standard time aapko bharne hain.

| # | Stage | Start trigger | Done proof (document) | Data source | Owner | Backup owner | Standard time (din) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Enquiry | Mail, portal ya GeM se enquiry aaye | ENQ docket no. | Terminal: Enquiry mails, New enquiry |  |  |  |
| 2 | Quotation | Enquiry allocate ho | Quotation no. (LQ / LT / LG / LB) + costing sheet | Terminal + ERP quotation lines |  |  |  |
| 3 | Sales Contract | Party ka PO / LOA aaye | SC no. / line, Quotation no. ke saath | ERP contract lines, terminal Sales contract |  |  |  |
| 4 | MC | SC ban jaaye | MC no. | ERP / SFG |  |  |  |
| 5 | Production Order | MC release ho | Production order no. (P726Y Kharagpur, P126Y Poly Park) | ERP, dashboard "MC to production order" |  |  |  |
| 6 | Production Planning | Production order + RM available | Club & Run lot + approved machine card | Club & Run, PPC |  |  |  |
| 7 | Production Tracking | Card issue ho | Saare process stages complete, FG stock mein | Cards, Factory, ERP stage data |  |  |  |
| 8 | Inspection Offer | FG call ke liye ready | Offer no. (O126Y) | ERP, "Offers to raise" |  |  |  |
| 9 | Inspection Nomination | Offer bheja gaya | Customer ka nomination (inspector, date) | Gmail |  |  |  |
| 10 | Inspection Entry | Inspection ho gaya | ERP mein inspection entry / MOM | ERP |  |  |  |
| 11 | NABL Reports | Samples / test lab ko gaye | NABL report no. | Lab mail, Drive |  |  |  |
| 12 | DI | Inspection + reports customer ko gaye | Customer ka DI | Gmail |  |  |  |
| 13 | DI Entry | DI aaya | ERP mein DI entry no. | ERP |  |  |  |
| 14 | Financial Clearance | DI entry ho gayi | Accounts clearance (advance / LC / credit limit) | Accounts, ERP |  |  |  |
| 15 | Invoice | Clearance + vehicle ready | Invoice no. + LR no. (PV lagu ho to PV ke saath) | ERP, Logistics, terminal PV |  |  |  |
| 16 | Payment Follow-up | Invoice customer ko gaya | Payment receipt / UTR entry | Accounts, ERP, Gmail |  |  |  |

Har stage ka red flag ek hi niyam se banega: standard time paar ho aur done proof na aaya ho, to owner ko alert jaayega. Uske baad backup owner, aur phir HOD ko.

## 15 gaps: handoff mail aur ball kiske paas

Do stages ke beech ka gap ek handoff mail ya document se band hota hai. Dashboard har gap ki ghadi aur "ball kiske paas hai" dikhayega. Isse review mein seedha pata chalega ki aaj humein kya band karna hai aur kiske liye bahar follow-up karna hai.

| # | Gap | Handoff (mail / document) | Ball kiske paas |
| --- | --- | --- | --- |
| 1 | Enquiry → Quotation | Quotation bhejna | Hum (Sales) |
| 2 | Quotation → SC | Party ka PO / LOA aana | Customer |
| 3 | SC → MC | MC release | Hum (Sales → Planning) |
| 4 | MC → Production Order | Production order release to plant | Hum (Planning) |
| 5 | Production Order → Planning | RM availability confirm | Hum (Purchase / Stores) |
| 6 | Planning → Tracking | Machine card issue | Hum (PPC) |
| 7 | Tracking → Offer | Inspection offer bhejna | Hum (QA) |
| 8 | Offer → Nomination | Inspector nomination aana | Customer |
| 9 | Nomination → Inspection Entry | Inspection report / MOM | Customer / TPI |
| 10 | Inspection Entry → NABL | Lab report aana | Lab |
| 11 | NABL → DI | DI aana | Customer |
| 12 | DI → DI Entry | ERP mein DI entry | Hum |
| 13 | DI Entry → Clearance | Accounts clearance | Hum (Accounts) |
| 14 | Clearance → Invoice | Invoice + LR bhejna | Hum (Logistics / Accounts) |
| 15 | Invoice → Payment | Payment reminder / receipt | Customer |

**Gap ka status teen mein se ek hoga:** mail nahi gaya / mail gaya, jawab baaki / band.

**Mail tagging ka niyam:** har handoff mail ke subject mein document number hona zaroori hai, jaise `[S426Y-00042/1] Inspection Offer O126Y-296`. n8n Gmail padh kar sahi gap par tick lagayega aur mail ko item chain mein jod dega. Bina number wale mail ek "untagged" list mein jaayenge, jahan insaan unhe sahi item se jodega.

## Inspection se Dispatch: meeting mein tay niyam

Stages 8 se 15 ke liye meeting mein yeh niyam tay hue. Dashboard inhe isi roop mein lagayega, aur yeh in stages ke standard time aur escalation ban jaayenge.

### Inspection ki taiyaari (stages 8 se 10)

- Har contract ke inspection ke saare documents pehle se map honge. Woh proposed inspection date se **kam se kam 4 din pehle** ready hone chahiye: packing list, RM documents, TC aur inspection report. Inspector zyadatar sample test karte hain aur report taiyaar maangte hain.
- Conductor aur doosre documents (RM, TC) pehle ban sakte hain. Cable ki packing list pehle nahi ban sakti, kyunki cut length production ke baad hi pata chalti hai.
- Ek fixed length par cut karwane ka idea reject hua. Cable jaise katti hai waise katti hai, aur report ki length na mile to wastage hota hai.
- **Packing list ka niyam:** packing list last date par generate hogi. Tab tak bhari gayi lengths waisi hi rahengi. Khaali lengths TP standard length se apne-aap bhar jaayengi.
- System record karega: scheduled inspection date, inspector aaya ya nahi, aur agle din reschedule hua ya nahi.
- Client ko notification jaayega jab inspection chal raha ho, aur jab poora ho jaaye. Report aana aur uski entry bhi system mein track hogi.

### NABL report (stage 11)

- NABL report aate hi report customer ko apne-aap bhej di jaayegi.
- Timeline: bina NABL 3 din, NABL ke saath 7 din.
- NABL ki details acceptance report mein hoti hain. Woh OCR se nikali jaayengi.
- Report time par na aaye to Shambhu account holder (jaise Sumit) ke saath review meeting bulayenge.
- Phir bhi hal na ho to 2 din ke andar agli review meeting mein Speaker 2 apne-aap bulaye jaayenge, agenda mein kaaran ke saath.
- Is process ka naam: **Auto Meeting with Escalation Matrix**.

### DI se Dispatch (stages 12 se 15)

- DI, dispatch entry aur uske against FO aapas mein jode jaayenge, taaki flow apne-aap chale. Dispatch sanction bhi automatic hoga. Abhi ke validation triggers waise hi chalte rahenge.
- **Financially atki DI:** approval matrix dikhayega ki DI approval kis level par aur kitne samay se atka hai. Samay ke hisaab se trigger chalenge.

| Kadam | Kab | Kise bulaya jaayega |
| --- | --- | --- |
| 1 | Financial blocker dikhe | Amit ji; atke financial mudde par hafte mein do meeting |
| 2 | Delivery phir bhi ruki ho | Akhilesh ji, Devesh aur Akshat (teeno, koi ek nahi), bulaane ka kaaran saath |
| 3 | 5 din tak hal na ho | Speaker 2, kaaran ke saath |

- **Non-financial deri:** DI approved hai par maal ready ya dispatch nahi hua, to trigger production team ko jaayega. Production aur marketing team ki meeting hogi.
- DI expiry wale cases sabse pehle aur alag se discuss honge.
- Client ko DI deri par automatic follow-up abhi nahi jaayega. Deri sirf meeting matrix mein jaayegi; is par baad mein dobara socha jaayega.

### Meeting ka format

| Level | Samay | Kaun |
| --- | --- | --- |
| Pehla level | Subah 10:30 se 11:30 | Stage owner aur account holder |
| Doosra level | Dopahar 3 baje ke baad | Speaker 2 ke saath |
| Common meeting | Hafte mein do baar, agenda-wise script | Jin subjects mein kami hai, sab ek saath |

Subah ka slot isliye chuna gaya ki us samay log office mein hote hain. Meetings abhi ke system se hongi: recording, aur judne ke liye phone call reminder, kyunki kai log loop mein nahi hote. Cost ki baat alag subject mein hogi.

### Next steps

- [ ] Speaker 2: packing list logic set karna (last date par generate, khaali length TP standard length se)
- [ ] Speaker 1: DI, dispatch entry aur FO interlink karna, aur dispatch sanction automate karna

## Har stage par backups aur leak checks

Har stage par 6 backups ek saath lagenge, taaki ek chook ho to doosra pakad le.

| Backup | Kya karta hai | Kaise |
| --- | --- | --- |
| B1 Data milan | Do source ka data roz milaya jaaye | ERP vs terminal vs sheet; farak hone par flag |
| B2 Backup owner | Owner chhutti par ho ya time par kaam na kare, to kaam backup owner ke paas jaaye | Har stage mein do naam |
| B3 Escalation | Time paar hone par upar tak khabar jaaye | Owner → Backup → HOD → MD, n8n se WhatsApp / mail |
| B4 Sync health | Har page par "last synced" ka samay dikhe | Data tay ghante se purana ho to page par red patti |
| B5 Roz ki copy | Har stage ki table ka roz snapshot | Drive / Sheet mein; system band ho to kaam chalta rahe |
| B6 Manual fallback | Dashboard ya ERP band ho to bhi kaam na ruke | Har stage ka print / sheet format; baad mein entry |

Iske saath har badlaav ka log rahega (kisne, kab, kya, kyon), jaisa Club & Run mein pehle se hai.

**Leak checks (waterproof ka asli test):** do lagaataar stages ki quantity hamesha milni chahiye. Na mile to item kahin gum hai.

- SC qty = MC bani + MC baaki + cancelled
- MC qty = Production order bana + PO baaki
- Production order qty = Produced + Production mein
- Produced = Offer kiya + Offer baaki
- Offer kiya = Inspect hua + Inspection baaki
- Inspect hua = DI aaya + DI baaki
- DI qty = Invoice hua + Dispatch baaki
- Invoice value = Payment aaya + Outstanding

Koi bhi line na mile to woh item turant "Leak" list mein jaayega, owner ke naam ke saath.

## Cost center layer

Cost centers order flow ko maal aur service dete hain. Har cost center kis stage se demand leta hai aur kis number par kharcha book karta hai, yeh pehle se tay hoga. Isi se har order ka margin (quotation cost vs actual cost) nikalega.

| Cost center | Demand kahan se | Kis stage ko feed | Kharcha kis number par | Abhi kahan hai |
| --- | --- | --- | --- | --- |
| Raw Materials (Al / Cu rod, steel wire / strip, XLPE / PVC compound) | MC / Production order ka BOM | 6 Planning | Production order / Lot | BOM checks, Steel to bobbin, terminal "RM req against balance MC" |
| Consumables (tapes, binders, packing, drums, spares) | Planning + Dispatch | 7 Tracking, 15 Invoice | Machine / Stage, ya Order | Nahi hai |
| Purchases (PR → PO → GRN → Bill) | RM / Consumable ki kami | RM aur Consumables | Vendor PO → Production order | Material in (adhoora) |
| Logistics Inbound | Purchase PO | GRN / Material in | Vendor PO | Nahi hai |
| Logistics Outbound | DI + Clearance | 15 Invoice (LR / vehicle) | DI / Invoice | Terminal Logistics menu |
| Quality & Testing (inspection, NABL fees) | Inspection Offer | 10 Inspection, 11 NABL | Offer no. | Adhoora |
| Production Conversion (machine, labour, power) | Planning | 7 Tracking | Stage / Machine | Stage cost |

Har cost center ke liye bhi 7 cheezein tay hongi: trigger, supply, owner, key document, standard lead time, kharcha kis number par, aur red flag (material late, plan block, budget se zyada).

## Screens, user views aur theme

**Navigation:** top bar mein `Business Flow | Kharagpur | Dhulagori`. Business Flow company-level hai. Kharagpur aur Dhulagori ke pages (Club & Run, Cards, PPC, Factory) Phase C "Banana" ka drill-down hain aur jaise hain waise rahenge.

**Business Flow ke andar 5 screens:**

1. **Flow Home:** 16 stages ki ek line. Har box mein items / km / Rs, kitne din se ruke, kitne red.
2. **Gap Tracker:** 15 gaps, "Hum" aur "Customer / Bahar" filter ke saath.
3. **Leak list:** jin items ki quantity do stages mein nahi mil rahi.
4. **Cost Centers:** har function ka card (is mahine ka kharcha, pending, red), aur stage × function matrix.
5. **Item chain + Order P&L:** ek contract line Enquiry se Payment tak, saath mein quotation cost vs actual cost.

**Har user ke liye alag view, data ek hi:** sab users ek hi data dekhenge. Farak sirf itna hai ki kitna dikhe aur kaise dikhe. Login ke saath user ka view tay hoga, aur upar ek switch se badla ja sakega.

| View | Kiske liye | Kya dikhega | Kaisa dikhega |
| --- | --- | --- | --- |
| Unsmart | Shop floor, jinhe app chalana naya hai | Sirf "aaj mera kaam" list, ek tap se Done, photo upload | Bade button, icons, Hindi / Bengali shabd, mobile pehle |
| Simple | Data entry, stage owners | Apne stage ka pending list aur handoff mail ka status | Saaf, kam columns, koi chart nahi |
| Smart | Coordinators, executives | Stage page filters ke saath, gap tracker, mail tagging | Tables, filters, export |
| Very Smart | Planners, analysts, IT | Sab kuch: matrix, leak checks, raw data, rules, sync health | Poori tables, drill-down, settings |
| Management | HODs | Flow Home, red list, "ball humare paas" gaps, cost center summary | Cards aur chhote charts, ek screen |
| Royal | MD, board, bahar ke visitors | Ek page: order book, production, dispatch, collection, margin, top 5 red items | Logo ke saath premium theme, print / PDF ready |

**Theme (laserpowerinfra.com se liya):**

| Cheez | Value |
| --- | --- |
| Logo | [lpi-logo.png](https://laserpowerinfra.com/wp-content/uploads/2025/09/lpi-logo.png), favicon [lpi-favicon.png](https://laserpowerinfra.com/wp-content/uploads/2025/09/lpi-favicon-150x150.png) |
| Primary red | #E9232E (buttons, red flags se alag rakhne ke liye accent) |
| Dark navy | #1F2531 (header, Royal view ka background) |
| Brand blue | #303889 (headings, links) |
| Background | #FFFFFF |
| Font | Manrope (backup: Arial, Helvetica) |

Brand red aur "red flag" ka red alag rakhna hoga, warna har button chetavni jaisa lagega. Red flag ke liye alag status rang (red / amber / green) aur saath mein shabd ya icon bhi, sirf rang nahi.

Theme [laserpowerinfra.com](https://laserpowerinfra.com/) se liya gaya hai.

## Banane ka kram aur khule faisle

Baseline pakki hone ke baad kaam is kram mein hoga:

1. Business Flow tab, theme aur 6 user views ka dhaancha.
2. Golden thread: terminal (Enquiry, Quotation, SC) aur ERP ko ek chain mein jodna.
3. Flow Home + Leak list (Sales contract ki quantities se).
4. Gap Tracker + Gmail tagging (n8n).
5. Raw Materials + Purchases cost centers, kyunki inke bina planning sahi nahi hogi.
6. Logistics, Consumables, Quality & Testing.
7. Order P&L aur Royal view.

**Khule faisle (aapko tay karne hain):**

- [ ] Har stage ka owner aur backup owner
- [ ] Har stage aur har gap ka standard time (din)
- [ ] Handoff mails shared mailbox (sales@, qa@) se jaate hain ya personal Gmail se
- [ ] Lighthouse ERP mein cost center codes pehle se hain ya naye banane honge
- [ ] Escalation mein MD tak kitne din baad jaaye
- [ ] Kaunsa user kaunse view mein aayega (user list)
