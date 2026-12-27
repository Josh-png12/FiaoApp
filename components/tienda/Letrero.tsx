// El nombre de la tienda, pintado como letrero.
export default function Letrero({ nombre }: { nombre: string }) {
  // Nombres largos bajan de tamaño y pueden usar dos líneas.
  const tamano = nombre.length <= 11 ? "clamp(32px, 10.4vw, 40px)" : nombre.length <= 18 ? "clamp(26px, 8vw, 32px)" : "22px";
  return (
    <div className="min-w-0 flex-1">
      <h1
        className="m-0 line-clamp-2 origin-bottom-left -rotate-3 font-letrero font-normal break-words text-deuda"
        style={{ fontSize: tamano, lineHeight: 1.05 }}
      >
        {nombre}
      </h1>
      <svg width="150" height="12" viewBox="0 0 150 12" aria-hidden="true" className="-mt-0.5 block max-w-full">
        <path d="M3 9C40 1 96 0 147 3C110 4 70 6 34 11Z" fill="#FFFFFF" />
      </svg>
    </div>
  );
}
