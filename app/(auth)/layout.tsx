import OlvidarVentaGuardada from "@/components/OlvidarVentaGuardada";

export default function AuthLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      <OlvidarVentaGuardada />
      {children}
    </>
  );
}
