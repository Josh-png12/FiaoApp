// Pruebas de integración contra una BD Postgres DESCARTABLE (DATABASE_URL_TEST).
// Separadas de las unitarias (vitest.config.ts): `npm run test:integration`.
import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  test: {
    include: ["tests/integration/**/*.int.test.ts"],
    environment: "node",
    setupFiles: ["tests/integration/setup.ts"],
    // Calentamiento de Neon (SELECT 1 con reintento solo por conexión en frío) antes de la suite.
    globalSetup: ["tests/integration/global-setup.ts"],
    // Una sola BD compartida: los archivos corren en serie para no pisarse. No es un ajuste de rendimiento:
    // con maxWorkers=2 unos archivos hacen TRUNCATE sobre los datos de otros (119 de 294 fallos medidos).
    // Las conexiones no son el límite (pico medido: 10 de 901), así que no se fija connection_limit.
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname),
    },
  },
});
