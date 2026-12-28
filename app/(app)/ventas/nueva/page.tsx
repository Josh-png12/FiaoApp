// Vender. Los datos iniciales NO llevan costos, sea quien sea: esta pantalla no los necesita.
import PantallaVender from "@/components/venta/PantallaVender";
import { getSession } from "@/lib/auth";
import type { ProductoVenta } from "@/lib/carrito";
import { can } from "@/lib/permissions";
import { shelfProducts } from "@/lib/productos";

export const dynamic = "force-dynamic";
export const metadata = { title: "Vender — FiaoApp" };

export default async function VenderPage() {
  const { store, user } = (await getSession())!; // el layout ya validó

  let productos: ProductoVenta[] = [];
  let fallo = false;
  try {
    productos = (await shelfProducts(store.id)).map(({ id, name, salePrice, unit, iconKey, stock }) => ({ id, name, salePrice, unit, iconKey, stock }));
  } catch (e) {
    console.error("No se pudo cargar el estante", e instanceof Error ? e.name : "error");
    fallo = true; // la venta por valor sigue disponible
  }

  return (
    <PantallaVender
      tienda={store.name}
      storeId={store.id}
      userId={user.id}
      productos={productos}
      falloAlCargar={fallo}
      puedeCrear={can(user.role, "product.write") && can(user.role, "stock.write")}
      puedeCambiarPrecio={can(user.role, "sale.price.override")}
      puedeDescontar={can(user.role, "sale.discount")}
      puedeAnular={can(user.role, "sale.void")}
    />
  );
}
