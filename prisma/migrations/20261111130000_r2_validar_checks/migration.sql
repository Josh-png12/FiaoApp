-- =====================================================================
-- R2: valida los CHECK que la migración r2_auth_schema_autoria dejó NOT VALID
-- (autoría obligatoria y pareja voidedAt/voidedByUserId).
--
-- Hoy no hay ventas ni abonos con autoría pendiente, así que se pueden validar. VALIDATE CONSTRAINT
-- revisa TODAS las filas, incluido el histórico: si hubiera una sola que no cumple, falla. Antes se
-- comprueba a mano para dar un mensaje claro y no tocar nada.
-- Reversible con down.sql (misma carpeta; no se ejecuta solo).
-- =====================================================================

DO $$
DECLARE
  n INT;
BEGIN
  SELECT count(*) INTO n FROM "Sale" WHERE "createdByUserId" IS NULL;
  IF n > 0 THEN RAISE EXCEPTION 'R2 validar: % ventas sin autor (createdByUserId). Resolverlas antes de validar.', n; END IF;

  SELECT count(*) INTO n FROM "Payment" WHERE "createdByUserId" IS NULL;
  IF n > 0 THEN RAISE EXCEPTION 'R2 validar: % abonos sin autor (createdByUserId). Resolverlos antes de validar.', n; END IF;

  SELECT count(*) INTO n FROM "Sale" WHERE ("voidedAt" IS NULL) <> ("voidedByUserId" IS NULL);
  IF n > 0 THEN RAISE EXCEPTION 'R2 validar: % ventas con anulación incompleta (voidedAt/voidedByUserId).', n; END IF;

  SELECT count(*) INTO n FROM "Payment" WHERE ("voidedAt" IS NULL) <> ("voidedByUserId" IS NULL);
  IF n > 0 THEN RAISE EXCEPTION 'R2 validar: % abonos con anulación incompleta (voidedAt/voidedByUserId).', n; END IF;

  SELECT count(*) INTO n FROM "StockEntry" WHERE ("voidedAt" IS NULL) <> ("voidedByUserId" IS NULL);
  IF n > 0 THEN RAISE EXCEPTION 'R2 validar: % entradas de inventario con anulación incompleta.', n; END IF;
END $$;

ALTER TABLE "Sale"       VALIDATE CONSTRAINT "Sale_created_by_required_chk";
ALTER TABLE "Payment"    VALIDATE CONSTRAINT "Payment_created_by_required_chk";
ALTER TABLE "Sale"       VALIDATE CONSTRAINT "Sale_void_pair_chk";
ALTER TABLE "Payment"    VALIDATE CONSTRAINT "Payment_void_pair_chk";
ALTER TABLE "StockEntry" VALIDATE CONSTRAINT "StockEntry_void_pair_chk";
