-- down.sql de 20261226120000_sprint2_ventas_enums. Se corre DESPUÉS del down de sprint2_ventas, a mano y con aprobación.
-- Postgres no permite quitar un valor de un enum: hay que recrear "PaymentType". ABORTA si alguna venta usa los nuevos.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Sale" WHERE "paymentType"::text IN ('TRANSFER', 'MIXED')) THEN
    RAISE EXCEPTION 'down abortado: hay ventas TRANSFER o MIXED';
  END IF;
END
$$;

ALTER TABLE "Sale" DROP CONSTRAINT "Sale_credit_requires_customer_chk";
ALTER TYPE "PaymentType" RENAME TO "PaymentType_sprint2";
CREATE TYPE "PaymentType" AS ENUM ('CASH', 'CREDIT', 'NEQUI', 'DAVIPLATA');
ALTER TABLE "Sale" ALTER COLUMN "paymentType" TYPE "PaymentType" USING "paymentType"::text::"PaymentType";
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_credit_requires_customer_chk" CHECK ("paymentType" <> 'CREDIT' OR "customerId" IS NOT NULL);
DROP TYPE "PaymentType_sprint2";
DROP TYPE "ProductUnit";

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261226120000_sprint2_ventas_enums';
