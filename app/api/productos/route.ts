// GET  /api/productos — lista con stock; ?q= nombre; ?cursor=; ?archivados=1 (solo dueño); ?frecuentes=1 (los 8 más vendidos).
// POST /api/productos — crea un producto (idempotente por clientId). Solo dueño.
// El costo solo viaja con stats.profit.read; si no, la clave se omite.
import { NextResponse } from "next/server";
import { parseJson } from "@/lib/api-parse";
import { forbidden } from "@/lib/http";
import { can } from "@/lib/permissions";
import { createProduct, frequentProducts, listProducts } from "@/lib/productos";
import { route } from "@/lib/route";
import { productCreateSchema } from "@/lib/validators/product";

export const runtime = "nodejs";

export const GET = route({ action: "product.read" }, async ({ store, user }, req) => {
  const query = new URL(req.url).searchParams;
  const includeCost = can(user.role, "stats.profit.read");
  if (query.get("frecuentes") === "1") {
    return NextResponse.json({ products: await frequentProducts(store.id, includeCost), nextCursor: null });
  }
  const archived = query.get("archivados") === "1";
  if (archived && !can(user.role, "product.write")) throw forbidden();
  return NextResponse.json(
    await listProducts(store.id, { q: query.get("q") ?? "", cursor: query.get("cursor"), archived, includeCost })
  );
});

export const POST = route({ action: "product.write" }, async ({ user, store }, req) => {
  const input = await parseJson(req, productCreateSchema);
  // Crear con existencias es además mover inventario.
  if (input.initialStock != null && !can(user.role, "stock.write")) throw forbidden();
  const result = await createProduct(store.id, user.id, input);
  return NextResponse.json({ ok: true, ...result }, { status: result.created ? 201 : 200 });
});
