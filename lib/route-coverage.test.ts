// Red de seguridad #1 (docs/R2-AUTENTICACION.md §4.4): recorre app/api/**/route.ts y FALLA si algún
// método exportado no está envuelto con route() o si su acción no existe en la matriz de permisos.
// Red #2: la regla de ESLint (lib/route-lint.test.ts prueba que funciona).
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ACTIONS } from "./permissions";
import { PUBLIC_ROUTE_FILES, auditRouteSource } from "./route-audit";

const ROOT = process.cwd();

function findRouteFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...findRouteFiles(full));
    else if (/^route\.(ts|tsx|js|jsx|mjs)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const rel = (f: string) => path.relative(ROOT, f).split(path.sep).join("/");
const files = findRouteFiles(path.join(ROOT, "app/api")).map(rel).sort();

describe("cobertura: todos los route handlers pasan por route()", () => {
  it("encuentra las rutas existentes (la prueba no puede quedar vacía)", () => {
    expect(files).toEqual([
      "app/api/abonos/[id]/anular/route.ts",
      "app/api/abonos/route.ts",
      "app/api/auth/expired/route.ts",
      "app/api/auth/login/route.ts",
      "app/api/auth/logout/route.ts",
      "app/api/auth/register/route.ts",
      "app/api/clientes/[id]/movimientos/route.ts",
      "app/api/clientes/[id]/route.ts",
      "app/api/clientes/route.ts",
      "app/api/fiados/[id]/anular/route.ts",
      "app/api/fiados/route.ts",
      "app/api/negocio/route.ts",
      "app/api/productos/[id]/route.ts",
      "app/api/productos/[id]/stock/route.ts",
      "app/api/productos/route.ts",
      "app/api/stock/[id]/anular/route.ts",
      "app/api/ventas/[id]/anular/route.ts",
      "app/api/ventas/[id]/route.ts",
      "app/api/ventas/route.ts",
    ]);
  });

  it.each(files)("%s: sin problemas", (file) => {
    const { problems, methods } = auditRouteSource(fs.readFileSync(path.join(ROOT, file), "utf8"), file);
    expect(problems).toEqual([]);
    expect(methods.length).toBeGreaterThan(0);
  });

  it("las rutas públicas son solo las de la lista corta", () => {
    const publicFiles = files.filter((f) => /public\s*:\s*true/.test(fs.readFileSync(path.join(ROOT, f), "utf8")));
    expect(publicFiles.sort()).toEqual([...PUBLIC_ROUTE_FILES].sort());
  });

  it("logout exige sesión (no es pública)", () => {
    const src = fs.readFileSync(path.join(ROOT, "app/api/auth/logout/route.ts"), "utf8");
    expect(src).toMatch(/route\(\{ action: "session\.logout" \}/);
  });

  it("toda acción de la matriz es una cadena 'área.acción' bien formada", () => {
    for (const a of ACTIONS) expect(a).toMatch(/^[a-z]+(\.[a-zA-Z]+)+$/);
  });
});

describe("el auditor SÍ detecta rutas mal hechas (archivos de ejemplo malos)", () => {
  const RUNTIME = 'export const runtime = "nodejs";\n';
  const audit = (code: string, file = "app/api/ejemplo/route.ts") => auditRouteSource(RUNTIME + code, file).problems;

  it("función suelta sin route()", () => {
    expect(audit("export async function POST() { return new Response('x'); }")[0]).toMatch(/función suelta/);
    expect(audit("export function GET() { return new Response('x'); }")[0]).toMatch(/función suelta/);
  });

  it("const con flecha sin route()", () => {
    expect(audit("export const DELETE = async () => new Response('x');")[0]).toMatch(/no es route\(/);
  });

  it("reexportación del handler", () => {
    expect(audit("const h = async () => new Response('x');\nexport { h as POST };")[0]).toMatch(/se reexporta/);
  });

  it("route() con una acción que no existe en la matriz", () => {
    expect(audit('export const POST = route({ action: "sale.inventada" }, async () => new Response("x"));')[0]).toMatch(
      /no existe en la matriz/
    );
  });

  it("route() sin opciones legibles", () => {
    expect(audit("export const POST = route(opciones, async () => new Response('x'));")[0]).toMatch(/no es route\(/);
  });

  it("public: true en un archivo que no está en la lista corta", () => {
    expect(audit("export const POST = route({ public: true }, async () => new Response('x'));")[0]).toMatch(
      /solo se permite en/
    );
  });

  it("falta runtime = nodejs", () => {
    const p = auditRouteSource('export const POST = route({ action: "sale.create" }, async () => new Response("x"));', "app/api/x/route.ts").problems;
    expect(p).toEqual(['falta export const runtime = "nodejs"']);
  });

  it("archivo sin handlers", () => {
    expect(auditRouteSource(RUNTIME, "app/api/x/route.ts").problems).toEqual(["el archivo no exporta ningún handler"]);
  });

  it("una ruta correcta no da problemas", () => {
    const ok = 'export const POST = route({ action: "sale.create" }, async () => new Response("x"));';
    expect(audit(ok)).toEqual([]);
    expect(
      audit("export const POST = route({ public: true }, async () => new Response('x'));", "app/api/auth/login/route.ts")
    ).toEqual([]);
  });
});
