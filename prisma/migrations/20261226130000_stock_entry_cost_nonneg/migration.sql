-- El costo de una entrada de inventario nunca es negativo. NULL = sin costo (StockEntry_cost_pair_chk).
-- No cambia datos.
ALTER TABLE "StockEntry" ADD CONSTRAINT "StockEntry_cost_nonneg_chk" CHECK (
  ("totalCost" IS NULL OR "totalCost" >= 0) AND ("unitCost" IS NULL OR "unitCost" >= 0)
);
