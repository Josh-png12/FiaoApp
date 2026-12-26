# Pruebas de integración

## Cómo se corren

```bash
npm run test:integration
```

- Requiere `.env.test` (no versionado) con `DATABASE_URL_TEST`: una base Postgres **descartable**, con URL directa (sin `-pooler`).
- La base de pruebas debe tener las migraciones aplicadas (`prisma migrate deploy`, pasando su URL solo a ese comando):
  una prueba compara contra el schema `public`.
- La corrida completa del 2026-12-25 tardó 651 s (14 archivos, 309 pruebas).
- `npm test` corre solo las unitarias (`lib/` y `app/`) y no toca ninguna base.

## Base y guarda

Las pruebas hacen `TRUNCATE`. Antes de usar la URL, `tests/integration/guard.ts` aborta si falta `DATABASE_URL_TEST`,
si no es una URL válida, o si su servidor (ignorando `-pooler`) es el mismo del `DATABASE_URL` del `.env`.

Límite de la guarda: solo compara contra el `.env`. Sin `.env`, o si la base de desarrollo está definida en otro lado,
no tiene con qué comparar. Revisa que `DATABASE_URL_TEST` apunte a la base de pruebas.

## Reintento por conexión

`tests/integration/cold.ts`. Reintenta solo errores de conexión (P1001, P1002, P1008, P1017, P2024 y mensajes de
conexión caída). Por defecto son 4 intentos, con esperas de 3, 6 y 9 s. Cada reintento deja un aviso `[arnés]`.

**Cubre:**
- El calentamiento inicial (`global-setup.ts`: `SELECT 1`, 5 intentos, 30 s de límite cada uno).
- `resetDb()` y las inserciones de `seedStore()`. Los ids van fijados de antemano: repetir no duplica filas.
- Las operaciones de `createHarness()` (schemas aislados) y las llamadas envueltas a mano en `r2-migration.int.test.ts`.

**No cubre:**
- Las consultas del cuerpo de las pruebas ni el código de la app que prueban.
- Las siembras escritas directamente en un `beforeEach` (p. ej. el empleado en `session` y `fiados`).
- Aserciones, errores de SQL y restricciones: nunca se reintentan.

Si la conexión se cae justo al confirmar un script de migración, repetirlo falla con error de SQL (visible, no silencioso).

En `cold.int.test.ts` y `harness-retry.int.test.ts` los avisos `[arnés] P1001` son caídas simuladas.

## Paralelismo y conexiones

- `fileParallelism: false`: hay una sola base y cada archivo la vacía. **No es un ajuste de rendimiento; no lo subas.**
- No se fija `connection_limit`.
- `testTimeout` 60 s, `hookTimeout` 120 s.

Según las mediciones anotadas en `vitest.integration.config.ts` (no repetidas al escribir este documento):
con `maxWorkers=2` fallaron 119 de 294, y el pico fue de 10 conexiones de 901.

## Fallos intermitentes: causa NO concluyente

- Hubo dos fallos intermitentes el 2026-11-11. Su causa **no quedó probada** (ver `R2-AUTENTICACION.md`).
- Hipótesis: suspensión del equipo. Una revisión posterior (2026-11-24) encontró, dentro de esas corridas, intervalos
  de suspensión moderna (eventos Kernel-Power 506→507). Es una coincidencia en el tiempo; no se reprodujo el fallo.
- El arranque en frío de Neon existe, pero no está demostrado que causara esos fallos.
- El 2026-12-25 la suite pasó completa, pidiendo a Windows no suspenderse mientras corría. Hubo un reintento real al
  arrancar. Una sola corrida no descarta nada.

## Si reaparece un cuelgue o un timeout

1. Guarda la salida completa. Anota la hora de inicio y fin, y busca los avisos `[arnés]`.
2. Antes de culpar a la base, revisa si el equipo se suspendió en esa franja (PowerShell):
   ```powershell
   Get-WinEvent -FilterHashtable @{LogName='System'; ProviderName='Microsoft-Windows-Kernel-Power'; Id=506,507; StartTime=(Get-Date).AddHours(-1)}
   ```
3. Repite con el equipo activo (suspensión desactivada mientras dura la corrida).
4. Si persiste, corre solo el archivo que falla: `npm run test:integration -- tests/integration/<archivo>`.
5. Revisa el estado del proyecto en la consola de Neon (suspendido, cuotas).
6. No subas timeouts, intentos ni paralelismo sin una medición que lo justifique, y anota aquí lo que encuentres.
