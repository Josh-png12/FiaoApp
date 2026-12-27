// El nombre de la tienda, pintado como letrero.
export default function Letrero({ nombre }: { nombre: string }) {
  // El tamaño sale del ancho disponible (cqi) para que quepa en una línea; los nombres largos usan dos.
  const tamano = `clamp(24px, ${(195 / Math.min(Math.max(nombre.length, 6), 14)).toFixed(1)}cqi, 40px)`;
  return (
    <div className="min-w-0 flex-1" style={{ containerType: "inline-size" }}>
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
