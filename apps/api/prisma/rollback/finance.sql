-- After disabling FINANCE_V1, export both tables and verify restore before retiring.
BEGIN;
ALTER TABLE "BankConfirmation" RENAME TO "ArchivedBankConfirmation";
ALTER TABLE "BankImportRow" RENAME TO "ArchivedBankImportRow";
COMMIT;
