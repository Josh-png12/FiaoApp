// Arnés para probar migraciones SQL en un schema AISLADO de la BD de pruebas (no toca "public").
// El SQL crudo de Prisma NO respeta el parámetro ?schema= de la URL, así que cada operación corre en
// una transacción con `SET LOCAL search_path` explícito.
import fs from "node:fs";
import path from "node:path";
import type { Prisma } from "@prisma/client";
import { PrismaClient } from "@prisma/client";
import { resolveTestUrl } from "./env";
import { withColdRetry, type ColdRetryOptions } from "./cold";

/** URL DIRECTA (sin -pooler) de la BD de pruebas: el DDL y los schemas aislados no deben pasar por el pooler. */
export function directTestUrl(url: string): string {
  const u = new URL(url);
  u.hostname = u.hostname.replace("-pooler", "");
  return u.toString();
}

let ddlClient: PrismaClient | undefined;
/** Cliente propio del arnés de migraciones, siempre contra la URL directa de pruebas. */
export const ddl: PrismaClient = new Proxy({} as PrismaClient, {
  get(_t, prop) {
    ddlClient ??= new PrismaClient({ datasourceUrl: directTestUrl(resolveTestUrl()) });
    const v = ddlClient[prop as keyof PrismaClient];
    return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(ddlClient) : v;
  },
});
const prisma = ddl;

export type Tx = Prisma.TransactionClient;

const MIG_DIR = path.resolve(process.cwd(), "prisma/migrations");

export const sqlOf = (dir: string, file = "migration.sql") =>
  fs.readFileSync(path.join(MIG_DIR, dir, file), "utf8");

/** Carpetas de migraciones en orden de aplicación. */
export const allMigrations = () =>
  fs.readdirSync(MIG_DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();

/** Parte un script en sentencias respetando comentarios, comillas simples y bloques $$ ... $$. */
export function splitSql(sql: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inDollar = false;
  for (let i = 0; i < sql.length; i++) {
    const two = sql.slice(i, i + 2);
    if (!inDollar && two === "--") {
      const nl = sql.indexOf("\n", i);
      i = nl === -1 ? sql.length : nl - 1;
      continue;
    }
    if (two === "$$") {
      inDollar = !inDollar;
      cur += "$$";
      i++;
      continue;
    }
    const ch = sql[i];
    if (ch === "'" && !inDollar) {
      let j = i + 1;
      while (j < sql.length) {
        if (sql[j] === "'") {
          if (sql[j + 1] === "'") {
            j += 2;
            continue;
          }
          break;
        }
        j++;
      }
      cur += sql.slice(i, j + 1);
      i = j;
      continue;
    }
    if (ch === ";" && !inDollar) {
      if (cur.trim()) out.push(cur.trim());
      cur = "";
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** Estructura completa del schema (sin nombres de schema, para poder comparar con "public"). */
export async function structure(db: { $queryRawUnsafe: Tx["$queryRawUnsafe"] }, schema: string) {
  const strip = (s: string) => s.replace(new RegExp(`"?${schema}"?\\.`, "g"), "");
  const q = async (sql: string) => (await db.$queryRawUnsafe(sql)) as Record<string, string>[];
  const columns = (
    await q(`SELECT table_name||'.'||column_name||' '||data_type||' null='||is_nullable||' def='||coalesce(column_default,'-') AS v
             FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name <> '_prisma_migrations' ORDER BY 1`)
  ).map((r) => strip(r.v));
  const constraints = (
    await q(`SELECT conrelid::regclass::text||' '||conname||' '||pg_get_constraintdef(oid)||' valid='||convalidated::text AS v
             FROM pg_constraint WHERE connamespace = '${schema}'::regnamespace AND conrelid::regclass::text NOT LIKE '%_prisma_migrations%' ORDER BY 1`)
  ).map((r) => strip(r.v));
  const indexes = (
    await q(`SELECT tablename||' '||indexname||' '||indexdef AS v FROM pg_indexes WHERE schemaname = '${schema}' AND tablename <> '_prisma_migrations' ORDER BY 1`)
  ).map((r) => strip(r.v));
  const enums = (
    await q(`SELECT t.typname||' '||string_agg(e.enumlabel, ',' ORDER BY e.enumsortorder) AS v
             FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid WHERE t.typnamespace = '${schema}'::regnamespace GROUP BY t.typname ORDER BY 1`)
  ).map((r) => r.v);
  return { columns, constraints, indexes, enums };
}

/**
 * Operaciones sobre un schema aislado. Todas reintentan SOLO errores de conexión: cada una es una transacción
 * (si se cae antes del COMMIT no queda nada) o un DROP/CREATE repetible. Si la conexión se cayera justo al
 * confirmar, repetir un script de migración falla con error de SQL: ruidoso, no silencioso.
 * `fn` solo debe hacer consultas (se puede volver a ejecutar entera).
 */
export function createHarness(schema: string, opts: { db?: PrismaClient; retry?: ColdRetryOptions } = {}) {
  const db = opts.db ?? prisma;
  const retrying = <T>(op: () => Promise<T>) => withColdRetry(op, opts.retry);
  async function inSchema<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    return retrying(() =>
      db.$transaction(
        async (tx) => {
          await tx.$executeRawUnsafe(`SET LOCAL search_path TO ${schema}`);
          return fn(tx);
        },
        { timeout: 120_000, maxWait: 30_000 }
      )
    );
  }
  /** Ejecuta un script completo en UNA transacción (igual que `migrate deploy`). */
  async function run(sql: string) {
    const stmts = splitSql(sql);
    await inSchema(async (tx) => {
      for (const s of stmts) await tx.$executeRawUnsafe(s);
    });
  }
  const exec = (sql: string) => inSchema((tx) => tx.$executeRawUnsafe(sql));
  async function rows<T = Record<string, unknown>>(sql: string): Promise<T[]> {
    return inSchema(async (tx) => (await tx.$queryRawUnsafe(sql)) as T[]);
  }
  const structureNow = () => inSchema((tx) => structure(tx, schema));

  async function create() {
    await retrying(async () => {
      await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
      await db.$executeRawUnsafe(`CREATE SCHEMA ${schema}`);
    });
    // Guardia: todo lo que sigue corre en el schema aislado, jamás en "public".
    const sp = await rows<{ search_path: string }>(`SHOW search_path`);
    if (sp[0].search_path !== schema) throw new Error(`search_path inesperado: ${sp[0].search_path}`);
    await exec(`CREATE TABLE "_prisma_migrations" (migration_name text)`);
  }
  const drop = () => retrying(async () => db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS ${schema} CASCADE`));

  return { inSchema, run, exec, rows, structure: structureNow, create, drop };
}
