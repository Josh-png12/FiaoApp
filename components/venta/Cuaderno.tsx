// La hoja del cuaderno: papel con huecos y margen rojo.
export default function Cuaderno({ children }: { children: React.ReactNode }) {
  return (
    <main
      className="relative min-h-0 flex-1 overflow-y-auto bg-papel text-texto"
      style={{ backgroundImage: "radial-gradient(circle at 18px 28px, #10767A 7px, transparent 7.6px)", backgroundSize: "100% 56px" }}
    >
      <div className="relative mx-auto min-h-full max-w-xl pr-3.5 pb-4 pl-[52px]">
        <div aria-hidden="true" className="absolute top-0 left-10 h-full w-0.5 bg-[#E8736D]" />
        {children}
      </div>
    </main>
  );
}
