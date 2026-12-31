// Una cifra con su explicación. El tamaño sale del ancho de la tarjeta: $20.000.000 cabe entero.
export default function Cifra({ titulo, valor, color = "text-texto", children }: { titulo: string; valor: string; color?: string; children?: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-[4px] border-2 border-texto bg-papel p-3" style={{ containerType: "inline-size" }}>
      <p className="leading-tight">{titulo}</p>
      <p className={`font-letrero leading-tight font-normal whitespace-nowrap ${color}`} style={{ fontSize: "clamp(20px, 18cqi, 40px)" }}>
        {valor}
      </p>
      {children && <p className="text-base leading-tight">{children}</p>}
    </div>
  );
}
