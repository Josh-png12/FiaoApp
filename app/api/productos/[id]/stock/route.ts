// GET  /api/productos/[id]/stock — entradas del producto (anuladas marcadas), 30 por página (?cursor=). Solo dueño.
// POST /api/productos/[id]/stock — "Agregar stock" (idempotente por clientId). Solo dueño.
import { NextResponse } from "next/server";
import { parseJson } from "@/lib/api-parse";
import { route } from "@/lib/route";
import { addStockEntry, listStockEntries } from "@/lib/stock";
import { stockEntrySchema } from "@/lib/validators/product";

export const runtime = "nodejs";

const idOf = async (params: Promise<Record<string, string | string[]>>) => String((await params).id ?? "");

export const GET = route({ action: "stock.write" }, async ({ store, params }, req) => {
  const cursor = new URL(req.url).searchParams.get("cursor");
  return NextResponse.json(await listStockEntries(store.id, await idOf(params), cursor));
});

export const POST = route({ action: "stock.write" }, async ({ user, store, params }, req) => {
  const input = await parseJson(req, stockEntrySchema);
  const result = await addStockEntry(store.id, user.id, await idOf(params), input);
  return NextResponse.json({ ok: true, ...result }, { status: result.created ? 201 : 200 });
});
