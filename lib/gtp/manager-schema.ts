// The GTP Manager's two tables. Migrations are not run on deploy, so the same additive SQL runs once per server process before the
// Manager's first query: IF NOT EXISTS, no existing table or row is touched. Kept equal to
// prisma/migrations/20261222250000_gtp_manager/migration.sql (tests/gtp/manager-schema.test.ts).

type Exec = (sql: string) => Promise<unknown>;
let ready: Promise<void> | null = null;

export const MANAGER_SQL = `-- GTP Manager and GTP Executive (Deepak, 22-Dec-26; lib/gtp/manager.ts, claude/GTP_MANAGER.md).
-- Additive only: two new tables. No existing table, column or row is changed or removed.
-- gtp_token: one row per GTP Manager step on a GTP docket record: the clarification token (GTP type and the values the draft left
-- without a source, asked together, with the answers), then the checklist result on the draft (RELEASED / SENT BACK).
CREATE TABLE IF NOT EXISTS gtp_token (
  id bigserial PRIMARY KEY,
  record_id text NOT NULL,          -- gtp_docket.id
  docket_no text,
  gtp_type text,
  status text NOT NULL,
  questions jsonb NOT NULL DEFAULT '[]'::jsonb,
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  checks jsonb,
  run_id text,                      -- gtp_auto_run.id of the draft the Manager worked on
  note text,
  raised_by text NOT NULL,
  raised_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT gtp_token_status_check CHECK (status IN ('OPEN', 'RELEASED', 'SENT BACK')),
  CONSTRAINT gtp_token_type_check CHECK (gtp_type IS NULL OR gtp_type IN ('Tender / Quotation', 'Approval', 'Production floor', 'Indicative'))
);
CREATE INDEX IF NOT EXISTS gtp_token_record_idx ON gtp_token (record_id, id DESC);

-- gtp_check_item: a mistake found on a GTP, added to the Manager's checklist so it is checked every time after.
CREATE TABLE IF NOT EXISTS gtp_check_item (
  id bigserial PRIMARY KEY,
  text text NOT NULL CHECK (length(trim(text)) > 0),
  active boolean NOT NULL DEFAULT true,
  from_token bigint,
  added_by text NOT NULL,
  added_at timestamptz NOT NULL DEFAULT now()
);
-- Mistakes already found on 22-Dec-26 (ENQ-21909, Sunilji's real GTP against the JBVNL spec), so they are on the checklist from day one.
INSERT INTO gtp_check_item (text, added_by)
SELECT t, 'deepak@laserpowerinfra.com' FROM (VALUES
  ('Voltage and frequency variation exactly as the spec (ENQ-21909: GTP said +-10% / +-5%, spec cl. 1.5.10.1 says +10% -15% / +3%)'),
  ('Embossing text exactly as the spec, with the company name "Laser Power & Infra Limited" (ENQ-21909: "LASER ELECTRIC")'),
  ('Number of armour strips matches the coverage the design gives (ENQ-21909: 58 strips against about 68 at full coverage)'),
  ('Short-circuit ratings of screen and armour show their basis (ENQ-21909: screen 0.58 kA for 3 s, basis not clear)')
) AS v(t) WHERE NOT EXISTS (SELECT 1 FROM gtp_check_item);
`;

/** The migration's statements, one by one (comments dropped). */
export function managerSchemaStatements(sql = MANAGER_SQL): string[] {
  return sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").split(/;\s*(?:\n|$)/).map((s) => s.trim()).filter(Boolean);
}

export function ensureManagerSchema(exec: Exec): Promise<void> {
  ready ??= (async () => { for (const s of managerSchemaStatements()) await exec(s); })().catch((e) => { ready = null; throw e; });
  return ready;
}
