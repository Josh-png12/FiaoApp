// =====================================================================
// La tienda de demostración: UNA sola, con identificador, código y celular reservados. PURO.
// El generador solo borra y escribe si la tienda, el código y el celular coinciden con estos, y la etiqueta
// "Datos de ejemplo" solo sale en esta tienda. Todo lo que contiene es inventado.
// =====================================================================
export const DEMO = {
  storeId: "demo_tienda_donde_rosa",
  code: "DEMA25",
  phone: "3000000000",
  name: "Donde Rosa",
  owner: { id: "demo_usuario_rosa", name: "Rosa" },
  employee: { id: "demo_usuario_luz", name: "Luz", username: "luz" },
} as const;

export const esTiendaDemo = (store: { id: string; code: string }): boolean => store.id === DEMO.storeId && store.code === DEMO.code;

/** Las únicas bases donde se puede crear o borrar: desarrollo y pruebas (inicio del host de Neon). */
export const HOSTS_PERMITIDOS = { desarrollo: "ep-soft-flower", pruebas: "ep-lucky-surf" } as const;

/** Lanza si es producción o si la URL no apunta a desarrollo ni a pruebas. El mensaje nunca lleva la URL. */
export function revisarDestino(url: string | undefined, nodeEnv: string | undefined): "desarrollo" | "pruebas" {
  if (nodeEnv === "production") throw new Error("La tienda de demostración no se crea ni se borra en producción.");
  let host = "";
  try {
    host = new URL(url ?? "").hostname;
  } catch {
    // cae al error de abajo
  }
  for (const [nombre, inicio] of Object.entries(HOSTS_PERMITIDOS)) {
    if (host.startsWith(`${inicio}-`)) return nombre as "desarrollo" | "pruebas";
  }
  throw new Error("La base de datos no es la de desarrollo ni la de pruebas: no se toca nada.");
}
