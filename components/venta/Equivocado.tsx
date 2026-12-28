// Atajo del dueño para corregir la venta que acaba de anotar.
import Link from "next/link";

export default function Equivocado({ id, desde }: { id: string; desde: React.RefObject<number> }) {
  return (
    <Link
      href={`/ventas/${id}`}
      // Un doble toque en "Cobrar" no debe caer aquí.
      onClick={(e) => Date.now() - desde.current <= 500 && e.preventDefault()}
      className={`flex min-h-12 items-center justify-center self-center px-4 underline underline-offset-4 text-white`}
    >
      ¿Te equivocaste?
    </Link>
  );
}
