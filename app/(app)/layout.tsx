import { redirect } from "next/navigation";
import MarcoApp from "@/components/MarcoApp";
import { asap, ranchers } from "@/app/fonts";
import { getSession } from "@/lib/auth";
import { esTiendaDemo } from "@/lib/demo/constantes";

export default async function AppLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const session = await getSession();
  // Sin sesión válida en la BD (revocada, usuario desactivado, vencida): /api/auth/expired borra la cookie y manda a /login.
  if (!session) redirect("/api/auth/expired");

  // Las variables de fuente viven aquí: el inicio de sesión no usa estas fuentes y no las descarga.
  // La etiqueta la decide el SERVIDOR con la tienda de la sesión; en cualquier otra tienda no existe.
  const demo = esTiendaDemo(session.store);
  return (
    <div className={`${ranchers.variable} ${asap.variable}`} style={demo ? ({ "--alto-etiqueta": "1.5rem" } as React.CSSProperties) : undefined}>
      {demo && <p className="flex h-6 items-center justify-center bg-texto text-sm font-bold text-white">Datos de ejemplo</p>}
      <MarcoApp>{children}</MarcoApp>
    </div>
  );
}
