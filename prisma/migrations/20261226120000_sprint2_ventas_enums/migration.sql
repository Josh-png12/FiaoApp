-- Sprint 2 (1/2): valores de enum nuevos. Va aparte porque un valor añadido no puede usarse hasta que su
-- transacción se confirme, y la migración siguiente los usa en un CHECK.
ALTER TYPE "PaymentType" ADD VALUE 'TRANSFER';
ALTER TYPE "PaymentType" ADD VALUE 'MIXED';
CREATE TYPE "ProductUnit" AS ENUM ('UNIDAD', 'LIBRA', 'KILO');
