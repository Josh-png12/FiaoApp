-- =====================================================================
-- down.sql de 20261111130000_r2_validar_checks
-- Deja los 5 CHECK otra vez NOT VALID. Postgres no permite "des-validar" una restricción: hay que
-- borrarla y volver a crearla con la MISMA definición y NOT VALID (el resultado es idéntico al estado
-- anterior a la migración). No toca ningún dato. NO lo ejecuta Prisma: se corre a mano y con aprobación.
-- Termina quitando el registro de la migración de _prisma_migrations para que Prisma la vea pendiente.
-- =====================================================================

ALTER TABLE "Sale"       DROP CONSTRAINT "Sale_created_by_required_chk";
ALTER TABLE "Payment"    DROP CONSTRAINT "Payment_created_by_required_chk";
ALTER TABLE "Sale"       DROP CONSTRAINT "Sale_void_pair_chk";
ALTER TABLE "Payment"    DROP CONSTRAINT "Payment_void_pair_chk";
ALTER TABLE "StockEntry" DROP CONSTRAINT "StockEntry_void_pair_chk";

ALTER TABLE "Sale"    ADD CONSTRAINT "Sale_created_by_required_chk"    CHECK ("createdByUserId" IS NOT NULL) NOT VALID;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_created_by_required_chk" CHECK ("createdByUserId" IS NOT NULL) NOT VALID;

ALTER TABLE "Sale"       ADD CONSTRAINT "Sale_void_pair_chk"       CHECK (("voidedAt" IS NULL) = ("voidedByUserId" IS NULL)) NOT VALID;
ALTER TABLE "Payment"    ADD CONSTRAINT "Payment_void_pair_chk"    CHECK (("voidedAt" IS NULL) = ("voidedByUserId" IS NULL)) NOT VALID;
ALTER TABLE "StockEntry" ADD CONSTRAINT "StockEntry_void_pair_chk" CHECK (("voidedAt" IS NULL) = ("voidedByUserId" IS NULL)) NOT VALID;

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261111130000_r2_validar_checks';
