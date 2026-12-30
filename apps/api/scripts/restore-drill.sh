#!/usr/bin/env bash
# Disposable CI only. No dump leaves the service container/pipe.
set -euo pipefail
[[ "${CI:-}" == true && "${GITHUB_ACTIONS:-}" == true ]]
[[ "${POSTGRES_CONTAINER:-}" =~ ^[a-f0-9]{12,64}$ ]]
db() { docker exec -i "$POSTGRES_CONTAINER" "$@"; }
db createdb -U orosi orosi_restore_test
db pg_dump -U orosi -Fc orosi | db pg_restore --exit-on-error -U orosi -d orosi_restore_test
snapshot() {
  db psql -AtX -v ON_ERROR_STOP=1 -U orosi -d "$1" <<'SQL'
SELECT count(*),sum("debitRial"),sum("creditRial") FROM "JournalLine";
SELECT count(*),sum("amountRial") FROM "Payment";
SELECT count(*),sum("amountRial") FROM "Statement";
SELECT count(*),sum("amount"),sum("reward") FROM "TrialOrder";
SELECT count(*) FROM "ServiceLead";
SELECT count(*) FROM "SupportLine";
SELECT count(*) FROM "Membership";
SQL
}
before=$(snapshot orosi)
after=$(snapshot orosi_restore_test)
[[ "$before" == "$after" && -n "$after" ]]
echo 'CI restore drill passed: journal, payments, statements, sandbox, leads, tickets and memberships'
