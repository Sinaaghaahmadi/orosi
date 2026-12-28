CREATE TABLE "BankImportRow" (
 "buildingId" text NOT NULL REFERENCES "Building"(id),
 "externalId" text NOT NULL,
 "reference" text NOT NULL,
 "amount" numeric(24,0) NOT NULL CHECK ("amount" <> 0),
 "actorId" text NOT NULL REFERENCES "User"(id),
 "createdAt" timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY ("buildingId","externalId")
);
CREATE TABLE "BankConfirmation" (
 "buildingId" text NOT NULL,
 "externalId" text NOT NULL,
 "paymentId" text UNIQUE NOT NULL REFERENCES "Payment"(id),
 "actorId" text NOT NULL REFERENCES "User"(id),
 "createdAt" timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY ("buildingId","externalId"),
 FOREIGN KEY ("buildingId","externalId") REFERENCES "BankImportRow" ("buildingId","externalId")
);
CREATE TRIGGER bank_import_final BEFORE UPDATE OR DELETE ON "BankImportRow" FOR EACH ROW EXECUTE FUNCTION orosi_forbid_change();
CREATE TRIGGER bank_confirm_final BEFORE UPDATE OR DELETE ON "BankConfirmation" FOR EACH ROW EXECUTE FUNCTION orosi_forbid_change();
