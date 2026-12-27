// Una repisa del estante: varios puestos sobre una tabla. La tabla empieza donde va el precio y crece con el nombre.
export default function Repisa({ puestos = 3, children }: { puestos?: number; children: React.ReactNode }) {
  return (
    <div className="relative grid" style={{ gridTemplateColumns: `repeat(${puestos}, minmax(0, 1fr))` }}>
      <div aria-hidden="true" className="absolute inset-x-0 top-[114px] bottom-0 border-t-[7px] border-repisa-borde bg-repisa" />
      {children}
    </div>
  );
}
