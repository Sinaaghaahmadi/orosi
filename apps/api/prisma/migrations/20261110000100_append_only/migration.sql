-- Orosi pillar 2: the ledger only grows. Journal entries, lines, statements and audit events
-- can never be updated or deleted; corrections are reversing entries. Closed periods accept no entries.
-- (Statement.status is derived and is the single allowed column change.)

CREATE OR REPLACE FUNCTION orosi_forbid_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'orosi: % is append-only (% on %)', TG_TABLE_NAME, TG_OP, OLD.id
    USING ERRCODE = 'integrity_constraint_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER journal_entry_append_only
  BEFORE UPDATE OR DELETE ON "JournalEntry"
  FOR EACH ROW EXECUTE FUNCTION orosi_forbid_change();

CREATE TRIGGER journal_line_append_only
  BEFORE UPDATE OR DELETE ON "JournalLine"
  FOR EACH ROW EXECUTE FUNCTION orosi_forbid_change();

CREATE TRIGGER audit_event_append_only
  BEFORE UPDATE OR DELETE ON "AuditEvent"
  FOR EACH ROW EXECUTE FUNCTION orosi_forbid_change();

CREATE TRIGGER approval_append_only
  BEFORE UPDATE OR DELETE ON "Approval"
  FOR EACH ROW EXECUTE FUNCTION orosi_forbid_change();

CREATE TRIGGER evidence_append_only
  BEFORE UPDATE OR DELETE ON "Evidence"
  FOR EACH ROW EXECUTE FUNCTION orosi_forbid_change();

-- statements: no delete; the only update allowed is the derived status column
CREATE OR REPLACE FUNCTION orosi_statement_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'orosi: Statement is append-only' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW."amountRial" IS DISTINCT FROM OLD."amountRial"
     OR NEW."lines" IS DISTINCT FROM OLD."lines" OR NEW."hash" IS DISTINCT FROM OLD."hash"
     OR NEW."periodId" IS DISTINCT FROM OLD."periodId" OR NEW."unitId" IS DISTINCT FROM OLD."unitId"
     OR NEW."dueDate" IS DISTINCT FROM OLD."dueDate" OR NEW."issuedAt" IS DISTINCT FROM OLD."issuedAt" THEN
    RAISE EXCEPTION 'orosi: only Statement.status may change' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER statement_guard
  BEFORE UPDATE OR DELETE ON "Statement"
  FOR EACH ROW EXECUTE FUNCTION orosi_statement_guard();

-- a closed period accepts no new entries
CREATE OR REPLACE FUNCTION orosi_period_lock() RETURNS trigger AS $$
DECLARE s "PeriodStatus";
BEGIN
  SELECT status INTO s FROM "FiscalPeriod" WHERE id = NEW."periodId";
  IF s = 'CLOSED' THEN
    RAISE EXCEPTION 'orosi: period % is closed', NEW."periodId" USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER journal_entry_period_lock
  BEFORE INSERT ON "JournalEntry"
  FOR EACH ROW EXECUTE FUNCTION orosi_period_lock();

-- a closed period can only move forward: status CLOSED is final
CREATE OR REPLACE FUNCTION orosi_period_forward_only() RETURNS trigger AS $$
BEGIN
  IF OLD.status = 'CLOSED' AND (NEW.status IS DISTINCT FROM 'CLOSED' OR NEW."hash" IS DISTINCT FROM OLD."hash" OR NEW."closedAt" IS DISTINCT FROM OLD."closedAt") THEN
    RAISE EXCEPTION 'orosi: a closed period cannot be reopened' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER fiscal_period_forward_only
  BEFORE UPDATE ON "FiscalPeriod"
  FOR EACH ROW EXECUTE FUNCTION orosi_period_forward_only();

-- per-fund balance: deferred check that every entry balances within each fund
CREATE OR REPLACE FUNCTION orosi_check_balance() RETURNS trigger AS $$
DECLARE bad RECORD;
BEGIN
  SELECT "entryId", fund, SUM("debitRial") - SUM("creditRial") AS diff
    INTO bad
    FROM "JournalLine"
   WHERE "entryId" = NEW."entryId"
   GROUP BY "entryId", fund
  HAVING SUM("debitRial") <> SUM("creditRial")
   LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'orosi: entry % is unbalanced in fund % by %', bad."entryId", bad.fund, bad.diff
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER journal_line_balance
  AFTER INSERT ON "JournalLine"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION orosi_check_balance();
