"use client";

import Link from "next/link";

export default function ErrorAlVender({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="flex h-pantalla flex-col items-center justify-center gap-4 bg-pared px-6 text-center text-texto">
      <p role="alert" className="text-xl font-bold">
        No pudimos abrir la venta
      </p>
      <button type="button" onClick={reset} className="min-h-14 w-full rounded-xl border-2 border-texto bg-accion text-lg font-bold">
        Reintentar
      </button>
      <Link href="/hoy" className="flex min-h-12 items-center font-bold underline">
        Volver a Hoy
      </Link>
    </main>
  );
}
