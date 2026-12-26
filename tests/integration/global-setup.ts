// Calentamiento antes de la suite: un SELECT 1 con timeout generoso y reintento solo por conexión en frío.
import { PrismaClient } from "@prisma/client";
import { resolveTestUrl } from "./env";
import { withColdRetry } from "./cold";

export default async function globalSetup() {
  const client = new PrismaClient({ datasourceUrl: resolveTestUrl() });
  const t0 = Date.now();
  try {
    await withColdRetry(
      async () => {
        let timer: NodeJS.Timeout | undefined;
        try {
          await Promise.race([
            client.$queryRawUnsafe("SELECT 1"),
            new Promise((_, rej) => {
              timer = setTimeout(() => rej(Object.assign(new Error("calentamiento: timeout de 30 s"), { code: "P1008" })), 30_000);
            }),
          ]);
        } finally {
          clearTimeout(timer); // si queda vivo, vitest no cierra en las corridas cortas ("close timed out")
        }
      },
      { attempts: 5, delayMs: 5000 }
    );
    console.log(`[globalSetup] base de pruebas lista en ${Date.now() - t0} ms`);
  } finally {
    await client.$disconnect();
  }
}
