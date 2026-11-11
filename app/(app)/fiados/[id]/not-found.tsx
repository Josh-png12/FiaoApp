import Link from "next/link";

export default function ClienteNoEncontrado() {
  return (
    <main className="px-5 pt-6">
      <div className="rounded-3xl bg-white p-6 text-center shadow-sm ring-1 ring-stone-200">
        <p className="text-4xl">🔎</p>
        <p className="mt-2 text-lg font-bold">No encontramos a ese cliente</p>
        <Link href="/fiados" className="btn btn-primary mt-4">
          Ver mis clientes
        </Link>
      </div>
    </main>
  );
}
