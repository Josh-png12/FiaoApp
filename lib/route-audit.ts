// =====================================================================
// lib/route-audit.ts — Herramienta de PRUEBAS: audita el código fuente de un route handler de /api
// (R2 paso 2, docs/R2-AUTENTICACION.md §4.4). La usa lib/route-coverage.test.ts para recorrer
// app/api/**/route.ts. No se importa desde código de la app.
//
// Reglas que comprueba para cada archivo:
//   1. Todo método HTTP exportado (GET/POST/PUT/PATCH/DELETE/HEAD/OPTIONS) es `export const X = route(...)`.
//      Ni funciones sueltas, ni flechas, ni reexportaciones.
//   2. route() recibe { action: "<acción>" } con una acción que EXISTE en la matriz de permisos,
//      o { public: true } solo en los archivos de la lista corta de rutas públicas.
//   3. El archivo declara `export const runtime = "nodejs"` (la validación contra la BD corre en Node).
// =====================================================================
import { isAction } from "./permissions";

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"] as const;
const M = METHODS.join("|");

/** Únicas rutas que pueden declararse públicas (no exigen sesión). Rutas relativas a la raíz del repo. */
export const PUBLIC_ROUTE_FILES = [
  "app/api/auth/login/route.ts",
  "app/api/auth/register/route.ts",
  "app/api/auth/expired/route.ts",
] as const;

export interface AuditResult {
  /** Métodos que el archivo exporta correctamente envueltos en route(). */
  methods: string[];
  problems: string[];
}

export function auditRouteSource(source: string, file: string): AuditResult {
  const problems: string[] = [];
  const methods: string[] = [];
  const src = source.replace(/\r\n/g, "\n");

  // 1a. Funciones sueltas: export function POST / export async function POST
  for (const m of src.matchAll(new RegExp(`export\\s+(?:async\\s+)?function\\s+(${M})\\b`, "g"))) {
    problems.push(`${m[1]} se exporta como función suelta: debe ser export const ${m[1]} = route(...)`);
  }

  // 1b. Reexportaciones: export { POST } / export { handler as POST } / export { POST } from "..."
  for (const m of src.matchAll(/export\s*\{([^}]*)\}/g)) {
    for (const spec of m[1].split(",")) {
      const exported = spec.trim().split(/\s+as\s+/).pop()?.trim();
      if (exported && (METHODS as readonly string[]).includes(exported)) {
        problems.push(`${exported} se reexporta: declara export const ${exported} = route(...) en este archivo`);
      }
    }
  }

  // 1c/2. export const X = ... debe ser route({ action | public })
  for (const m of src.matchAll(new RegExp(`export\\s+(?:const|let|var)\\s+(${M})\\s*=\\s*([\\s\\S]{0,80})`, "g"))) {
    const method = m[1];
    const rest = m[2];
    const call = /^route\s*\(\s*\{\s*(?:action\s*:\s*["']([^"']+)["']|public\s*:\s*true)\s*[,}]/.exec(rest);
    if (!call) {
      problems.push(`${method} no es route({ action: "..." } | { public: true }, handler)`);
      continue;
    }
    if (call[1] !== undefined) {
      if (!isAction(call[1])) problems.push(`${method}: la acción "${call[1]}" no existe en la matriz de permisos`);
      else methods.push(method);
    } else if (!(PUBLIC_ROUTE_FILES as readonly string[]).includes(file)) {
      problems.push(`${method}: { public: true } solo se permite en ${PUBLIC_ROUTE_FILES.join(", ")}`);
    } else {
      methods.push(method);
    }
  }

  // 3. runtime nodejs
  if (!/export\s+const\s+runtime\s*=\s*["']nodejs["']/.test(src)) {
    problems.push('falta export const runtime = "nodejs"');
  }

  if (methods.length === 0 && problems.length === 0) problems.push("el archivo no exporta ningún handler");
  return { methods, problems };
}
