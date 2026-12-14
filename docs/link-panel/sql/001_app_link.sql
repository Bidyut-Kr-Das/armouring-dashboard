-- Link panel tables. Run once on the Tenders app database. Additive only: nothing existing is changed.

-- ERP landing tables (filled by the TENDER DUMP sheet sync; columns follow CONT DUMP / QTN DUMP).
-- Skip these two create statements if the sync already created tables with these names.
create table if not exists erp_cont (
  contract_no    text not null,
  item_code      text,
  quotation_no   text,
  contract_qty   numeric,
  cont_value     numeric,
  party_ref_no   text,          -- client PO no, if the dump carries it
  party_name     text,
  schedule_end   date,          -- contract delivery schedule end, if the dump carries it
  synced_at      timestamptz not null default now()
);
create index if not exists erp_cont_contract_idx on erp_cont (contract_no, item_code);

create table if not exists erp_qtn (
  quotation_no   text not null,
  enquiry_no     text,          -- = Docket No (ENQ-nnnnn-yy-yy)
  item_code      text,
  utility        text,
  synced_at      timestamptz not null default now()
);
create index if not exists erp_qtn_quotation_idx on erp_qtn (quotation_no);

-- One row per won order line, with docket no and utility from the quotation dump.
create or replace view v_won_orders as
select
  c.contract_no                    as contract_vr_no,
  c.item_code                      as item_code,
  c.party_ref_no                   as po_no,
  c.quotation_no                   as quotation_no,
  (select q.enquiry_no from erp_qtn q
     where q.quotation_no = c.quotation_no and q.enquiry_no is not null limit 1) as docket_no,
  (select q.utility from erp_qtn q
     where q.quotation_no = c.quotation_no and q.utility is not null limit 1)    as utility,
  c.party_name                     as customer,
  c.contract_qty                   as ordered_qty,
  c.schedule_end                   as schedule_end
from erp_cont c;

-- Links confirmed or made by a person. Automatic links are recomputed each time and are not stored.
create table if not exists app_link (
  plan_ref    text primary key,         -- Club & Run plan row id
  order_key   text not null,            -- contract_vr_no|item_code
  method      text not null check (method in ('contract','po','quotation','docket','candidate','manual')),
  confidence  text not null check (confidence in ('high','candidate','confirmed')),
  note        text,
  created_by  text not null,
  created_at  timestamptz not null default now()
);

-- Every command typed in the panel.
create table if not exists link_event (
  id        bigserial primary key,
  at        timestamptz not null default now(),
  user_id   text not null,
  cmd       text not null,
  result    text not null
);
create index if not exists link_event_at_idx on link_event (at desc);
