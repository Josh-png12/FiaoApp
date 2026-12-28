import type { ProductUnitName } from "@/lib/validators/product";

const UNIDADES: { id: ProductUnitName; nombre: string }[] = [
  { id: "UNIDAD", nombre: "por unidad" },
  { id: "LIBRA", nombre: "por libra" },
  { id: "KILO", nombre: "por kilo" },
];

export default function ElegirUnidad({ unidad, onUnidad }: { unidad: ProductUnitName; onUnidad: (u: ProductUnitName) => void }) {
  return (
    <div role="group" aria-label="Cómo lo vendes" className="mt-2 grid grid-cols-3 gap-2">
      {UNIDADES.map((u) => (
        <button
          key={u.id}
          type="button"
          aria-pressed={unidad === u.id}
          onClick={() => onUnidad(u.id)}
          className={`min-h-12 min-w-0 cursor-pointer rounded-[4px] border-2 border-texto px-1 text-base leading-tight ${
            unidad === u.id ? "bg-texto text-white" : "bg-white text-texto"
          }`}
        >
          {unidad === u.id && "✓ "}
          {u.nombre}
        </button>
      ))}
    </div>
  );
}
