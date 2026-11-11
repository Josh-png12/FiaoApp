// Red de seguridad #2: la regla de ESLint que prohíbe exportar GET/POST/PUT/PATCH/DELETE sin route().
// Se prueba con la configuración REAL del repo sobre archivos de ejemplo (buenos y malos).
import { ESLint } from "eslint";
import { describe, expect, it, vi } from "vitest";

// Cargar la configuración completa de ESLint (Next + TypeScript) tarda varios segundos la primera vez.
vi.setConfig({ testTimeout: 60_000 });

const eslint = new ESLint({ cwd: process.cwd() });
const HEADER = 'import { route } from "@/lib/route";\n';

async function ruleMessages(code: string, filePath: string) {
  const [res] = await eslint.lintText(code, { filePath });
  return res.messages.filter((m) => m.ruleId === "no-restricted-syntax").map((m) => m.message);
}

const BAD = "app/api/ejemplo/route.ts";

describe("regla ESLint: los route handlers se declaran con route()", () => {
  it("rechaza una función suelta (export async function POST)", async () => {
    const msgs = await ruleMessages(HEADER + "export async function POST() { return new Response('x'); }\n", BAD);
    expect(msgs).toHaveLength(1);
    expect(msgs[0]).toMatch(/route\(/);
  });

  it("rechaza cada método HTTP exportado como función", async () => {
    for (const m of ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]) {
      const msgs = await ruleMessages(HEADER + `export function ${m}() { return new Response('x'); }\n`, BAD);
      expect(msgs.length, m).toBeGreaterThan(0);
    }
  });

  it("rechaza export const X = flecha (sin route)", async () => {
    const msgs = await ruleMessages(HEADER + "export const DELETE = async () => new Response('x');\n", BAD);
    expect(msgs).toHaveLength(1);
  });

  it("rechaza export const X = otra función llamada distinto de route", async () => {
    const msgs = await ruleMessages(
      HEADER + "const withAuth = (h: unknown) => h;\nexport const POST = withAuth(async () => new Response('x'));\n",
      BAD
    );
    expect(msgs).toHaveLength(1);
  });

  it("rechaza reexportar un handler", async () => {
    const msgs = await ruleMessages(HEADER + "const h = async () => new Response('x');\nexport { h as POST };\n", BAD);
    expect(msgs.length).toBeGreaterThan(0);
  });

  it("rechaza export default en un route handler", async () => {
    const msgs = await ruleMessages(HEADER + "export default async function handler() { return new Response('x'); }\n", BAD);
    expect(msgs.length).toBeGreaterThan(0);
  });

  it("ACEPTA export const X = route(...) con acción y con public", async () => {
    expect(
      await ruleMessages(HEADER + 'export const POST = route({ action: "sale.create" }, async () => new Response("x"));\n', BAD)
    ).toEqual([]);
    expect(
      await ruleMessages(HEADER + "export const GET = route({ public: true }, async () => new Response('x'));\n", BAD)
    ).toEqual([]);
  });

  it("acepta exportar otras cosas (runtime, dynamic) en el mismo archivo", async () => {
    expect(
      await ruleMessages(
        HEADER + 'export const runtime = "nodejs";\nexport const dynamic = "force-dynamic";\nexport const POST = route({ action: "sale.create" }, async () => new Response("x"));\n',
        BAD
      )
    ).toEqual([]);
  });

  it("la regla solo rige en app/api/**/route.*: una función POST en otro lado no se toca", async () => {
    expect(await ruleMessages(HEADER + "export function POST() {}\n", "lib/otra-cosa.ts")).toEqual([]);
    expect(await ruleMessages(HEADER + "export function POST() {}\n", "app/api/ejemplo/helper.ts")).toEqual([]);
  });

  it("rige también en archivos .js y en subcarpetas anidadas", async () => {
    const msgs = await ruleMessages("export async function GET() { return new Response('x'); }\n", "app/api/a/b/c/route.js");
    expect(msgs.length).toBeGreaterThan(0);
  });
});
