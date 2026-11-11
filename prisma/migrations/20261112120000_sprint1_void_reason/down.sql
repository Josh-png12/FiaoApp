-- =====================================================================
-- down.sql de 20261112120000_sprint1_void_reason
-- Quita los CHECK y las columnas "voidReason". DESTRUCTIVO solo para los motivos ya escritos (se pierden); no toca
-- montos ni el resto de los datos. NO lo ejecuta Prisma: se corre a mano y con aprobación.
-- Termina quitando el registro de la migración de _prisma_migrations para que Prisma la vea pendiente.
-- =====================================================================

ALTER TABLE "Sale"    DROP CONSTRAINT "Sale_void_reason_chk";
ALTER TABLE "Payment" DROP CONSTRAINT "Payment_void_reason_chk";
ALTER TABLE "Sale"    DROP COLUMN "voidReason";
ALTER TABLE "Payment" DROP COLUMN "voidReason";

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261112120000_sprint1_void_reason';
