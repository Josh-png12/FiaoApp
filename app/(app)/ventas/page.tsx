import Link from "next/link";

export default function VentasPage() {
  return (
    <main className="px-5 pt-6">
      <h1 className="mb-4 text-2xl font-black">Ventas</h1>
      <div className="rounded-3xl bg-white p-6 text-center shadow-sm ring-1 ring-stone-200">
        <p className="mb-4 text-lg font-bold">Anota lo que vendes y cobra en efectivo</p>
        <Link href="/ventas/nueva" className="btn btn-primary">
          Vender
        </Link>
      </div>
    </main>
  );
}
