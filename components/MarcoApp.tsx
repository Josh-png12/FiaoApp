"use client";

// Contenido + navegación inferior. En la pantalla de vender la navegación se esconde (tiene su flecha para volver).
import Link from "next/link";
import { usePathname } from "next/navigation";

export const RUTA_VENDER = "/ventas/nueva";
const SIN_NAVEGACION = [RUTA_VENDER];

const svg = (children: React.ReactNode) => (
  <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    {children}
  </svg>
);
const ICONOS = {
  hoy: svg(<path d="M3 11.5 12 4l9 7.5M5.5 10v10h13V10M10 20v-5.5h4V20" />),
  fiados: svg(<path d="M6 3h13v18H6zM6 3a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2M9.5 3v18M12.5 8H16M12.5 12H16" />),
  ventas: svg(<path d="M5 3h14v18l-2.3-1.5L14.4 21 12 19.5 9.6 21l-2.3-1.5L5 21zM8.5 8h7M8.5 12h7M8.5 16h4" />),
};

function Destino({ href, activo, icono, children }: { href: string; activo: boolean; icono: React.ReactNode; children: string }) {
  return (
    <Link
      href={href}
      aria-current={activo ? "page" : undefined}
      className={`flex min-h-16 flex-col items-center justify-center gap-0.5 text-sm font-bold ${activo ? "text-texto" : "text-stone-500"}`}
    >
      {icono}
      <span className={activo ? "border-b-[3px] border-zocalo leading-tight" : "border-b-[3px] border-transparent leading-tight"}>{children}</span>
    </Link>
  );
}

export default function MarcoApp({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  if (SIN_NAVEGACION.includes(path)) return <>{children}</>;
  const ancha = path === "/ventas" || path === "/productos";
  return (
    <div className="flex min-h-pantalla flex-col lg:pl-28">
      {/* Las pantallas viejas conservan su columna hasta el paso 6. */}
      <div className={`mx-auto w-full flex-1 pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-8 ${ancha ? "max-w-md md:max-w-4xl" : "max-w-md"}`}>{children}</div>
      <nav
        aria-label="Secciones"
        className="fixed inset-x-0 bottom-0 mx-auto max-w-md border-t border-stone-200 bg-white pb-[env(safe-area-inset-bottom)] font-tienda lg:inset-y-0 lg:right-auto lg:mx-0 lg:w-28 lg:border-t-0 lg:border-r"
      >
        <div className="grid grid-cols-4 lg:flex lg:flex-col lg:gap-3 lg:pt-6">
          <Destino href="/hoy" activo={path === "/hoy"} icono={ICONOS.hoy}>
            Hoy
          </Destino>
          <Destino href="/fiados" activo={path.startsWith("/fiados")} icono={ICONOS.fiados}>
            Fiados
          </Destino>
          <Link href={RUTA_VENDER} className="relative flex min-h-16 flex-col items-center justify-end pb-1 text-texto">
            <span className="absolute -top-4 flex size-[52px] items-center justify-center rounded-full border-2 border-texto bg-accion lg:static">
              <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </span>
            <span className="font-letrero text-lg leading-tight font-normal">VENDER</span>
          </Link>
          <Destino href="/ventas" activo={path.startsWith("/ventas")} icono={ICONOS.ventas}>
            Ventas
          </Destino>
        </div>
      </nav>
    </div>
  );
}
