// PATCH /api/productos/[id] — editar, archivar o restaurar (solo dueño). No hay DELETE: un producto nunca se borra.
// Un producto de OTRA tienda responde 404 igual que uno inexistente.
import { NextResponse } from "next/server";
import { parseJson } from "@/lib/api-parse";
import { updateProduct } from "@/lib/productos";
import { route } from "@/lib/route";
import { productPatchSchema } from "@/lib/validators/product";

export const runtime = "nodejs";

export const PATCH = route({ action: "product.write" }, async ({ store, params }, req) => {
  const patch = await parseJson(req, productPatchSchema);
  const result = await updateProduct(store.id, String((await params).id ?? ""), patch);
  return NextResponse.json({ ok: true, ...result });
});
