// Lectura de .env / .env.test para las pruebas de integración (compartida por setup y globalSetup).
import fs from "node:fs";
import path from "node:path";
import { assertSafeTestDatabase } from "./guard";

/** Valor de una línea de .env: entre comillas (lo que siga, p. ej. un #comentario, no cuenta) o tal cual. */
export function envValue(raw: string): string {
  const quoted = /^(["'])(.*?)\1\s*(#.*)?$/.exec(raw);
  return quoted ? quoted[2] : raw;
}

export function readEnvFile(name: string): Record<string, string> {
  const file = path.resolve(process.cwd(), name);
  if (!fs.existsSync(file)) return {};
  const out: Record<string, string> = {};
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!m) continue;
    out[m[1]] = envValue(m[2]);
  }
  return out;
}

/** URL de la BD de PRUEBAS, ya validada por la guarda (nunca la de desarrollo). */
export function resolveTestUrl(): string {
  return assertSafeTestDatabase(
    process.env.DATABASE_URL_TEST ?? readEnvFile(".env.test").DATABASE_URL_TEST,
    readEnvFile(".env").DATABASE_URL
  );
}
