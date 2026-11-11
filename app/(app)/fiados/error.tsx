"use client";

// Si algo falla al cargar los fiados: mensaje claro y reintentar (sin jerga ni detalles técnicos).
export default function FiadosError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="px-5 pt-6">
      <div role="alert" className="rounded-3xl bg-white p-6 text-center shadow-sm ring-1 ring-stone-200">
        <p className="text-4xl">😕</p>
        <p className="mt-2 text-lg font-bold">No pudimos cargar tus fiados</p>
        <p className="mt-1 text-stone-500">Revisa tu conexión e intenta de nuevo.</p>
        <button type="button" onClick={reset} className="btn btn-primary mt-4">
          Intentar de nuevo
        </button>
      </div>
    </main>
  );
}
