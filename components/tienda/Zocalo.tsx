// La base roja del estante: aquí viven el total y el botón principal, al alcance del pulgar.
// En pantalla ancha es la columna de la cuenta, a la derecha.
export default function Zocalo({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <footer
      className={`relative flex shrink-0 flex-col gap-2.5 bg-zocalo px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] text-white ${className}`}
    >
      <svg aria-hidden="true" viewBox="0 0 390 12" preserveAspectRatio="none" className="absolute -top-[9px] left-0 h-[11px] w-full ancho:hidden">
        <path d="M0 12V5C40 2 62 7 104 5S170 1 214 4S290 8 322 4S372 3 390 6V12Z" fill="#C4231C" />
      </svg>
      {children}
    </footer>
  );
}
