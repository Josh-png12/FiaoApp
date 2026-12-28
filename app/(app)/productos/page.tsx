// Solo el dueño: se bloquea aquí, en el servidor, además de en la API.
import { redirect } from "next/navigation";
import MisProductos from "@/components/productos/MisProductos";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";

export const metadata = { title: "Mis productos — FiaoApp" };

export default async function ProductosPage() {
  const { store, user } = (await getSession())!; // el layout ya validó
  if (!can(user.role, "product.write")) redirect("/ventas/nueva");
  return <MisProductos storeId={store.id} userId={user.id} />;
}
