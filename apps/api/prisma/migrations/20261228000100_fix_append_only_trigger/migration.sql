-- EvidenceFile uses evidenceId as its primary key, unlike the ledger tables' id columns.
-- Keep the append-only guard generic without dereferencing a column absent from OLD.
CREATE OR REPLACE FUNCTION orosi_forbid_change() RETURNS trigger AS $$
DECLARE
  row_key TEXT;
BEGIN
  row_key := COALESCE(to_jsonb(OLD)->>'id', to_jsonb(OLD)->>'evidenceId', '<unknown>');
  RAISE EXCEPTION 'orosi: % is append-only (% on %)', TG_TABLE_NAME, TG_OP, row_key
    USING ERRCODE = 'integrity_constraint_violation';
END;
$$ LANGUAGE plpgsql;
