// Setup de las pruebas de integración.
// 1) Lee DATABASE_URL_TEST (entorno o .env.test, que NO se versiona).
// 2) SE NIEGA a correr si apunta al mismo servidor que DATABASE_URL del .env (desarrollo).
// 3) Fuerza process.env.DATABASE_URL = DATABASE_URL_TEST antes de que Prisma se instancie,
//    así lib/prisma.ts y storeDb hablan con la BD de pruebas.
import { resolveTestUrl } from "./env";

process.env.DATABASE_URL = resolveTestUrl();

// Variables de seguridad del paso 3 (lib/env.ts): de .env.test; si no existe (CI), valores fijos de PRUEBA
// distintos entre sí. Nunca se imprimen.
import { readEnvFile } from "./env";
const testEnv = readEnvFile(".env.test");
process.env.PIN_PEPPER ??= testEnv.PIN_PEPPER ?? "pepper-de-pruebas-0123456789-abcdefghij";
process.env.IP_HASH_KEY ??= testEnv.IP_HASH_KEY ?? "clave-ip-de-pruebas-0123456789-klmnopq";
process.env.TRUSTED_IP_HEADER ??= testEnv.TRUSTED_IP_HEADER ?? "x-real-ip";
process.env.JWT_SECRET ??= testEnv.JWT_SECRET ?? "jwt-de-pruebas-0123456789-abcdefghijklmno";
