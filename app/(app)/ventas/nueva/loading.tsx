export default function Cargando() {
  return (
    <main className="flex h-pantalla flex-col bg-pared px-4 pt-4" aria-busy="true">
      <p role="status" className="sr-only">
        Cargando tus productos
      </p>
      {[0, 1, 2].map((i) => (
        <div key={i} aria-hidden="true" className="mt-24 h-14 animate-pulse bg-repisa/50" />
      ))}
    </main>
  );
}
