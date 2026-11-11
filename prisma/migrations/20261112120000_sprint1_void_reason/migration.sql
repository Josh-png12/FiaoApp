-- =====================================================================
-- Sprint 1 (fiados): motivo de anulación.
-- Sale y Payment ganan "voidReason" (texto, 3–200 caracteres). Se exige JUNTO con voidedAt y voidedByUserId:
-- una anulación sin motivo (o un motivo sin anulación) no puede existir en filas nuevas.
-- Aditiva: no toca datos. Los CHECK se crean NOT VALID (no escanean ni rompen filas anteriores) y se validan en
-- la misma migración SOLO si no hay anulaciones previas (que, por definición, no tienen motivo).
-- =====================================================================

ALTER TABLE "Sale"    ADD COLUMN "voidReason" TEXT;
ALTER TABLE "Payment" ADD COLUMN "voidReason" TEXT;

ALTER TABLE "Sale" ADD CONSTRAINT "Sale_void_reason_chk" CHECK (
  ("voidedAt" IS NULL AND "voidReason" IS NULL)
  OR ("voidedAt" IS NOT NULL AND "voidReason" IS NOT NULL AND char_length("voidReason") BETWEEN 3 AND 200)
) NOT VALID;

ALTER TABLE "Payment" ADD CONSTRAINT "Payment_void_reason_chk" CHECK (
  ("voidedAt" IS NULL AND "voidReason" IS NULL)
  OR ("voidedAt" IS NOT NULL AND "voidReason" IS NOT NULL AND char_length("voidReason") BETWEEN 3 AND 200)
) NOT VALID;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "Sale" WHERE "voidedAt" IS NOT NULL) THEN
    ALTER TABLE "Sale" VALIDATE CONSTRAINT "Sale_void_reason_chk";
  END IF;
  IF NOT EXISTS (SELECT 1 FROM "Payment" WHERE "voidedAt" IS NOT NULL) THEN
    ALTER TABLE "Payment" VALIDATE CONSTRAINT "Payment_void_reason_chk";
  END IF;
END $$;
