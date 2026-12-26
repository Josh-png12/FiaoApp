-- down.sql de 20261226120100_sprint2_ventas. A mano y con aprobación. NO lo ejecuta Prisma.
-- ABORTA (sin cambiar nada) si hay datos que no caben en el esquema anterior.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Sale" WHERE "paymentType"::text IN ('TRANSFER', 'MIXED')) THEN
    RAISE EXCEPTION 'down abortado: hay ventas TRANSFER o MIXED';
  END IF;
  IF EXISTS (SELECT 1 FROM "Sale" WHERE "discountAmount" <> 0 OR "roundingAmount" <> 0) THEN
    RAISE EXCEPTION 'down abortado: hay ventas con descuento o redondeo';
  END IF;
  IF EXISTS (SELECT 1 FROM "Sale" WHERE "occurredAtDevice" IS NOT NULL OR "dateNeedsReview") THEN
    RAISE EXCEPTION 'down abortado: hay ventas con hora del dispositivo o fecha por revisar';
  END IF;
  IF EXISTS (SELECT 1 FROM "SaleItem") THEN
    RAISE EXCEPTION 'down abortado: hay líneas de venta';
  END IF;
  IF EXISTS (SELECT 1 FROM "Product" WHERE "unit" <> 'UNIDAD' OR "iconKey" IS NOT NULL OR "trackStock") THEN
    RAISE EXCEPTION 'down abortado: hay productos con unidad, dibujo o inventario';
  END IF;
  IF EXISTS (SELECT 1 FROM "StockEntry" WHERE "totalCost" IS NULL OR "createdByUserId" IS NOT NULL OR "voidReason" IS NOT NULL) THEN
    RAISE EXCEPTION 'down abortado: hay entradas sin costo, con autor o con motivo (nunca se rellena con 0)';
  END IF;
END
$$;

ALTER TABLE "Sale" DROP CONSTRAINT "Sale_amounts_nonneg_chk";
ALTER TABLE "Sale" DROP CONSTRAINT "Sale_amounts_sum_chk";
ALTER TABLE "Sale" DROP CONSTRAINT "Sale_credit_amount_customer_chk";
ALTER TABLE "Sale" DROP CONSTRAINT "Sale_transfer_method_chk";
ALTER TABLE "Sale" DROP CONSTRAINT "Sale_payment_type_amounts_chk";
ALTER TABLE "Sale" DROP CONSTRAINT "Sale_discount_nonneg_chk";
ALTER TABLE "Sale" DROP CONSTRAINT "Sale_rounding_chk";
ALTER TABLE "Sale"
  DROP COLUMN "cashAmount", DROP COLUMN "transferAmount", DROP COLUMN "creditAmount", DROP COLUMN "transferMethod",
  DROP COLUMN "discountAmount", DROP COLUMN "roundingAmount", DROP COLUMN "occurredAtDevice", DROP COLUMN "dateNeedsReview";

ALTER TABLE "Product" DROP CONSTRAINT "Product_sale_price_positive_chk";
ALTER TABLE "Product" DROP CONSTRAINT "Product_unit_cost_nonneg_chk";
ALTER TABLE "Product" DROP CONSTRAINT "Product_track_stock_since_chk";
ALTER TABLE "Product" DROP COLUMN "iconKey", DROP COLUMN "unit", DROP COLUMN "trackStock", DROP COLUMN "trackStockSince";

ALTER TABLE "SaleItem" DROP CONSTRAINT "SaleItem_prices_positive_chk";
ALTER TABLE "SaleItem" DROP CONSTRAINT "SaleItem_subtotal_chk";
ALTER TABLE "SaleItem" DROP COLUMN "productName", DROP COLUMN "unit", DROP COLUMN "listPrice", DROP COLUMN "subtotal";

ALTER TABLE "StockEntry" DROP CONSTRAINT "StockEntry_createdByUserId_storeId_fkey";
ALTER TABLE "StockEntry" DROP CONSTRAINT "StockEntry_quantity_positive_chk";
ALTER TABLE "StockEntry" DROP CONSTRAINT "StockEntry_cost_pair_chk";
ALTER TABLE "StockEntry" DROP CONSTRAINT "StockEntry_void_reason_chk";
ALTER TABLE "StockEntry" DROP CONSTRAINT "StockEntry_created_by_required_chk";
ALTER TABLE "StockEntry"
  ALTER COLUMN "totalCost" SET NOT NULL, ALTER COLUMN "unitCost" SET NOT NULL,
  DROP COLUMN "createdByUserId", DROP COLUMN "voidReason";

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261226120100_sprint2_ventas';
