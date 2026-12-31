export default function Cargando() {
  return (
    <main role="status" aria-label="Cargando lo de hoy" className="px-4 pt-4">
      <div className="h-12 w-2/3 animate-pulse bg-stone-200" />
      <div className="mt-4 h-20 animate-pulse bg-stone-200" />
      <div className="mt-4 h-24 animate-pulse bg-stone-200" />
      <div className="mt-2 grid grid-cols-2 gap-2">
        <div className="h-24 animate-pulse bg-stone-200" />
        <div className="h-24 animate-pulse bg-stone-200" />
      </div>
    </main>
  );
}
