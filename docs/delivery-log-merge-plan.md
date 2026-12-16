# Transporter delivery log into the dashboard: plan (16-Dec-26)

Source app: `D:\transporter_delivery_logs_dashboard` (Next.js + Prisma, own DB `DeliveryDB` on 192.168.1.190, Google Sheet
`19oxRDn6uiERIB97Jjz75aR2cEjzdWCFMWsnQJpDX2qg` gid 0 read as CSV). Goal: its data comes here linked by foreign keys into the
order flow (contract → MC → offer → inspection → DI → invoice → delivery), shown in our one shared table. Nothing random.

## 1. What the source holds

| Table | Rows | Keep? |
|---|---|---|
| `Delivery` | one per invoice line (sheet row) | yes: becomes `deliveries` |
| `AuditLog` | field changes (delivery, user, old, new) | yes: becomes `delivery_changes` |
| `User` (ADMIN/OPERATOR/VIEWER) | its own logins | no: our users and page access |

`Delivery` fields: diNo, invoiceNo, date, buyerName, transporterName, truckNumber, driverContactNo, lrNo, freightOrder,
toPlaceName, address, itemName, drumQty, deliveryStatus, remarks, deliveryRemarks, vehicleReachedDate, deliveryDate,
storeRemarks, storeOtherDetails, hasMismatch, mismatchDetails.

Weak points to fix on the way in:
- No stable key: `id` is random and remade on a reset; rows are matched by invoice+DI+item name+drum qty+date.
- All text: dates and quantities are strings; item and party are names, no codes.
- Status is derived: DELIVERED when "DELIVERY REMARKS" contains YES, else PENDING.
- `storeRemarks`, `storeOtherDetails` exist only in that app (not in the sheet): must be carried over.

## 2. Our keys today

| Document | Table | Key | Points to |
|---|---|---|---|
| Contract line | `sales_contract_lines` | (contract_no, slno) | item_code, acc_code |
| MC line | `sales_mc_lines` | (mc_no, slno) | contract_no |
| Offer (inspection call) | `sales_offers` | (offer_no, slno) | mc_no, contract_no, contract_slno |
| Inspection | `sales_inspections` | (inspection_no, slno) | offer_no, mc_no |
| DI | none (read live from SFG API, pending only) | – | – |
| Invoice line | `sale_bill_lines` | id (autoincrement, remade each sync) | contract_no, item_code, fo_no |
| Item | `ref_erp_item` | code | – |
| Party | `ref_party` | name | – |
| Transporter | none | – | – |
| Freight rate | `freight_rate` | id | to_pin, vehicle_type |

The sales_* and sale_bill_lines tables are replaced on every sync and carry no FKs, so nothing can FK into them.

## 3. New tables (all keyed, never emptied by a sync)

1. `dispatch_instructions`: PK `di_no`; di_date, contract_no, contract_slno, mc_no, item_code, qty.
2. `invoices`: PK `invoice_no`; invoice_date, `di_no` FK → dispatch_instructions, contract_no, fo_no.
3. `transporters`: PK id, `name` unique (trimmed, upper case).
4. `deliveries`: PK id;
   - nullable FKs: `invoice_no` → invoices, `di_no` → dispatch_instructions, `fo_no` → freight_orders,
     `transporter_id` → transporters; a no we do not hold gets a bare row (seen_only) so the delivery is always kept; item name stays text;
   - line_no, truck_no, driver_phone, lr_no, fo_no, to_place, address, drums (int);
   - status CHECK (pending | delivered), vehicle_reached_on, delivered_on (date);
   - remarks, delivery_remarks, store_remarks, store_other; synced_at;
   - UNIQUE (invoice_no, item_code, line_no).
5. `delivery_changes`: PK id; delivery_id FK → deliveries, user_id FK → users, field, old, new, at.

Flow read: delivery → invoice → DI → (mc_no, contract_no) → offer / inspection → contract → enquiry.

## 4. Data in

- Sync: sheet → upsert by (invoice_no, item_code, line_no); a row gone from the sheet is marked, not deleted.
- DI and invoice headers: upserted from the SFG Data API / sale bill sheet before deliveries.
- One-time move from DeliveryDB: rows plus store remarks plus audit history (user matched by email).
- A row whose invoice / DI / item does not resolve is not inserted: it goes to a "could not link" list to fix at source.

## 5. Screen

- 0 Logistics → sidebar "Deliveries" (beside Rate chart): one shared table (`lib/tables/defs-*`, `deliveries`).
- Small stat strip: total, pending, delivered, not linked.
- Edit in the side sheet (status, dates, remarks, store fields), each change to delivery_changes.
- Inner tab "Could not link" for the rejected rows.
- Dropped: their login, user admin, Excel export (the shared table exports), mismatch modal.

## 6. Open decisions (user)

1. Master going forward: Google Sheet stays the source, or this page becomes the entry point and the sheet retires?
2. DI header source: which SFG Data API table lists all DIs (not just pending)?
3. Rows without an invoice (DI-only / buyer-only): hold in "could not link", or allow invoice_no empty?
4. Nav: 0 Logistics → Deliveries, or 9 Dispatch instruction?
5. Read access to DeliveryDB to count how many rows link before building.

## 7. Build order (after the decisions)

1. Migration: the five tables (additive only).
2. Header sync: DIs, invoices, transporters.
3. Delivery sync + resolver + "could not link" list, with tests on the key resolution.
4. One-time import from DeliveryDB.
5. Table def + page + side-sheet edit.
