# Sprint 1 — Cuaderno de fiados

Estado: implementado en la rama `feat/sprint1-fiados` (desde `feat/r2-autenticacion`). Este documento deja por escrito las reglas,
la forma técnica y lo que **no** se verificó.

## 1. Reglas de negocio (aprobadas)
- **Fiado** = `Sale` con `paymentType = CREDIT`, sin items (venta libre) y con `customerId` obligatorio.
- **Abono** = `Payment` contra el **saldo general** del cliente (no contra una venta).
- **Saldo** = Σ fiados no anulados − Σ abonos no anulados. Siempre derivado, nunca cacheado (`lib/ledger.ts` en puro; SQL agrupado en `lib/fiados.ts`).
- **Abono mayor al saldo** → 409 `EXCEEDS_BALANCE` ("Este cliente solo te debe $X").
- **Montos**: solo pesos enteros. La API exige el string canónico de dígitos (`/^(0|[1-9]\d*)$/`) y luego `parseAmount()` (positividad y `MAX_AMOUNT`). La UI es la que acepta "12.500" o "$12.500".
- **Nada se borra ni se edita**: anular = `voidedAt` + `voidReason` (3–200) + `voidedByUserId`, juntos (CHECK `*_void_pair_chk` y `*_void_reason_chk`).
- **Anular un abono**: siempre permitido (el saldo sube). **Anular un fiado**: 409 `WOULD_GO_NEGATIVE` si el saldo quedaría negativo.
- **Cliente**: no se borra; se archiva (`isActive=false`) solo con saldo 0. Archivado: no recibe fiados ni abonos (409 `CUSTOMER_ARCHIVED`) y no sale en la lista (`?archivados=1` los muestra). Se puede reactivar.
- **Permisos (D5)**: OWNER y EMPLOYEE ven clientes y saldos, crean clientes, fían y abonan. Solo OWNER edita, archiva y anula.
- **Autoría**: `createdByUserId`, `voidedByUserId` y `storeId` salen siempre de la sesión verificada; el body se ignora (hay test).

## 2. Esquema
Migración `20261112120000_sprint1_void_reason` (+ `down.sql`): columna `voidReason` en `Sale` y `Payment` y CHECK `*_void_reason_chk`
(NOT VALID, validado en la misma migración si no hay anulaciones previas; en dev había 0). Probada up→down→up en un schema aislado (7 tests).

## 3. API
| Ruta | Acción (matriz) |
|---|---|
| `GET /api/clientes` (`?q=`, `?archivados=1`), `POST /api/clientes` | `customer.read` / `customer.create` |
| `GET /api/clientes/[id]`, `PATCH /api/clientes/[id]` | `customer.read` / `customer.update` (+ `customer.archive` si trae `archived`) |
| `GET /api/clientes/[id]/movimientos` (`?cursor=`, 50 por página) | `customer.read` |
| `POST /api/fiados` · `POST /api/abonos` | `fiado.create` · `payment.create` |
| `POST /api/fiados/[id]/anular` · `POST /api/abonos/[id]/anular` | `fiado.void` · `payment.void` |

Un cliente o movimiento de otra tienda responde **404 con el mismo cuerpo que uno inexistente**.
Los fiados y abonos llevan `clientId` (UUID v4): si `(storeId, clientId)` ya existe → 200 con el movimiento existente (201 si se creó). Las respuestas incluyen el saldo resultante.

## 4. Concurrencia
Cada fiado, abono, anulación y archivado corre en **una transacción** que bloquea la fila del cliente (`SELECT … FOR UPDATE`), con `maxWait` 10 s y `timeout` 15 s
(el arranque en frío de Neon tarda ~2,2 s y el `maxWait` por defecto de 2 s fallaría la primera operación del día). Probado con peticiones realmente paralelas:
dos abonos que exceden el saldo → solo uno; anular fiado vs abono que lo cubre → solo uno; archivar vs fiado → solo uno.

## 5. Viajes a la BD por operación (sin contar la lectura de sesión, que es 1)
| Operación | Viajes |
|---|---|
| Listar clientes (con saldos y resumen de cartera) | 1 (agregación agrupada; no crece con el número de clientes) |
| Ficha del cliente | 1 |
| Movimientos | 2 en paralelo (cliente + movimientos) |
| Fiado / abono | 5 (BEGIN, bloqueo, saldo + clientId, INSERT, COMMIT) |
| Anular fiado / abono | 5 |

## 6. Decisiones tomadas sin consultar
1. Acciones nuevas en la matriz: solo `fiado.create` y `fiado.void`; ver cliente, crear, editar, archivar y los abonos reutilizan `customer.*` y `payment.*`, que ya existían con la política pedida.
2. `PATCH /api/clientes/[id]` usa `customer.update` y, si trae `archived`, exige además `customer.archive`.
3. Se puede **reactivar** un cliente archivado (no estaba pedido).
4. 201 al crear y 200 en la repetición por `clientId`.
5. La lista y el historial usan SQL crudo en `lib/fiados.ts` (con `storeId` en cada `WHERE`), no `storeDb`, porque necesitan agregaciones y transacciones con bloqueo.
6. `normalizePhone` pasó a `lib/phone.ts` (sin dependencias de Node) para poder usarlo en validadores del navegador; `lib/auth.ts` lo re-exporta.
7. En `app/(app)/hoy/page.tsx` solo se cambió un `<a href="/fiados">` por `<Link>`: el lint lo exigía al existir ahora rutas anidadas en `/fiados`. No hay cambio visual.
8. `docs/DEUDA_SEGURIDAD.md` ya existía (deuda de dependencias): se conservó y las secciones nuevas se agregaron al final.

## 7. Qué NO se verificó
- **Nada visual en un navegador** (no hay navegador disponible en esta sesión). Se verificó que las páginas renderizan en el servidor con datos reales (HTML con textos y enlaces esperados), pero **no** el aspecto, el tamaño real de los botones a 320 px, el foco visible, ni el comportamiento de las hojas (BottomSheet, atajos, confirmación de monto grande, Anular) en un dispositivo.
- La hidratación de los componentes de cliente y los toques reales (≤ 3 desde la ficha) solo se razonaron desde el código.
- No hay pruebas automatizadas de componentes (no hay jsdom/testing-library instalados).
