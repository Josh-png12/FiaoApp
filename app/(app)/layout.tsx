import { redirect } from "next/navigation";
import MarcoApp from "@/components/MarcoApp";
import { asap, ranchers } from "@/app/fonts";
import { getSession } from "@/lib/auth";

export default async function AppLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const session = await getSession();
  // Sin sesión válida en la BD (revocada, usuario desactivado, vencida): /api/auth/expired borra la cookie y manda a /login.
  if (!session) redirect("/api/auth/expired");

  // Las variables de fuente viven aquí: el inicio de sesión no usa estas fuentes y no las descarga.
  return (
    <div className={`${ranchers.variable} ${asap.variable}`}>
      <MarcoApp>{children}</MarcoApp>
    </div>
  );
}
