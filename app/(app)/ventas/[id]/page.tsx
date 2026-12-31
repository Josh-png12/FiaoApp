// El EMPLOYEE solo abre las suyas y sin costo: lo decide getSale, igual que en la API.
import Link from "next/link";
import AnularVenta from "@/components/historial/AnularVenta";
import DetalleVenta from "@/components/historial/DetalleVenta";
import { getSession } from "@/lib/auth";
import { HttpError } from "@/lib/http";
import { can } from "@/lib/permissions";
import { getSale, type SaleDTO } from "@/lib/ventas";

export const dynamic = "force-dynamic";
export const metadata = { title: "Venta — FiaoApp" };

export default async function VentaPage({ params }: { params: Promise<{ id: string }> }) {
  const { store, user } = (await getSession())!; // el layout ya validó
  const { id } = await params;

  let venta: SaleDTO | null = null;
  try {
    venta = await getSale({ storeId: store.id, userId: user.id, userName: user.name, role: user.role }, id);
  } catch (e) {
    if (!(e instanceof HttpError && e.status === 404)) throw e;
  }

  return (
    <main className="mx-auto max-w-md px-4 pt-4 pb-6">
      <Link href="/ventas?ver=historial" className="mb-2 inline-flex min-h-12 items-center font-tienda text-lg font-bold underline underline-offset-4">
        ← Ventas
      </Link>
      {venta ? (
        <DetalleVenta venta={venta}>{can(user.role, "sale.void") && <AnularVenta venta={venta} />}</DetalleVenta>
      ) : (
        <p role="status" className="py-8 text-center font-tienda text-xl font-bold">
          No encontramos esa venta
        </p>
      )}
    </main>
  );
}
