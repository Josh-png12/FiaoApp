import Link from "next/link";
import NuevoClienteForm from "@/components/NuevoClienteForm";
import { getSession } from "@/lib/auth";

export default async function NuevoClientePage() {
  const { store, user } = (await getSession())!; // el layout ya validó

  return (
    <main className="px-5 pt-6">
      <Link href="/fiados" className="mb-3 inline-flex min-h-12 items-center font-bold text-brand underline">
        ← Volver a fiados
      </Link>
      <h1 className="mb-1 text-3xl font-black">Nuevo cliente</h1>
      <p className="mb-6 text-stone-500">Solo el nombre es obligatorio.</p>
      <NuevoClienteForm storeId={store.id} userId={user.id} />
    </main>
  );
}
