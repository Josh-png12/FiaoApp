import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __dirname = dirname(fileURLToPath(import.meta.url));
const compat = new FlatCompat({ baseDirectory: __dirname });

const eslintConfig = [
  { ignores: [".next/**", "node_modules/**", "next-env.d.ts"] },
  ...compat.extends("next/core-web-vitals", "next/typescript"),

  // Regla 5 de CLAUDE.md (multi-tenant): el cliente Prisma crudo solo se importa
  // desde lib/ (donde vive storeDb). Todo lo demás usa storeDb(session.storeId).
  // Excepción, a propósito:
  //  - tests/**: las pruebas de integración necesitan el cliente crudo para intentar
  //    escrituras cruzadas entre tiendas y comprobar que la BD las rechaza.
  // (La excepción temporal de app/api/auth/** se retiró en R2 paso 2: esas consultas viven en
  //  lib/auth-service.ts.)
  {
    files: ["**/*.{ts,tsx,mts,js,mjs}"],
    ignores: ["lib/**", "tests/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@/lib/prisma",
              message:
                "No importes el cliente Prisma crudo: usa storeDb(session.storeId) de @/lib/db (multi-tenant).",
            },
          ],
          patterns: [
            {
              group: ["**/lib/prisma", "**/lib/prisma.*"],
              message:
                "No importes el cliente Prisma crudo: usa storeDb(session.storeId) de @/lib/db (multi-tenant).",
            },
          ],
        },
      ],
    },
  },

  // R2 paso 2 (docs/R2-AUTENTICACION.md §4.4): todo route handler de /api se declara con route() de
  // @/lib/route, que verifica sesión y rol. Prohibido exportar GET/POST/PUT/PATCH/DELETE de otra forma:
  // así no se puede "olvidar" el chequeo. (Red de respaldo: lib/route-coverage.test.ts.)
  {
    files: ["app/api/**/route.{ts,tsx,js,jsx,mjs}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: `ExportNamedDeclaration > FunctionDeclaration[id.name=/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/]`,
          message: "No exportes el handler como función suelta: usa export const POST = route({ action: ... }, handler) de @/lib/route.",
        },
        {
          selector: `ExportNamedDeclaration > VariableDeclaration > VariableDeclarator[id.name=/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/]:not([init.type='CallExpression'][init.callee.name='route'])`,
          message: "El handler debe ser route({ action | public: true }, handler) de @/lib/route; así se verifica la sesión y el rol.",
        },
        {
          selector: `ExportSpecifier[exported.name=/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/]`,
          message: "No reexportes handlers HTTP: declara export const X = route(...) en este archivo.",
        },
        {
          selector: `ExportDefaultDeclaration`,
          message: "Los route handlers no usan export default.",
        },
      ],
    },
  },
];

export default eslintConfig;
