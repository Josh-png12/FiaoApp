// Una repisa del estante: tres puestos sobre una tabla. La tabla empieza donde va el precio y crece con el nombre.
export default function Repisa({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative grid grid-cols-3">
      <div aria-hidden="true" className="absolute inset-x-0 top-[114px] bottom-0 border-t-[7px] border-repisa-borde bg-repisa" />
      {children}
    </div>
  );
}
