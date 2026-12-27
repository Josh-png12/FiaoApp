// Inicio de sesión y registro conservan su columna angosta hasta el paso 6.
export default function AuthLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <div className="mx-auto min-h-dvh max-w-md">{children}</div>;
}
