-- Sprint 2 (2/2): venta mixta, catálogo e inventario. No borra ni reescribe datos existentes: solo agrega columnas
-- y las rellena a partir de lo que ya había.

-- ---------- Sale ----------
ALTER TABLE "Sale"
  ADD COLUMN "cashAmount"       DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "transferAmount"   DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "creditAmount"     DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "transferMethod"   "PayMethod",
  ADD COLUMN "discountAmount"   DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "roundingAmount"   DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "occurredAtDevice" TIMESTAMP(3),
  ADD COLUMN "dateNeedsReview"  BOOLEAN NOT NULL DEFAULT false;

-- El relleno actualiza ventas viejas y un CHECK NOT VALID también se aplica al actualizar: una venta anulada antes de
-- que existiera el motivo lo haría fallar. Se quita mientras tanto y se repone igual.
ALTER TABLE "Sale" DROP CONSTRAINT "Sale_void_reason_chk";

UPDATE "Sale" SET
  "cashAmount"     = CASE WHEN "paymentType" = 'CASH'   THEN "total" ELSE 0 END,
  "creditAmount"   = CASE WHEN "paymentType" = 'CREDIT' THEN "total" ELSE 0 END,
  "transferAmount" = CASE WHEN "paymentType" IN ('NEQUI', 'DAVIPLATA') THEN "total" ELSE 0 END,
  "transferMethod" = CASE "paymentType"
                       WHEN 'NEQUI' THEN 'NEQUI'::"PayMethod"
                       WHEN 'DAVIPLATA' THEN 'DAVIPLATA'::"PayMethod"
                     END;

ALTER TABLE "Sale" ADD CONSTRAINT "Sale_void_reason_chk" CHECK (
  ("voidedAt" IS NULL AND "voidReason" IS NULL)
  OR ("voidedAt" IS NOT NULL AND "voidReason" IS NOT NULL AND char_length("voidReason") BETWEEN 3 AND 200)
) NOT VALID;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "Sale" WHERE "voidedAt" IS NOT NULL AND "voidReason" IS NULL) THEN
    ALTER TABLE "Sale" VALIDATE CONSTRAINT "Sale_void_reason_chk";
  END IF;
END
$$;

ALTER TABLE "Sale" ADD CONSTRAINT "Sale_amounts_nonneg_chk" CHECK ("cashAmount" >= 0 AND "transferAmount" >= 0 AND "creditAmount" >= 0);
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_amounts_sum_chk" CHECK ("cashAmount" + "transferAmount" + "creditAmount" = "total");
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_credit_amount_customer_chk" CHECK ("creditAmount" = 0 OR "customerId" IS NOT NULL);
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_transfer_method_chk" CHECK (
  ("transferAmount" > 0) = ("transferMethod" IS NOT NULL)
  AND ("transferMethod" IS NULL OR "transferMethod" IN ('NEQUI', 'DAVIPLATA', 'TRANSFER'))
);
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_payment_type_amounts_chk" CHECK (
  CASE "paymentType"
    WHEN 'CASH'      THEN "cashAmount" = "total"
    WHEN 'CREDIT'    THEN "creditAmount" = "total"
    WHEN 'NEQUI'     THEN "transferAmount" = "total" AND "transferMethod" = 'NEQUI'
    WHEN 'DAVIPLATA' THEN "transferAmount" = "total" AND "transferMethod" = 'DAVIPLATA'
    WHEN 'TRANSFER'  THEN "transferAmount" = "total" AND "transferMethod" = 'TRANSFER'
    WHEN 'MIXED'     THEN ("cashAmount" > 0)::int + ("transferAmount" > 0)::int + ("creditAmount" > 0)::int >= 2
  END
);
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_discount_nonneg_chk" CHECK ("discountAmount" >= 0);
-- Lo descontado al cobrar en efectivo (siempre hacia abajo, al múltiplo de $50): entero de 0 a 49, y solo en ventas
-- 100 % en efectivo. Las ventas existentes quedan en 0.
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_rounding_chk" CHECK (
  "roundingAmount" >= 0 AND "roundingAmount" <= 49 AND "roundingAmount" = trunc("roundingAmount")
  AND ("roundingAmount" = 0 OR (
    "cashAmount" = "total" AND "transferAmount" = 0 AND "creditAmount" = 0 AND mod("total", 50) = 0
  ))
);

-- ---------- Product ----------
ALTER TABLE "Product"
  ADD COLUMN "iconKey"         TEXT,
  ADD COLUMN "unit"            "ProductUnit" NOT NULL DEFAULT 'UNIDAD',
  ADD COLUMN "trackStock"      BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "trackStockSince" TIMESTAMP(3);

-- Productos que ya tuvieran entradas vigentes empiezan a llevar inventario desde la primera.
UPDATE "Product" p SET "trackStock" = true, "trackStockSince" = e.since
  FROM (SELECT "productId", MIN("enteredAt") AS since FROM "StockEntry" WHERE "voidedAt" IS NULL GROUP BY "productId") e
 WHERE e."productId" = p.id;

ALTER TABLE "Product" ADD CONSTRAINT "Product_sale_price_positive_chk" CHECK ("salePrice" > 0);
ALTER TABLE "Product" ADD CONSTRAINT "Product_unit_cost_nonneg_chk" CHECK ("unitCost" IS NULL OR "unitCost" >= 0);
ALTER TABLE "Product" ADD CONSTRAINT "Product_track_stock_since_chk" CHECK ("trackStock" = ("trackStockSince" IS NOT NULL));

-- ---------- SaleItem ----------
ALTER TABLE "SaleItem"
  ADD COLUMN "productName" TEXT,
  ADD COLUMN "unit"        "ProductUnit",
  ADD COLUMN "listPrice"   DECIMAL(12,2),
  ADD COLUMN "subtotal"    DECIMAL(12,2);

UPDATE "SaleItem" i SET
  "productName" = p.name,
  "unit"        = p."unit",
  "listPrice"   = i."unitPrice",
  "subtotal"    = round(i."quantity" * i."unitPrice", 0)
  FROM "Product" p WHERE p.id = i."productId";

ALTER TABLE "SaleItem"
  ALTER COLUMN "productName" SET NOT NULL,
  ALTER COLUMN "unit"        SET NOT NULL,
  ALTER COLUMN "listPrice"   SET NOT NULL,
  ALTER COLUMN "subtotal"    SET NOT NULL;

ALTER TABLE "SaleItem" ADD CONSTRAINT "SaleItem_prices_positive_chk" CHECK ("listPrice" > 0 AND "unitPrice" > 0);
ALTER TABLE "SaleItem" ADD CONSTRAINT "SaleItem_subtotal_chk" CHECK ("subtotal" > 0 AND "subtotal" = round("quantity" * "unitPrice", 0));

-- ---------- StockEntry ----------
ALTER TABLE "StockEntry"
  ALTER COLUMN "totalCost" DROP NOT NULL,
  ALTER COLUMN "unitCost"  DROP NOT NULL,
  ADD COLUMN "createdByUserId" TEXT,
  ADD COLUMN "voidReason"      TEXT;

ALTER TABLE "StockEntry" ADD CONSTRAINT "StockEntry_createdByUserId_storeId_fkey"
  FOREIGN KEY ("createdByUserId", "storeId") REFERENCES "User"("id", "storeId") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "StockEntry" ADD CONSTRAINT "StockEntry_quantity_positive_chk" CHECK ("quantity" > 0);
ALTER TABLE "StockEntry" ADD CONSTRAINT "StockEntry_cost_pair_chk" CHECK (("totalCost" IS NULL) = ("unitCost" IS NULL));
ALTER TABLE "StockEntry" ADD CONSTRAINT "StockEntry_void_reason_chk" CHECK (
  ("voidedAt" IS NULL AND "voidReason" IS NULL)
  OR ("voidedAt" IS NOT NULL AND "voidReason" IS NOT NULL AND char_length("voidReason") BETWEEN 3 AND 200)
) NOT VALID;
ALTER TABLE "StockEntry" ADD CONSTRAINT "StockEntry_created_by_required_chk" CHECK ("createdByUserId" IS NOT NULL) NOT VALID;

-- Se validan solo si no hay filas anteriores que, por definición, no tienen autor o motivo.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "StockEntry" WHERE "voidedAt" IS NOT NULL) THEN
    ALTER TABLE "StockEntry" VALIDATE CONSTRAINT "StockEntry_void_reason_chk";
  END IF;
  IF NOT EXISTS (SELECT 1 FROM "StockEntry" WHERE "createdByUserId" IS NULL) THEN
    ALTER TABLE "StockEntry" VALIDATE CONSTRAINT "StockEntry_created_by_required_chk";
  END IF;
END
$$;
