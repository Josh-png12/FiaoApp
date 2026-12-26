-- down.sql de 20261226130000_stock_entry_cost_nonneg. A mano y con aprobación. NO lo ejecuta Prisma.
ALTER TABLE "StockEntry" DROP CONSTRAINT "StockEntry_cost_nonneg_chk";

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261226130000_stock_entry_cost_nonneg';
