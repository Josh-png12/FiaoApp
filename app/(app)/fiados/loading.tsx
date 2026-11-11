// Esqueleto mientras carga la lista de clientes.
export default function Loading() {
  return (
    <main className="px-5 pt-6" aria-busy="true" aria-label="Cargando tus fiados">
      <div className="mb-4 h-12 w-40 animate-pulse rounded-2xl bg-stone-200" />
      <div className="mb-4 h-28 animate-pulse rounded-3xl bg-stone-200" />
      <div className="mb-4 h-14 animate-pulse rounded-2xl bg-stone-200" />
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="mb-2 h-16 animate-pulse rounded-2xl bg-stone-200" />
      ))}
      <p className="sr-only">Cargando...</p>
    </main>
  );
}
