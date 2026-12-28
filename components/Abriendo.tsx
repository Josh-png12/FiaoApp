"use client";

// Algo falló al cargar (casi siempre la base de datos despertando). Sin detalles técnicos. No borra nada: la venta a
// medias y lo que falta por confirmar siguen guardados en el celular.
import { useRouter } from "next/navigation";
import { startTransition } from "react";
import BotonCartulina from "@/components/tienda/BotonCartulina";

export default function Abriendo({ reset }: { reset: () => void }) {
  const router = useRouter();
  return (
    <main className="flex min-h-[70dvh] flex-col items-center justify-center px-6 text-center font-tienda text-texto [word-spacing:.12em]">
      <div role="alert">
        <p className="font-letrero text-[clamp(34px,11vw,48px)] leading-tight font-normal">Estamos abriendo la tienda</p>
        <p className="mt-2 text-xl font-bold">Espera un momento</p>
      </div>
      <BotonCartulina
        contorno
        // Vuelve a pedir la pantalla al servidor y quita el error.
        onClick={() =>
          startTransition(() => {
            router.refresh();
            reset();
          })
        }
        className="mt-6 min-h-16 w-full max-w-xs font-letrero text-2xl font-normal"
      >
        Reintentar
      </BotonCartulina>
    </main>
  );
}
