// Se ejecuta una vez al arrancar el servidor. En producción, la app NO arranca con las variables de
// seguridad incompletas (lib/env.ts). En desarrollo también valida, con un mensaje que dice qué falta.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { assertEnv } = await import("@/lib/env");
    assertEnv();
  }
}
