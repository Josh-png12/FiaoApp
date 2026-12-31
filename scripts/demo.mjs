// npm run demo:reiniciar / demo:borrar  (con  -- --pruebas  actúa sobre la base de pruebas)
import { registerHooks } from "node:module";
import { load, resolve } from "./ts-hooks.mjs";

registerHooks({ resolve, load });

// La base sale SOLO de los archivos .env: una variable ya puesta podría apuntar a otra parte. Se mira aquí, antes de
// importar nada, porque Prisma carga .env por su cuenta al importarse.
if (process.env.DATABASE_URL) {
  console.error("DATABASE_URL ya está definida en el entorno. Quítala y vuelve a correr.");
  process.exitCode = 1;
} else {
  await import("./demo-cli.ts");
}
