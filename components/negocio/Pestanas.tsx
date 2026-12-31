// Las dos vistas de Ventas (solo el dueño tiene las dos).
import Link from "next/link";

export default function Pestanas({ activa }: { activa: "resumen" | "historial" }) {
  const vista = (id: typeof activa, nombre: string, href: string) => (
    <Link
      href={href}
      aria-current={activa === id ? "page" : undefined}
      className={`flex min-h-12 flex-1 items-center justify-center border-b-4 font-letrero text-2xl font-normal ${activa === id ? "border-zocalo" : "border-stone-300 text-stone-600"}`}
    >
      {nombre}
    </Link>
  );
  return (
    <nav aria-label="Qué ver de tus ventas" className="mb-3 flex">
      {vista("resumen", "Resumen", "/ventas")}
      {vista("historial", "Historial", "/ventas?ver=historial")}
    </nav>
  );
}
