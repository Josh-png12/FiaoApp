// =====================================================================
// Comando de la tienda de demostración (lib/demo/).
//   npm run demo:reiniciar            crea o rehace la tienda en la base de DESARROLLO (.env), con fechas hasta ahora
//   npm run demo:borrar               la quita
//   ... -- --pruebas                  lo mismo en la base de pruebas (.env.test)
//   ... -- --semilla=7                otros datos inventados (por defecto, siempre los mismos)
// Los PIN se sortean en cada corrida y quedan SOLO en ..\reportes\ACCESO-DEMO.txt. Aquí no se imprimen PIN ni URL.
// =====================================================================
import { randomInt } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import { DEMO, revisarDestino } from "@/lib/demo/constantes";
import { generarDemo } from "@/lib/demo/generar";
import { borrarDemo, reiniciarDemo } from "@/lib/demo/tienda";
import { esErrorDeConexion, leer } from "@/lib/conexion";
import { hashPin, PIN_VERSION_CURRENT } from "@/lib/pin";
import { validatePin } from "@/lib/pin-policy";

const RAIZ = fileURLToPath(new URL("../", import.meta.url));
const SEMILLA = 20261231;

function archivoEnv(nombre: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const linea of readFileSync(path.join(RAIZ, nombre), "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(linea);
    if (!m) continue;
    const entreComillas = /^(["'])(.*?)\1\s*(#.*)?$/.exec(m[2]);
    out[m[1]] = entreComillas ? entreComillas[2] : m[2];
  }
  return out;
}

function pinNuevo(): string {
  for (;;) {
    const pin = String(randomInt(1_000_000)).padStart(6, "0");
    if (validatePin(pin, { phone: DEMO.phone }).ok) return pin;
  }
}

async function principal() {
  const [orden, ...opciones] = process.argv.slice(2);
  const pruebas = opciones.includes("--pruebas");
  const semilla = Number(opciones.find((o) => o.startsWith("--semilla="))?.slice(10) ?? SEMILLA);
  if ((orden !== "reiniciar" && orden !== "borrar") || !Number.isInteger(semilla)) {
    throw new Error("Uso: npm run demo:reiniciar | demo:borrar [-- --pruebas] [-- --semilla=N]");
  }
  const env = archivoEnv(pruebas ? ".env.test" : ".env");
  const url = pruebas ? env.DATABASE_URL_TEST : env.DATABASE_URL;
  const destino = revisarDestino(url, process.env.NODE_ENV);
  if (destino !== (pruebas ? "pruebas" : "desarrollo")) throw new Error("El archivo de entorno apunta a la base que no es.");

  const db = new PrismaClient({ datasourceUrl: url });
  try {
    await leer(() => db.$queryRaw`SELECT 1`, { esperas: [1000, 3000, 5000], totalMs: 40_000 }); // la base puede estar dormida
    const donde = { db, url, nodeEnv: process.env.NODE_ENV };

    if (orden === "borrar") {
      console.log((await borrarDemo(donde)) ? `Borrada la tienda de demostración (${destino}).` : `No había tienda de demostración (${destino}).`);
      return;
    }

    if (!env.PIN_PEPPER) throw new Error("Falta PIN_PEPPER en el archivo de entorno.");
    const ahora = new Date();
    const datos = generarDemo(semilla, ahora);
    const pin = { dueno: pinNuevo(), empleada: pinNuevo() };
    await reiniciarDemo(donde, datos, {
      owner: await hashPin(pin.dueno, env.PIN_PEPPER),
      employee: await hashPin(pin.empleada, env.PIN_PEPPER),
      version: PIN_VERSION_CURRENT,
    });

    const carpeta = path.resolve(RAIZ, "..", "reportes");
    const archivo = path.join(carpeta, pruebas ? "ACCESO-DEMO-PRUEBAS.txt" : "ACCESO-DEMO.txt");
    mkdirSync(carpeta, { recursive: true });
    writeFileSync(
      archivo,
      [
        `Tienda de demostración "${DEMO.name}" — base de ${destino}. Datos inventados.`,
        `Creada: ${ahora.toLocaleString("es-CO", { timeZone: "America/Bogota" })} (hora de Bogotá)`,
        "",
        `Dueña (${DEMO.owner.name}):  celular ${DEMO.phone}   PIN ${pin.dueno}`,
        `Empleada (${DEMO.employee.name}): código ${DEMO.code}   usuario ${DEMO.employee.username}   PIN ${pin.empleada}`,
        "(La app todavía no tiene pantalla para entrar como empleado: esta cuenta sirve para mostrar quién vendió, no para iniciar sesión.)",
        "",
        "Cada vez que se corre demo:reiniciar cambian los PIN y se cierran las sesiones abiertas.",
        "",
      ].join("\n"),
      "utf8"
    );
    console.log(
      `Lista la tienda de demostración (${destino}): ${datos.productos.length} productos, ${datos.clientes.length} clientes, ` +
        `${datos.ventas.length} ventas, ${datos.abonos.length} abonos. El acceso quedó en ${archivo}`
    );
  } finally {
    await db.$disconnect();
  }
}

principal().catch((e: unknown) => {
  // Los mensajes de la base pueden traer la dirección del servidor: se tapa.
  const texto = e instanceof Error ? e.message : String(e);
  console.error(esErrorDeConexion(e) ? "No se pudo conectar a la base de datos." : texto.replace(/postgres(ql)?:\/\/\S+|ep-[a-z0-9.-]+/gi, "<oculto>"));
  process.exitCode = 1;
});
