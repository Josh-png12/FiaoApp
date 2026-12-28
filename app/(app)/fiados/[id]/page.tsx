// Ficha del cliente: saldo grande, "Le fío" / "Abonó", historial y recordatorio por WhatsApp.
// El rol sale de la sesión del SERVIDOR: solo esconde botones; la API es la que manda (403).
import Link from "next/link";
import { notFound } from "next/navigation";
import FichaClient from "@/components/FichaClient";
import { getSession } from "@/lib/auth";
import { listMovements } from "@/lib/fiados";
import { whatsappReminderUrl } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

export default async function FichaPage({ params }: { params: Promise<{ id: string }> }) {
  const session = (await getSession())!; // el layout ya validó la sesión
  const { id } = await params;
  const page = await listMovements(session.store.id, id); // null si no existe EN ESTA tienda
  if (!page) notFound();
  const { customer } = page;

  return (
    <main className="px-5 pt-6">
      <Link href="/fiados" className="mb-3 inline-flex min-h-12 items-center font-bold text-brand underline">
        ← Fiados
      </Link>
      <h1 className="mb-4 text-3xl font-black">{customer.name}</h1>
      <FichaClient
        customer={customer}
        storeId={session.store.id}
        userId={session.user.id}
        initialItems={page.items}
        initialCursor={page.nextCursor}
        isOwner={session.user.role === "OWNER"}
        whatsappUrl={whatsappReminderUrl({
          phone: customer.phone,
          name: customer.name,
          store: session.store.name,
          balance: customer.balance,
        })}
      />
    </main>
  );
}
