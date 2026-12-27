// GET  /api/ventas — historial; ?cursor=&desde=&hasta=&medio=efectivo|transferencia|fiado&cliente=. El empleado ve las suyas.
// POST /api/ventas — registra una venta (idempotente por clientId). Tienda, autor y rol salen de la sesión.
import { NextResponse } from "next/server";
import { parseJson } from "@/lib/api-parse";
import { route } from "@/lib/route";
import { saleSchema } from "@/lib/validators/venta";
import { createSale, listSales, type Actor } from "@/lib/ventas";

export const runtime = "nodejs";

export const GET = route({ action: "sale.read" }, async ({ user, store }, req) => {
  const query = new URL(req.url).searchParams;
  const actor: Actor = { storeId: store.id, userId: user.id, userName: user.name, role: user.role };
  return NextResponse.json(
    await listSales(actor, {
      cursor: query.get("cursor"),
      desde: query.get("desde"),
      hasta: query.get("hasta"),
      medio: query.get("medio"),
      cliente: query.get("cliente"),
    })
  );
});

export const POST = route({ action: "sale.create" }, async ({ user, store }, req) => {
  const input = await parseJson(req, saleSchema);
  const actor: Actor = { storeId: store.id, userId: user.id, userName: user.name, role: user.role };
  const result = await createSale(actor, input);
  return NextResponse.json({ ok: true, ...result }, { status: result.created ? 201 : 200 });
});
