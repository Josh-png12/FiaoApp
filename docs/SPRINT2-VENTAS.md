# Sprint 2 — Ventas (diseño para aprobación)

Estado: **decisiones aprobadas; paso 1 en curso**. Las migraciones del paso 1 todavía no están aplicadas en desarrollo.
Base del diseño: `chore/tests-estables` (`11b5207`).

La numeración de sprints de este documento (3 = catálogo, 4 = cifras, 6 = offline) sigue el plan externo al repo.
`docs/04-ROADMAP.md` usa otra numeración.

---

## Decisiones aprobadas

| # | Decisión del dueño del producto |
|---|---|
| D1 | Venta mixta con el modelo C: columnas de montos en `Sale`. |
| D2 | La migración rellena las columnas nuevas de las ventas existentes. |
| D3 | El criterio "qué venta cuenta como fiado" vive en **una sola función** de `lib/ledger.ts`, usada por `lib/fiados.ts` y `/hoy`. En `/hoy` solo cambian consultas, sin cambio visual. |
| D4 | Stock derivado de movimientos; `Product.stock` sin uso. |
| D5 | Bandera `Product.trackStock` (por defecto `false`; `true` al crear con stock inicial o con el primer "Agregar stock"). Sin ella no hay advertencia. |
| D6 | Venta libre por valor, sin mezclarla con productos. |
| D7 | El abono pregunta el medio, con efectivo preseleccionado; si es transferencia, pide el canal. |
| D8 | Siempre se guarda el precio original de la línea; descuento ≤ subtotal; total > 0; solo OWNER. |
| D9 | Unidad, libra y kilo. "Vender por valor sobre un producto" es deuda de Sprint 3; mientras, venta libre. |
| D10 | Crear, editar y **archivar** productos, solo OWNER; nunca borrar. Editar no altera ventas pasadas. |
| D11 | Anular no tiene límite de antigüedad. |
| D12 | **Nunca se rechaza una venta por fecha.** Fuera de la ventana (72 h atrás, 5 min adelante) se usa la hora del servidor, se conserva la del dispositivo y se marca "fecha por revisar". |
| D13 | El EMPLOYEE ve en `/hoy` solo su actividad, sin ganancia y sin ningún total de deudas (P4): paso 1, commit aparte, con prueba. |
| D14 | Los 3 toques se cuentan desde un botón **Vender** siempre visible en la navegación: Vender → producto → Cobrar en efectivo. |
| D15 | Tope `MAX_AMOUNT` $20.000.000 y confirmación desde `SOFT_CONFIRM_AMOUNT` $1.000.000. |
| D16 | El costo es opcional en `StockEntry` y en cada `SaleItem`. Sin costo no se asume 0: la línea queda "sin costo", y la ganancia de Sprint 4 la excluye y lo avisa. |
| P1 | El EMPLOYEE **no** ve "Me deben en total" en `/hoy`; sí el saldo de cada cliente. El OWNER lo ve como hasta ahora. |
| P2 | Acción **"Agregar stock"** (solo OWNER, costo opcional, cantidad > 0) para productos existentes y reposición; activa `trackStock`. La entrada se puede anular (solo OWNER, con motivo, append-only). |
| P3 | Se abandona la ganancia estimada por margen de categoría. Las columnas quedan sin uso, como deuda; no se borran. |
| P4 | El EMPLOYEE no ve **ningún total agregado de deudas** ni ganancia: ni en `/hoy`, ni en `/fiados`, ni en `GET /api/clientes`, donde el campo **se omite**. Sí ve el saldo de cada cliente. El OWNER no cambia. |

## Conflictos

Choques entre las decisiones y el código o entre sí. Cada uno dice cómo queda en este documento.

| # | Choque | Cómo queda |
|---|---|---|
| C1 | D7 y el plan hablan de agregar una columna de medio a `Payment`, pero **`Payment.method` ya existe** (`PayMethod`, por defecto `CASH`). Nadie la escribe. | Sin cambio de schema. El paso 1 empieza a recibirla y guardarla. |
| C2 | D16 pide costo nullable en `SaleItem`: **`SaleItem.unitCost` ya lo es**, igual que `Product.unitCost` y `Sale.totalCost`. | Solo cambia `StockEntry`. |
| C3 | D16 (sin costo, se excluye) contradice `Category.defaultMarginPct`, el comentario de `Product.unitCost` ("usar margen de categoría") y la especificación, que estiman la ganancia con ese margen. | **Decidido: P3.** Se abandona el margen de categoría. `Category.defaultMarginPct` queda sin uso como deuda (§p); el comentario del schema se corrige en el paso 1. |
| C4 | D3 pide una sola función "usada por `/hoy`", pero el saldo se agrega **en SQL** y `app/` no puede usar Prisma crudo (regla de ESLint). | La función de `lib/ledger.ts` devuelve el criterio como fragmento SQL; la usa `lib/fiados.ts`, y `/hoy` obtiene sus cifras a través de `lib/`. |
| C5 | D13 dice "solo su actividad", pero `/hoy` muestra "Me deben en total", que es de la tienda. El EMPLOYEE ya ve ese total en `/fiados`. | **Decidido: P1.** El EMPLOYEE no ve la tarjeta "Me deben en total"; es una excepción a "sin cambio visual" (D3), ampliada por P4. El OWNER no nota nada. |
| C6 | D14 agrega un botón a la navegación, que **también se ve en `/hoy`**, contra "sin cambio visual" (D3). | El cambio visual es de `app/(app)/layout.tsx`, no de la página `/hoy`; se hace en el paso 3. |
| C7 | D5 dice que `trackStock` se activa "al registrar la primera entrada", pero **Sprint 2 no tiene forma de registrar entradas** a un producto existente (son de Sprint 3). | **Decidido: P2.** Sprint 2 incluye "Agregar stock" y anular una entrada (§2f, paso 2). |
| C8 | D14 (3 toques) no puede cumplirse siempre: libra y kilo piden la cantidad, y un total ≥ $1.000.000 pide confirmación (D15). | Los 3 toques aplican a un producto frecuente por unidad y bajo ese monto. |
| C9 | P1 oculta el total en `/hoy`, pero **`/fiados` muestra "Te deben en total"** al EMPLOYEE y `GET /api/clientes` devuelve ese resumen. | **Decidido: P4.** Se omite en las tres superficies (paso 1, commit 1b). |
| C10 | P2 pide un permiso nuevo, pero **`stock.write` ya existe** (solo OWNER) para entradas. | Agregar usa `stock.write`; el permiso nuevo es `stock.void`. |
| C11 | Anular "con motivo" y con autoría, pero **`StockEntry` no tiene `voidReason` ni `createdByUserId`**. | Se agregan en las migraciones del paso 1. |
| C12 | P2 exige cantidad > 0, pero crear con stock inicial 0 debe activar el inventario (D5). | Con inicial 0 no se crea entrada. La fecha desde la que se cuentan ventas va en `Product.trackStockSince`, no en la primera entrada. |

---

## 1. Lo que hay hoy (según el código)

### 1.1 Modelo
- `Sale`: `paymentType` único (`CASH`, `CREDIT`, `NEQUI`, `DAVIPLATA`), `total`, `totalCost?`, `customerId?`, `soldAt`, `createdAt`,
  `clientId`, autoría y anulación. **No existe `TRANSFER`** en `PaymentType` (sí en `PayMethod`, que usa `Payment`).
- `SaleItem`: `productId` obligatorio, `quantity Decimal(12,3)`, `unitPrice`, `unitCost?`. No guarda nombre del producto,
  precio de lista ni subtotal. Ningún código lo usa todavía.
- `Product`: `salePrice`, `unitCost?`, **`stock Decimal(12,3)` como columna**, `minStock?`. **No tiene unidad de medida.**
- `StockEntry`: entradas con `quantity`, `totalCost` y `unitCost` **obligatorios**, y anulación. Ningún código la usa.
- `Category`, `Payment` (abonos, con `method` `PayMethod`, por defecto `CASH`).
- Cantidades: `Decimal(12,3)`. Dinero: `Decimal(12,2)`; la regla de pesos enteros la impone la validación.

El stock hoy no se calcula de ninguna forma: la columna existe y `StockEntry` también, pero nada las conecta.

### 1.2 Fiado y saldo
- El fiado de Sprint 1 es una `Sale` `CREDIT` **sin items**, con `customerId`.
- Saldo = Σ `Sale.total` (`CREDIT`, no anuladas) − Σ `Payment.amount` (no anulados). Nunca se guarda.
- `lib/ledger.ts` es puro: recibe movimientos `FIADO`/`ABONO` y suma. **El criterio "qué venta es fiado" está en el SQL**
  de `lib/fiados.ts` (`BALANCE_EXPR`, `listCustomers`, `portfolioSummary`, `loadMovements`, `voidFiado`) y en `app/(app)/hoy/page.tsx`.

### 1.3 Restricciones vigentes
- `Sale_credit_requires_customer_chk`, `Sale_total_positive_chk`, `Payment_amount_positive_chk`, `SaleItem_quantity_positive_chk`.
- Autoría (`*_created_by_required_chk`), anulación en pareja (`*_void_pair_chk`) y motivo (`*_void_reason_chk`).
- FK compuestas `(xId, storeId)` en cliente, autor, anulador, venta, producto, categoría y proveedor. `clientId` único por tienda.

### 1.4 Piezas reutilizables
`route({ action })`, matriz en `lib/permissions.ts` (ya tiene `sale.create`, `sale.void`, `product.read`, `product.write`,
`stock.write`), `storeDb`, `parseJson` + zod, `parseAmount`, `dates.ts`, `AmountInput`, `BottomSheet`, `VoidSheet`, `uuidv4`,
el patrón `TX_OPTIONS` + `FOR UPDATE` + `clientId` de `lib/fiados.ts`. `app/(app)/ventas/page.tsx` es un texto fijo.

### 1.5 Hallazgos que afectan el diseño
1. **Todos los abonos quedan como efectivo**: la columna `method` existe, pero ni el validador ni la pantalla la envían.
2. **`/hoy` no distingue rol**: un EMPLOYEE ve las cifras de toda la tienda, contra lo decidido en D5.
3. **`/hoy` suma `total` según `paymentType`**: con venta mixta mostraría mal "Me deben" y "Fié hoy" (§2a).
4. `StockEntry.totalCost` obligatorio choca con "costo opcional" (§2d).
5. `registerFiado` devuelve la venta existente de un `clientId` sin comparar cliente ni monto. Se conserva ese contrato.

---

## 2. Diseño

### a) Venta mixta — Decidido: D1, D2, D3

| Opción | Cómo | A favor | En contra |
|---|---|---|---|
| A. Columnas en `Sale` + tabla de pagos | montos en la venta y además un renglón por método | admite varios canales | dos fuentes de la misma cifra |
| B. Solo tabla `SalePayment` | un renglón por método | normalizada, extensible | "total = suma" no cabe en un CHECK (pide trigger diferido); el saldo pasa a ser un JOIN |
| **C. Solo columnas en `Sale`** | `cashAmount`, `transferAmount`, `creditAmount`, `transferMethod` | **un CHECK de una fila garantiza la suma**; saldo en una tabla; un INSERT | un solo canal de transferencia por venta |

**Decidido: C.** "Mixta simple" es efectivo + transferencia + fiado. Partir una venta entre Nequi y Daviplata es raro;
si aparece, se puede migrar a B sin perder datos (cada columna se vuelve un renglón).

```
Sale.cashAmount      Decimal(12,2) NOT NULL DEFAULT 0
Sale.transferAmount  Decimal(12,2) NOT NULL DEFAULT 0
Sale.creditAmount    Decimal(12,2) NOT NULL DEFAULT 0
Sale.transferMethod  PayMethod?              -- NEQUI | DAVIPLATA | TRANSFER (banco)

CHECK cashAmount >= 0 AND transferAmount >= 0 AND creditAmount >= 0
CHECK cashAmount + transferAmount + creditAmount = total
CHECK creditAmount = 0 OR customerId IS NOT NULL
CHECK (transferAmount > 0) = (transferMethod IS NOT NULL)
CHECK transferMethod IS NULL OR transferMethod IN ('NEQUI','DAVIPLATA','TRANSFER')
```

`paymentType` se conserva como **etiqueta**, con dos valores nuevos (`TRANSFER`, `MIXED`) y un CHECK de coherencia:
`CASH`, `CREDIT`, `NEQUI`, `DAVIPLATA` y `TRANSFER` significan que el 100 % fue por ese medio; `MIXED`, que hay dos o más.
Así `CREDIT` sigue significando lo mismo que en Sprint 1. **Ningún cálculo de dinero usa `paymentType`.**
Los CHECK actuales se mantienen.

**Datos de Sprint 1. Decidido: D2.** La migración rellena solo las columnas nuevas según `paymentType` (no toca ningún valor existente):
`CREDIT → creditAmount`, `CASH → cashAmount`, `NEQUI`/`DAVIPLATA → transferAmount` + `transferMethod`.
Se descartó dejar columnas nulas con `COALESCE(creditAmount, CASE …)`: dejaba dos representaciones para siempre.

Consecuencia: con `DEFAULT 0` y el CHECK de suma, **un código que no escriba las columnas nuevas falla**. Es deliberado,
pero una rama anterior conectada a la base de desarrollo ya migrada no podrá fiar.

**Saldo.** `computeBalance` no cambia: sigue sumando movimientos `FIADO` y restando `ABONO`. Cambia lo que se le entrega:

```
saldo = SUM(Sale.creditAmount  WHERE voidedAt IS NULL)
      - SUM(Payment.amount     WHERE voidedAt IS NULL)
```

- **Una sola función (D3)**, en `lib/ledger.ts`, pura y sin Prisma. Devuelve el criterio para un alias de tabla escrito en el
  código (nunca un dato del usuario):
  ```ts
  criterioFiado() // → { monto: 'v."creditAmount"', condicion: 'v."creditAmount" > 0' }
  ```
  Devuelve SQL estático (la consulta nombra `"Sale"` como `v`). Las cinco consultas de §1.2 de `lib/fiados.ts` y las
  nuevas de `/hoy` se arman con ella. "Anulada" sigue filtrándose aparte,
  porque el historial muestra las anuladas. Ninguna otra parte del código decide qué es fiado.
- `registerFiado` escribe además `creditAmount = total`.
- En el historial del cliente, una venta mixta aparece como fiado por su parte fiada, con enlace al detalle de la venta.
- `voidFiado` queda **solo** para fiados libres puros (sin items y `creditAmount = total`). Las demás ventas se anulan desde
  su detalle; si no, se anularían efectivo y stock desde una pantalla que no los muestra.

**`/hoy`. Decidido: D3.** Solo cambian las consultas, sin cambio visual ni de significado. Se mueven a una función de
`lib/` (`resumenDeHoy(storeId, userId, role)`), porque la página no puede usar Prisma crudo:
"Vendí hoy" = Σ(`cashAmount` + `transferAmount`) (lo que hoy significa: lo no fiado), "Fié hoy" = Σ del monto de
`criterioFiado`, "Me deben" = `portfolioSummary()`.

### b) Tres cifras que no se confunden

Para un rango `[desde, hasta)` en hora de Bogotá, siempre por tienda:

| Cifra | Fórmula | Tipo |
|---|---|---|
| **Valor vendido** | Σ `Sale.total`, no anuladas, por `soldAt` | flujo del período |
| **Dinero recibido** | Σ (`cashAmount` + `transferAmount`) de ventas no anuladas por `soldAt` **+** Σ `Payment.amount` no anulados por `paidAt` | flujo del período |
| **Saldo fiado** | Σ `creditAmount` no anulado − Σ abonos no anulados, **de toda la historia** | foto a una fecha |

- **Anuladas**: no cuentan en ninguna, se hayan anulado cuando se hayan anulado. Anular hoy una venta de ayer cambia las cifras
  de ayer; el cierre de caja (sprint posterior) deberá guardar su propia foto.
- **Un abono no es una venta**: la mercancía ya se contó en "valor vendido" cuando se fió. Sumarlo duplicaría la venta.
  El abono solo mueve dinero recibido (+) y saldo fiado (−).

Ejemplo: venta de 15.000 (5.000 efectivo, 10.000 fiado) y luego abono de 4.000 → vendido 15.000, recibido 9.000, saldo 6.000.

**Decidido: D7.** El abono pregunta el medio, con **efectivo preseleccionado**; "Transferencia" pide el canal (Nequi,
Daviplata o banco). `POST /api/abonos` acepta `method` opcional: `CASH` (por defecto), `NEQUI`, `DAVIPLATA`, `TRANSFER`;
`OTHER` se rechaza. La columna ya existe (C1). Los abonos viejos siguen como efectivo, sin forma de saber si lo fueron.

### c) Venta libre por valor — Decidido: D6

**Se permite**: venta sin items, solo con el total (igual que el fiado de Sprint 1). No mueve stock, `totalCost = null`,
admite nota, cualquier medio y venta mixta.

No se mezclan en una misma venta productos y un valor libre: obligaría a `SaleItem.productId` nulo y a tratar
líneas sin costo ni stock. Quien venda algo sin catalogar registra una segunda venta libre.

El "Le fío" de la ficha sigue igual: es una venta libre 100 % fiada.

### d) Catálogo mínimo — Decidido: D10, D16

Entra: crear producto (nombre, precio, unidad; costo y stock inicial opcionales), buscar, productos frecuentes,
editar nombre, precio y costo, y **archivar** (desactivar, `isActive = false`; se puede reactivar). Nunca se borra.

También entra **"Agregar stock"** y anular una entrada (P2, §2f).

Queda para Sprint 3: categorías, fotos, conteos y ajustes, mínimos, proveedores, código de barras, carga masiva.

- Editar no altera ventas pasadas: nombre, unidad, precio y costo quedan como foto en cada línea.
- Un producto archivado no sale en la venta ni en los frecuentes, y venderlo responde 422.
- **Solo OWNER** crea, edita y archiva (`product.write` ya es así). El EMPLOYEE vende lo que hay o usa venta libre.
- Nombre repetido: aviso, no bloqueo.
- **Frecuentes**: los 8 productos activos con más líneas vendidas (no anuladas) en 30 días, completando por orden alfabético.
  Se calculan, no se guardan.
- **Orden del estante** (no cambia durante el día): los frecuentes salen solo de ventas **anteriores a hoy** (día de
  Bogotá); luego los demás por nombre; los creados hoy van al final, en el orden en que se crearon.
- Con stock inicial (0 incluido) el producto nace con `trackStock = true` y `trackStockSince = ahora`; si es mayor que 0,
  se guarda además como `StockEntry`, en la misma transacción.
- **Costo opcional (D16)**: `StockEntry.totalCost` y `unitCost` pasan a admitir `NULL`; `Product.unitCost` y
  `SaleItem.unitCost` ya lo admiten. Sin costo **nunca se guarda 0**: la línea queda "sin costo". Sprint 4 calcula la
  ganancia **por línea**, excluye las que no tienen costo (y las ventas libres) y avisa cuánto quedó por fuera.
  `Category.defaultMarginPct` no se usa (C3).

### e) Cantidades y redondeo — Decidido: D9

- `Product.unit`: `UNIDAD` | `LIBRA` | `KILO` (libra = 500 g). Se copia a `SaleItem.unit`.
- Precio por unidad en pesos enteros. Cantidad `Decimal(12,3)`, mayor que 0; en `UNIDAD` debe ser entera.
- Los gramos son solo entrada en pantalla: 250 g = 0,500 lb = 0,250 kg. No hay unidad "gramo": su precio en pesos enteros
  sería demasiado grueso.
- **Redondeo**: `subtotal = round(cantidad × precio, 0)` mitad hacia arriba (`Decimal.ROUND_HALF_UP`, explícito), por línea.
  `total = Σ subtotales − descuento` (en efectivo se resta además el redondeo de abajo). Cada subtotal se redondea una
  sola vez.

| Cantidad × precio | Exacto | Subtotal |
|---|---|---|
| 0,500 lb × 3.500 | 1.750 | 1.750 |
| 0,333 kg × 4.200 | 1.398,6 | 1.399 |
| 1,500 lb × 2.333 | 3.499,5 | 3.500 |
| dos líneas de 0,335 × 1.500 | 502,5 cada una | 503 + 503 = **1.006** (no 1.005) |
| 0,001 × 100 | 0,1 | rechazado (subtotal 0) |

Las cinco filas son pruebas unitarias. Además un CHECK `subtotal = round(quantity * "unitPrice", 0)`.

**Redondeo del efectivo (decidido)**: solo en ventas pagadas **100 % en efectivo**, y **siempre hacia abajo** al múltiplo
de $50. Nunca hacia arriba: el consumidor no paga más del precio anunciado (Circular 0007 de 2017 de la SIC, numeral
2.3.2, vueltas correctas).

| Antes de redondear | Se cobra | `roundingAmount` |
|---|---|---|
| 1.399 | 1.350 | 49 |
| 1.350 | 1.350 | 0 |
| 49 (daría $0) | 49 | 0 |
| 1.399 con una parte fiada o por transferencia | 1.399 | 0 |

- `Sale.roundingAmount` guarda **lo descontado**: entero de 0 a 49, y 0 si hay transferencia o fiado. Las líneas quedan
  exactas: `total = Σ subtotales − discountAmount − roundingAmount`. La BD rechaza negativos, centavos, 50 o más y todo
  redondeo en una venta que no sea 100 % efectivo. Las ventas existentes quedan en 0.
- **No es un descuento del dueño** (no usa `discountAmount` ni su permiso): lo calcula el servidor
  (`redondeoEfectivo` en `lib/money.ts`), así que el EMPLOYEE también cobra con redondeo.
- En venta mixta **no se redondea el total**. Si el cambio no es múltiplo de $50, la pantalla lo muestra **hacia
  arriba**, a favor del cliente. El cambio no se guarda.

**Deuda explícita para Sprint 3**: venta por valor sobre un producto ("2.000 de azúcar"). Mientras tanto se registra como
venta libre, que no descuenta stock.

### f) Inventario — Decidido: D4, D5

| | Derivado de movimientos | Columna `Product.stock` |
|---|---|---|
| Fórmula | Σ entradas − Σ vendido en ventas no anuladas | se suma y resta en cada operación |
| Anular | se revierte solo | hay que devolverlo a mano |
| Ventas simultáneas | dos INSERT, nada que se pise | incremento atómico y bloqueo por producto |
| Descuadre | imposible | posible |
| Costo de leer | una agregación | inmediato |

**Decidido: derivado (D4)**, la misma regla que el saldo. Al volumen de una tienda la agregación es barata
(índice `SaleItem(productId)`); si un día pesa, se agrega una columna recalculable. `Product.stock` queda **sin uso**
(no se borra) y se documenta en el schema.

- **Decidido: D5.** `Product.trackStock Boolean NOT NULL DEFAULT false` y `Product.trackStockSince DateTime?`, con CHECK
  `trackStock = (trackStockSince IS NOT NULL)`. No se infiere de que haya o no entradas. Con `trackStock = false`:
  `stock = null` en la API y ninguna advertencia.
- Con `trackStock`: `stock = Σ entradas no anuladas − Σ cantidades vendidas` en ventas no anuladas con
  `soldAt >= trackStockSince`. La fecha es fija: anular una entrada no la mueve.

**Cómo usa el cálculo `trackStockSince`** (es el corte; no hay columna de stock que actualizar):

```
stock = SUM(StockEntry.quantity  del producto, voidedAt IS NULL)
      - SUM(SaleItem.quantity    del producto, de ventas con voidedAt IS NULL y soldAt >= trackStockSince)
```

| Caso con ventas anteriores a la activación | Efecto en el stock |
|---|---|
| Producto con ventas previas que se activa | no descuentan; arranca en lo que se diga que hay ahora |
| Anular después una venta anterior | ninguno: nunca se había descontado |
| Venta que llega tarde con `soldAt` anterior al corte (D12) | no descuenta: se entiende que el conteo ya la reflejaba |
| Celular con la hora atrasada, dentro de las 72 h | una venta hecha **después** del conteo puede quedar antes del corte y no descontar (riesgo aceptado) |

El historial, el dinero y el fiado de esas ventas no cambian: `trackStockSince` solo afecta al stock.

**Agregar stock (Decidido: P2)**, solo OWNER:
- `quantity > 0` (entera en `UNIDAD`), `totalCost` opcional (lo que costó el lote; `unitCost = totalCost / quantity`,
  4 decimales). Sin costo, ambos `NULL`.
- En una transacción que bloquea el producto: crea la `StockEntry` (con `createdByUserId` y `clientId`); si
  `trackStock` era `false`, lo activa con `trackStockSince = ahora`; si trae costo, actualiza `Product.unitCost`.
  Sin costo se conserva el que tenía. Las ventas ya hechas no cambian.
- Al activar, las ventas anteriores no se descuentan: la pantalla pregunta **"¿Cuánto tienes ahora?"**. Si ya llevaba
  inventario, pregunta **"¿Cuánto llegó?"**.
- **Anular una entrada**: motivo de 3 a 200, `voidedAt` + `voidedByUserId` + `voidReason`; nada se edita ni se borra.
  El stock baja solo y puede quedar negativo. `trackStock` sigue activo. `Product.unitCost` no se recalcula: la pantalla
  pide revisarlo. Segunda anulación: 409 `ALREADY_VOIDED`.
- **Nunca se bloquea** una venta. La advertencia aparece en la línea al agregarla ("Quedan 2, vas a vender 3") y la
  respuesta de crear venta devuelve `warnings` con los que quedaron en negativo.
- Con ventas simultáneas la advertencia previa puede estar desactualizada; la de la respuesta es la buena.

### g) Precio, descuento y vuelto — Decidido: D8

- `SaleItem` guarda `productName`, `unit`, `listPrice` (el del producto), `unitPrice` (el cobrado), `unitCost`, `subtotal`.
- `Sale.discountAmount` (pesos enteros, por defecto 0): rebaja sobre el total. `total = Σ subtotales − discountAmount`.
- **Solo OWNER** manda un `unitPrice` distinto del de lista o un descuento; un EMPLOYEE recibe 403. El servidor lo compara
  contra el producto (contrato en §2l): no confía en la pantalla.
- `listPrice` (precio original) **se guarda siempre**, haya cambio o no.
- Límites: precio > 0, `0 ≤ descuento ≤ Σ subtotales` y total > 0 (juntas, el descuento no puede igualar al subtotal),
  total ≤ `MAX_AMOUNT` (D15). Sin tope porcentual; la pantalla pide confirmar
  si se rebaja más del 30 %. Se permite subir el precio. No hay descuento en venta libre.
- `totalCost` = Σ costo × cantidad **solo si todas las líneas tienen costo**; si no, `null`. No se muestra una ganancia parcial.
- **Vuelto**: en efectivo se **guarda primero** y el cambio se calcula después (`DISENO-VISUAL.md` §6). Si no es
  múltiplo de $50 se muestra hacia arriba, a favor del cliente. **No se guarda**. `cashAmount` es lo que quedó pagando la venta, no el billete recibido.

### h) Anulación — Decidido: D11

Solo OWNER, motivo obligatorio. Anular es poner `voidedAt`, `voidedByUserId` y `voidReason`; nada más cambia.

- **Stock**: vuelve solo (derivado).
- **Dinero recibido**: la venta deja de contar. La app no mueve plata: la pantalla dice "Recuerda devolver $5.000".
- **Fiado**: si `creditAmount > 0` se bloquea al cliente y, si `saldo − creditAmount < 0`, 409 `WOULD_GO_NEGATIVE` con el
  mensaje de Sprint 1.
- **Venta con abonos**: los abonos van contra el saldo general, no contra una venta, así que solo importa el saldo.
  Rosa: fiado 10.000, abonó 6.000, debe 4.000 → anular dejaría −6.000 → bloqueado; primero se anulan los abonos.
  Si además debiera otros 8.000 (saldo 12.000), se permite y queda debiendo 2.000.
- Segunda anulación: 409 `ALREADY_VOIDED`. No hay anulación parcial ni "des-anular".
- **Decidido: D11.** Sin límite de antigüedad.

### i) Atomicidad, idempotencia y viajes

Una transacción (`maxWait` 10 s, `timeout` 15 s): venta, líneas y, al crear producto, su entrada de stock.
Con fiado: `SELECT … FOR UPDATE` del cliente **antes** de leer el saldo. Cliente archivado: 409 solo si hay parte fiada.
`clientId` ya existente → **200** con la venta existente; nueva → 201. La carrera se resuelve con el índice único
(P2002 → releer), como en Sprint 1. Fiados y ventas comparten ese espacio de `clientId`.

Orden al crear: BEGIN → bloqueo del cliente (si hay fiado) → una lectura (clientId, productos, stock, saldo) → INSERT venta
→ INSERT líneas en un solo lote → COMMIT.

| Operación | Viajes (sin la sesión, que es 1) | Aprox. a 80 ms |
|---|---|---|
| Listar ventas (con resumen de líneas) | 1 | 80 ms |
| Detalle | 1 | 80 ms |
| Crear contado, con productos | 5 | 400 ms |
| Crear con fiado, con productos | 6 | 480 ms |
| Crear venta libre | 4 (5 con fiado) | 320–400 ms |
| Anular (sin / con fiado) | 4 / 5 | 320–400 ms |
| Productos (lista con stock y frecuentes) | 1 | 80 ms |

Son presupuestos; las pruebas cuentan las consultas, como en `fiados.int.test.ts`. Una venta de contado que además
anota el cliente suma 1 (lo comprueba y lo bloquea).

### j) Fecha de la venta y preparación para offline — Decidido: D12

El offline (Sprint 6) no se implementa, pero la regla de fecha sí, para que la API ya la cumpla.

| Columna en `Sale` | Contenido |
|---|---|
| `soldAt` (existe) | **fecha efectiva**: la que usan cifras, stock e historial |
| `createdAt` (existe) | cuándo la recibió el servidor |
| `occurredAtDevice DateTime?` (nueva) | la hora que declaró el dispositivo, tal cual, si es una fecha legible |
| `dateNeedsReview Boolean NOT NULL DEFAULT false` (nueva) | marca "fecha por revisar" |

La API acepta `occurredAt` opcional (ISO 8601). Con `ahora` = hora del servidor:

| `occurredAt` | `soldAt` | `occurredAtDevice` | `dateNeedsReview` |
|---|---|---|---|
| ausente | ahora | null | false |
| entre ahora − 72 h y ahora + 5 min (bordes incluidos) | `occurredAt` | `occurredAt` | false |
| más viejo, o más de 5 min en el futuro | ahora | `occurredAt` | **true** |
| ilegible | ahora | null | **true** |

**La venta nunca se rechaza por la fecha**: el campo no produce 400. La regla es una función pura
(`fechaEfectiva(occurredAt, ahora)`). El historial y el detalle muestran "Fecha por revisar" con la hora declarada.
En Sprint 2 la pantalla no envía `occurredAt`.

- **Prueba**: unitaria de la tabla completa, con los bordes (72 h exactas, 72 h y 1 s, +5 min, +5 min y 1 s); integración:
  una venta con fecha de hace 10 días responde 201, queda con `soldAt` de hoy, la hora declarada intacta y la marca puesta.
- **Riesgo aceptado**: dentro de la ventana, quien llame a la API puede fechar una venta hasta 72 h atrás y mover las
  cifras de esos días. La fecha del cliente nunca es un control de seguridad (§6.4 de `R2-AUTENTICACION.md`).
- **Carga autosuficiente** (para Sprint 6): `clientId`, líneas, descuento, montos por medio, `customerId`, `total`, `occurredAt`.
- **Pendiente de Sprint 6**: una venta offline con un precio que ya cambió respondería `PRICE_CHANGED`. Habrá que aceptarla
  y marcarla para revisión; no hay historial de precios.

### k) Permisos

| Acción | OWNER | EMPLOYEE | Nota |
|---|---|---|---|
| `sale.read` (nueva) | todas | **solo las suyas** | una ajena responde 404 |
| `sale.create` | sí | sí | si hay fiado exige además `fiado.create` |
| `sale.void` | sí | no | |
| `sale.price.override` (nueva) | sí | no | |
| `sale.discount` (nueva) | sí | no | |
| `product.read` | sí | sí | **sin costo** para EMPLOYEE |
| `product.write` | sí | no | crear, editar, archivar |
| `stock.write` | sí | no | ya existe: stock inicial, agregar stock y ver entradas |
| `stock.void` (nueva) | sí | no | anular una entrada |
| `stats.profit.read` | sí | no | gobierna `unitCost` y `totalCost` en las respuestas |
| `debt.summary.read` (nueva) | sí | no | total de deudas y número de deudores (P4) |

Costo y ganancia se **omiten en el servidor**, no solo en la pantalla.

### l) API

Todo con `route()`, errores `{ error, code }`, montos como cadena de dígitos, cantidades como cadena decimal con punto
(máx. 3 decimales). `storeId` y autor salen de la sesión.

**`POST /api/ventas`** (`sale.create`)
```json
{
  "clientId": "uuid-v4",
  "items": [{ "productId": "…", "quantity": "0.5", "listPrice": "3500", "unitPrice": "3500" }],
  "amount": "15000",
  "discount": "0",
  "cash": "5000",
  "transfer": "0",
  "transferMethod": null,
  "credit": "10000",
  "customerId": "…",
  "note": null,
  "occurredAt": "2026-12-26T10:15:00-05:00"
}
```
- `amount` es el valor **antes** del redondeo del efectivo (`Σ subtotales − descuento`) y `cash + transfer + credit`
  suman `amount`. Con `items` debe coincidir con el calculado. Si la venta es 100 % efectivo, el servidor redondea y
  guarda `cashAmount = total`; la respuesta trae el `total` cobrado y `roundingAmount`.
- `occurredAt` es opcional y nunca causa rechazo (§2j).
- `cash`, `transfer`, `credit` y `discount` ausentes o `"0"` valen 0; si son mayores que 0 pasan por `parseAmount()`.
- `listPrice` es el precio del producto que mostró la pantalla; `unitPrice`, el que se cobra.
  Si `listPrice` ya no es el del producto → 409 `PRICE_CHANGED` para cualquier rol (así una pantalla vieja no se convierte
  en un cambio de precio). Si `unitPrice` difiere de `listPrice`, es un cambio deliberado: solo OWNER.
- Respuesta 201/200: `{ ok, created, sale, balance?, warnings: [{ productId, name, stock }] }`.
- `items` ausente = venta por valor; `[]` = 400; máximo 100 líneas; un producto puede repetirse.
- **El `clientId` se mira primero**: si ya existe, 200 con esa venta aunque el precio haya cambiado o el producto o el
  cliente estén archivados.
- `PRICE_CHANGED` trae además `products: [{ id, name, salePrice }]`. `transferMethod` sin `transfer` (o al revés): 400.
- `customerId` sin fiado es opcional: se guarda (sirve al filtro `cliente`) y puede ser un cliente archivado.
- Bloqueos: cliente (`FOR UPDATE` si hay fiado) y luego productos por id (`FOR SHARE`); `soldAt` se toma después, con el
  mismo reloj (el del servidor) que `trackStockSince`.

**`GET /api/ventas`** (`sale.read`): `?cursor=&desde=YYYY-MM-DD&hasta=YYYY-MM-DD&medio=efectivo|transferencia|fiado&cliente=id`.
30 por página, de la más reciente a la más vieja, con cursor por `(soldAt, id)` resuelto en SQL.
`medio` significa "tiene algo de ese medio", así que una mixta sale en varios. Las anuladas salen marcadas.

**`GET /api/ventas/[id]`** (`sale.read`): venta, líneas, montos, cliente, autor, anulación y la marca de fecha.

**`POST /api/abonos`** (`payment.create`): suma `method` opcional (§2b).

**`POST /api/ventas/[id]/anular`** (`sale.void`): `{ "reason": "…" }` → `{ ok, balance? }`.

**`GET /api/productos`** (`product.read`): `?q=&cursor=` (30 por página, por nombre) o `?frecuentes=1`; `?archivados=1` solo con
`product.write` → `{ products: [{ id, name, unit, salePrice, iconKey, isActive, stock|null, unitCost? }], nextCursor }`.
`unitCost` solo viaja con `stats.profit.read`.
**`POST /api/productos`** (`product.write`): `{ clientId, name, salePrice, unit, iconKey?, unitCost?, initialStock? }`.
**`PATCH /api/productos/[id]`** (`product.write`): `name`, `salePrice`, `unitCost`, `iconKey`, `archived`. No hay `DELETE`.
`unit` solo se cambia si el producto **no tiene ventas ni entradas** (anuladas incluidas); si no, 409 `UNIT_LOCKED`.
Crear y editar responden `{ ok, product, warnings }` (`DUPLICATE_NAME` avisa, no bloquea). Cantidad máxima por
movimiento: 100.000.

**`POST /api/productos/[id]/stock`** (`stock.write`): `{ clientId, quantity, totalCost? }` → 201
`{ ok, created, entry, stock }`; el mismo `clientId` → 200 con la existente. Producto archivado: 422.
**`GET /api/productos/[id]/stock`** (`stock.write`): entradas del producto, anuladas marcadas, 30 por página con cursor.
**`POST /api/stock/[id]/anular`** (`stock.void`): `{ "reason": "…" }` → `{ ok, stock }`. De otra tienda o inexistente: 404.

Viajes (sin la sesión): agregar 5 (6 si activa el inventario o trae costo), ver entradas 1, anular 2.

| Código | HTTP | Cuándo |
|---|---|---|
| `INVALID_AMOUNT`, `NOT_POSITIVE_AMOUNT`, `TOO_LARGE_AMOUNT`, `INVALID_QUANTITY`, `INVALID_CURSOR` | 400 | formato o rango |
| `PAYMENT_MISMATCH` | 400 | los medios no suman el total |
| `CUSTOMER_REQUIRED` | 400 | hay fiado sin cliente |
| `FORBIDDEN` | 403 | rol sin permiso (precio, descuento, producto) |
| `NOT_FOUND` | 404 | no existe, es de otra tienda o no es del EMPLOYEE |
| `TOTAL_MISMATCH`, `PRICE_CHANGED` | 409 | el total o el precio ya no coinciden |
| `CUSTOMER_ARCHIVED`, `WOULD_GO_NEGATIVE`, `ALREADY_VOIDED` | 409 | como en Sprint 1 |
| `RELATED_ENTITY_NOT_FOUND` | 422 | producto o cliente inexistente, ajeno o desactivado |

### m) Pantallas (desde 320 px, botones ≥ 48 px)

El aspecto lo define `docs/DISENO-VISUAL.md`; aquí quedan el contenido y el comportamiento.

**Navegación (D14)**: la barra inferior gana un botón destacado **Vender**, visible en todas las pantallas para ambos roles,
que abre `/ventas/nueva`. Cuatro columnas caben en 320 px (80 px cada una).
```
[🏠 Hoy] [📒 Fiados] [ ＋ VENDER ] [💵 Ventas]
```
El enlace "Anotar venta" de `/hoy` abre `/ventas/nueva` (mientras el historial no exista); es el único cambio de esa página.

**`/ventas` — historial**
```
Ventas
[Hoy] [Ayer] [7 días]  [Todo]
──────────────────────────────
3:45 p. m.            $15.000
Arroz, huevos…  Mixto · Rosa
──────────────────────────────
2:10 p. m.     ~~$4.000~~  ANULADA
──────────────────────────────
1:05 p. m.             $2.000
Venta por valor  ⚠ Fecha por revisar
[ Ver más ]
```
- Vacío: "Todavía no has anotado ventas. Toca Vender". Carga: filas grises. Error: "No pudimos cargar tus ventas" + Reintentar.

**`/ventas/nueva`**
```
← Nueva venta
[ Buscar producto…          ]
Los que más vendes
[Huevo  $700 ] [Arroz lb $2.200]
[Gaseosa     ] [Pan           ]
[ Vender por valor ]  [＋ Producto] (dueño)
──────────────────────────────
2 × Huevo      $1.400  [−][＋]
0,5 lb Queso   $3.500
 ⚠ Quedan 0, vas a vender 0,5
[ 💵 Cobrar en efectivo $4.900 ]  ← guarda
[ Fiar ]  [ Transferencia ]            (3b)
```
- Tocar un producto `UNIDAD` suma 1. `LIBRA`/`KILO` abre una hoja con ¼, ½, 1 y otra cantidad.
- Dueño: tocar la línea permite cambiar el precio; enlace "Hacer descuento".
- Vacío: "Aún no tienes productos. Vende por valor o crea el primero". Carga: tarjetas grises. Error: la venta por valor
  sigue disponible. Los dos botones de cobro quedan fijos encima de la navegación y solo se activan con total > 0.

**Fiar y Transferencia** son botones directos bajo "Cobrar en efectivo" (`DISENO-VISUAL.md` §6, paso 3b); el boceto
siguiente dice qué piden.
```
Total $4.900
[ 📲 Nequi ] [ Daviplata ] [ Banco ]   ← guardan
[ 📒 Fiado ]           ← pide cliente y guarda
  Pagó una parte y quedó debiendo ›
```
- **Parte fiada**: "¿Cuánto pagó ya?" + medio + cliente; muestra "Queda debiendo $X".
- Si total ≥ `SOFT_CONFIRM_AMOUNT`: "¿Seguro? Es una suma grande" (un toque más).
- Mientras guarda, la hoja se bloquea; el `clientId` se reutiliza al reintentar. Error visible sin perder la venta.

**Toques (D14)**: **Vender** (1) → producto frecuente (2) → **Cobrar en efectivo** (3). Vale para productos por unidad y
totales bajo `SOFT_CONFIRM_AMOUNT` (C8). Al guardar aparece "Venta anotada" con
"¿Con cuánto pagó?" (opcional) y **Listo**, que deja lista la siguiente.

**Abono (D7)**: la hoja "Abonó" suma `[ Efectivo ✓ ] [ Transferencia ]`; con transferencia, `[ Nequi ] [ Daviplata ] [ Banco ]`.
Con efectivo no añade toques.

**Mis productos** (solo OWNER, `/productos`, se llega desde "Nueva venta"; paso 4)
```
← Mis productos            [ ＋ Producto ]
Huevo      $700     Quedan 24   [ Agregar stock ]
Queso lb   $7.000   Sin control [ Agregar stock ]
```
Tocar el producto: editar, archivar y ver sus entradas, cada una con **Anular** (reutiliza `VoidSheet`).

**`/ventas/[id]` — detalle**
```
← Venta            (ANULADA: motivo, quién, cuándo)
$15.000 · hoy 3:45 p. m. · la anotó Ana
2 × Huevo $700            $1.400
…
Descuento                 −$500
Efectivo $5.000 · Fiado $10.000 (Rosa ›)
[ Anular venta ]  (dueño)
```
- No existe / ajena: "No encontramos esa venta". Carga y error como arriba. Anular abre `VoidSheet` y recuerda cuánto devolver.

- Con `dateNeedsReview`: "Fecha por revisar: el celular decía 12 dic, 9:00 a. m.".

**Cómo alimenta `/hoy` (Sprint 4)**: con las columnas de §2a, las tres cifras de §2b salen con una agregación por rango.
Sprint 4 decide cuál se llama "Vendí hoy". **Decidido: D13.** Para el EMPLOYEE, "Vendí", "Fié" y "Me abonaron" se filtran por
`createdByUserId`, y no existe la tarjeta "Me deben en total" (P1). `/hoy` no muestra ganancia.

**Totales de deuda (P4)**: con `debt.summary.read` como única regla,
- `/hoy` y `/fiados` no dibujan la tarjeta del total para el EMPLOYEE; los saldos por cliente siguen en la lista y la ficha.
- `GET /api/clientes` **omite** `summary` (no lo manda en cero ni en `null`), también cuando la búsqueda no tiene resultados.
- El servidor ni siquiera lo calcula: `listCustomers` recibe si debe incluirlo.

Con los saldos individuales a la vista, el empleado podría sumarlos a mano; es consecuencia aceptada de la decisión.

### n) Migración

Dos migraciones, porque un valor de enum añadido no puede usarse hasta que su transacción se confirme.

1. `sprint2_ventas_enums`: `ALTER TYPE "PaymentType" ADD VALUE 'TRANSFER'` y `'MIXED'`; `CREATE TYPE "ProductUnit"`.
2. `sprint2_ventas`:
   - `Sale`: tres montos, `transferMethod`, `discountAmount`, `roundingAmount` (§2e); relleno (§2a); CHECK nuevos.
   - `Sale`: `occurredAtDevice`, `dateNeedsReview` (§2j).
   - `SaleItem`: `productName`, `unit`, `listPrice`, `subtotal` (`NOT NULL`; la tabla debe estar vacía, se comprueba antes).
   - `Product`: `iconKey` (texto, opcional; el dibujo), `unit` (por defecto `UNIDAD`), `trackStock` (por defecto `false`) y `trackStockSince` (la migración
     activa ambos en los productos que ya tengan entradas, con la fecha de la primera), CHECK `salePrice > 0`, `unitCost >= 0`.
   - `StockEntry`: `totalCost` y `unitCost` admiten `NULL` (D16); CHECK de cantidad (abajo) y
     `(totalCost IS NULL) = (unitCost IS NULL)`.
   - `StockEntry`: nuevas `createdByUserId` (FK compuesta `(createdByUserId, storeId)`) y `voidReason`. `voidedAt`,
     `voidedByUserId`, su FK compuesta y `StockEntry_void_pair_chk` **ya existen**. Se agregan
     `StockEntry_void_reason_chk` (igual que en `Sale`: con `voidedAt`, motivo de 3 a 200; sin él, nulo), que con el
     anterior hace que los tres vayan juntos, y `StockEntry_created_by_required_chk`. Cantidad: `quantity > 0` (C11, C12).
   - `Payment`: nada (C1).
   - Comentarios de `Product.stock`, `Product.unitCost` y `Category.defaultMarginPct` en el schema.

No borra ni reescribe datos existentes.

**`down.sql`** (manual y con aprobación). **Aborta** si hay datos que no caben atrás: ventas `MIXED` o `TRANSFER`, con
descuento, con líneas, con hora de dispositivo o fecha por revisar, productos en libra o kilo, o entradas sin costo
(restaurar `NOT NULL` nunca se hace rellenando 0). También aborta si hay productos con `trackStock` o entradas con autor o motivo. Si pasa: quita CHECK y columnas, restaura `NOT NULL`. PostgreSQL no permite
quitar un valor de un enum: hay que recrear `PaymentType` (soltando y recreando lo que dependa de la columna). Borra los dos
registros de `_prisma_migrations`.

**Protocolo en desarrollo** (como R1 y R2):
1. Parar si `DATABASE_URL` existe en el entorno; puerto 3000 libre.
2. URL directa del `.env` (sin `-pooler`), host `ep-soft-flower`, pasada solo al comando; nunca impresa.
3. `migrate status`: solo las dos nuevas pendientes.
4. Chequeo de solo lectura: ventas por `paymentType`; `CREDIT` sin cliente (0); anuladas sin motivo (0);
   filas en `SaleItem`, `StockEntry`, `Product`; `Product.stock <> 0`; precios ≤ 0; cantidades ≤ 0 en `StockEntry`; entradas sin autor (0).
5. Conteos, huellas y saldo por cliente **antes**.
6. Solo `migrate deploy`. Nunca `db push`, `migrate dev` ni `reset`.
7. Repetir conteos y saldos: deben ser idénticos. Verificar `pg_constraint`.

Antes de dev: **up → down → up** en un schema aislado de pruebas, con datos tipo Sprint 1.

**Pruebas existentes que habrá que ajustar**: `seedStore` y otras crean `Sale` sin montos (y las que creen `SaleItem`,
sin las columnas nuevas); y `r2-migration.int.test.ts`
compara contra `public` filtrando a mano las migraciones posteriores (por `voidReason`), así que hay que generalizar ese filtro.

### o) Pruebas

Unitarias: `criterioFiado` · `fechaEfectiva` (§2j) · redondeo (tabla de §2e) · suma de medios · `paymentType` derivado de los montos · saldo con ventas mixtas y
anuladas · las tres cifras con el ejemplo de §2b · límites de día en Bogotá (23:59 / 00:00) · matriz de permisos ·
validadores (cantidad entera en `UNIDAD`, subtotal 0, descuento > subtotal, total 0).

Integración (sesiones sintéticas con `signToken` + `route()`, como `session` y `fiados`):
- Aislamiento: producto, cliente y venta de otra tienda → mismo cuerpo que inexistente; FK de `SaleItem` cruzada.
- Idempotencia: mismo `clientId` dos veces y en paralelo → una venta, stock bajado una vez.
- Concurrencia: venta fiada vs abono, vs archivar y vs anulación; dos anulaciones → una gana.
- Stock: negativo permitido con `warnings`; anular lo devuelve; `trackStock = false` no advierte aunque venda de más;
  stock inicial 0 sí advierte; dos ventas simultáneas.
- Costo (D16): producto y entrada sin costo se guardan con `NULL`, no 0; la línea y `totalCost` quedan `NULL`; cambiar el
  costo del producto no altera líneas pasadas; el CHECK rechaza una entrada con solo uno de los dos costos.
- Fecha (§2j): nunca 400 ni rechazo; columnas y marca según la tabla.
- Abono: sin `method` queda `CASH`; cada canal se guarda; `OTHER` se rechaza.
- `/hoy`: el EMPLOYEE ve solo lo suyo (D13).
- Archivar: no se vende ni sale en frecuentes; no existe `DELETE`.
- Agregar stock: activa `trackStock` una sola vez (dos a la vez incluidas); ventas anteriores no descuentan; con y sin
  costo; cantidad 0 o negativa rechazada; mismo `clientId` no duplica.
- Anular entrada: baja el stock (puede quedar negativo); motivo obligatorio; segunda vez 409; no cambia ventas ni
  `trackStockSince`; EMPLOYEE 403; de otra tienda 404.
- Totales de deuda (P4), con OWNER y EMPLOYEE de dos tiendas, en `/hoy` (`resumenDeHoy`), `/fiados` (su carga de datos)
  y `GET /api/clientes` (con y sin resultados): el EMPLOYEE no recibe la clave; el OWNER recibe solo lo de su tienda.
- Anulación con abonos: bloqueada y permitida (los dos casos de §2h).
- EMPLOYEE: sin precio, descuento, producto ni anulación; solo ve lo suyo; ninguna respuesta trae costo.
- CHECK de la BD con inserciones directas que los violen. Migración up/down/up y aborto del down (incluido: con una entrada sin costo aborta sin
  cambiar nada).
- Atomicidad: si falla una línea no queda venta. Conteo de viajes por operación.
- Origin ausente o ajeno → 403; `route-coverage.test.ts` cubre las rutas nuevas.

### p) Riesgos y deuda (fuera de este sprint)

| Fuera | Por qué |
|---|---|
| Devoluciones parciales, editar una venta | se anula y se rehace; una devolución es otro movimiento |
| Cierre de caja | sprint posterior; aquí solo se guardan los datos |
| Recibo impreso o por WhatsApp | no afecta el registro |
| Offline, `/api/sync` | Sprint 6 |
| Varios canales de transferencia en una venta | D1 |
| **Deuda Sprint 3**: venta por valor sobre un producto ("2.000 de azúcar") | D9 |
| Gramos como unidad | §2e |
| Proveedor en la entrada, ajustes y conteos | Sprint 3 |
| **Deuda (P3)**: `Category.defaultMarginPct` y `Product.stock` sin uso | no se borran |
| Categorías, entradas, ajustes, conteos | Sprint 3 |

Riesgos: (1) sin ajustes hasta Sprint 3, un stock mal contado solo se corrige hacia abajo anulando la entrada
correspondiente, o hacia arriba agregando otra;
(2) ramas anteriores no podrán fiar contra la base ya migrada; (3) nada se ha probado en un celular real (igual que Sprint 1);
(4) cobrar en efectivo guarda sin paso de confirmación (D14) y un EMPLOYEE no puede anular: un toque de más lo
corrige el dueño; (5) una venta con fecha declarada dentro de 72 h cambia cifras de días anteriores (§2j).

**Decidido: D15.** `MAX_AMOUNT` $20.000.000 y `SOFT_CONFIRM_AMOUNT` $1.000.000 quedan confirmados; el paso 1 quita el
comentario de "provisionales" en `lib/money.ts`.

---

## 3. Plan de implementación

Orden estricto 1 → 6, en la rama `feat/sprint2-ventas` (desde la de este diseño). En cada commit: `typecheck`, `lint`, `test`
y `build` en verde; al cerrar cada paso, `test:integration` completa. Sin push.

### Paso 1 — Esquema, criterio de fiado y `/hoy`
Dos commits.
- **1a**: las dos migraciones y `down.sql` (montos, `roundingAmount`, `trackStock` y `trackStockSince`, `iconKey`, costo nullable,
  autor y motivo en `StockEntry`, `occurredAtDevice`, `dateNeedsReview`);
  `criterioFiado` en `lib/ledger.ts`; `lib/fiados.ts` y `resumenDeHoy` lo usan; `registerFiado` escribe `creditAmount`;
  `POST /api/abonos` recibe y guarda `method` (sin migración); `stock.void` (solo OWNER) en la matriz y en
  `permissions.test.ts` (`stock.write` ya es solo OWNER); `storeDb.stockEntry.void` pasa a recibir el motivo; ajustar
  pruebas existentes (las que crean `StockEntry` sin autor o anulada sin motivo).
- **1b (commit aparte)**: permiso `debt.summary.read`; `/hoy` del EMPLOYEE solo con su actividad; total de deudas omitido
  en `/hoy`, `/fiados` y `GET /api/clientes`, con sus pruebas.
- **Acepta si**: up → down → up pasa y el down aborta cuando debe; en dev, conteos y saldo por cliente idénticos antes y
  después; Sprint 1 en verde; el OWNER ve `/hoy` igual y, con datos solo de Sprint 1, con las mismas cifras.
  **De 1b**: el EMPLOYEE ve en `/hoy` solo lo que él registró y **ningún total de deudas** en las tres superficies (el API
  omite la clave y el servidor no la calcula); sigue viendo el saldo de cada cliente; el OWNER no cambia.
- **Pruebas**: `criterioFiado`; una venta mixta insertada a mano suma solo su parte fiada en ficha, lista, cartera y `/hoy`;
  entrada sin costo aceptada con `NULL`; CHECK nuevos (incluidos autor, motivo y cantidad > 0, y FK cruzada de autor);
  matriz con `stock.void`; abono con y sin `method`; las tres superficies con ambos roles y dos tiendas. La cobertura de
  rutas no cambia hasta que existan rutas nuevas (paso 2).
- **Se puede probar**: fiar, abonar y anular como siempre. La vista del empleado solo se prueba con las pruebas automáticas: todavía no hay inicio de sesión de empleado.
- **Prompt**: «Implementa el paso 1 de docs/SPRINT2-VENTAS.md en dos commits (1a y 1b). No apliques a dev sin mostrarme el
  chequeo previo. Sin push.»

### Paso 2 — Lógica y rutas (dos sesiones)
**No cabe con holgura en una sesión** (dos módulos, unas diez rutas y sus pruebas, con una integración que ya tarda 11 min).
Se parte en dos, cada una con su commit:

**2a — Catálogo y stock**: `lib/productos.ts`, validadores, crear, editar, archivar, listar, agregar stock,
ver entradas y anular entrada.
- **Acepta si**: se crea un producto con y sin stock y costo; "Agregar stock" activa `trackStock` y repone; anular una
  entrada exige motivo, es solo del OWNER y no borra nada; sin costo nunca hay 0; el EMPLOYEE no recibe costos.
- **Pruebas**: las de stock, costo, archivar, permisos, aislamiento, idempotencia y Origin de §2o.
- **Prompt**: «Implementa el paso 2a de docs/SPRINT2-VENTAS.md. Sin UI.»

**2b — Ventas**: funciones puras (redondeo, totales, medios, `paymentType`, `fechaEfectiva`), `lib/ventas.ts`, permisos y
rutas de venta.
- **Acepta si**: crear, anular y listar cumplen §2; ninguna venta se rechaza por fecha; vender descuenta el stock y
  anular lo devuelve; el conteo de viajes cumple §2i.
- **Pruebas**: creación (libre, con productos, mixta), idempotencia, concurrencia, stock con y sin `trackStock`, fecha,
  anulación con abonos, permisos, aislamiento y cobertura de `route()`.
- **Prompt**: «Implementa el paso 2b de docs/SPRINT2-VENTAS.md. Primero las funciones puras con sus pruebas. Sin UI.»

**Se puede probar** al cerrar el paso: crear productos, reponer y vender por API.

### Paso 3 — Vender y abonar
Incluye las fuentes, los colores, las formas de empaque y los dibujos de `DISENO-VISUAL.md` §7. Por su tamaño se parte en
base visual, y luego pantallas (3a, 3b y 3c).
Botón **Vender** en la navegación, `/ventas/nueva`, cobro en efectivo y "Otra forma de pago", venta libre, crear producto
rápido, frecuentes, advertencias, confirmación de monto grande y medio en la hoja de abono.
- **Acepta si**: Vender → producto → Cobrar en efectivo guarda en 3 toques (C8); las cuatro formas de cobro funcionan;
  el abono en efectivo no suma toques; nada se tapa con la navegación a 320 px; lo revisas tú en un celular.
- **Pruebas**: las de funciones puras de la pantalla (totales, vuelto, gramos a libra/kilo); guion manual de toques.
- **Ficha del cliente**: ocultar "Anular" en los movimientos con `voidFromSale: true` (ventas con productos o pagadas en
  parte): la API de fiados responde 404 para ellos; se anulan desde la venta.
- **Se puede probar**: vender y abonar de principio a fin.
- **Prompt**: «Implementa el paso 3 de docs/SPRINT2-VENTAS.md reutilizando AmountInput y BottomSheet. No toques la página /hoy.»

### Paso 4 — Historial, detalle, anulación y catálogo
`/ventas`, `/ventas/[id]`, filtros, cursor, anular, enlace desde la ficha del cliente, "Mis productos" (editar, archivar,
agregar stock y anular entradas), marca de fecha por revisar.
- **Acepta si**: el EMPLOYEE ve solo lo suyo y sin costo; anular devuelve stock y saldo; bloqueo con abonos; editar un
  producto no cambia ventas pasadas; una venta marcada se distingue en lista y detalle.
- **Pruebas**: filtros y cursor en hora de Bogotá; 404 de venta ajena; editar y archivar no alteran líneas guardadas.
- **Se puede probar**: corregir un error del día.
- **Prompt**: «Implementa el paso 4 de docs/SPRINT2-VENTAS.md.»

### Paso 5 — Pulido y punta a punta
Estados vacío, carga y error; recorrido completo por API; guion de prueba manual en celular; documento de cierre.
- **Acepta si**: crear producto (con y sin costo) → vender mixto → abonar por transferencia → anular cuadra en las tres
  cifras y en stock; guion ejecutado.
- **Pruebas**: ese recorrido como prueba de integración.
- **Prompt**: «Implementa el paso 5 de docs/SPRINT2-VENTAS.md y anota lo que no se pudo verificar.»

### Paso 6 — Rediseño visual de las pantallas de Sprint 1
El **último** del Sprint 2, antes del piloto. `/hoy`, `/fiados`, inicio de sesión y registro con `DISENO-VISUAL.md`.
Solo visual, **salvo los cambios de `/hoy` de abajo**: sin cambios de permisos ni de rutas.

**Rediseño de `/hoy`** (pendiente de implementar en este paso):
- **Tres cifras**: "Vendí" (todo lo vendido, **incluido lo fiado**), "Me entró" (efectivo + transferencias + abonos) y "Fié".
  Son el "valor vendido", el "dinero recibido" y la parte fiada de §2b, del día en Bogotá. Cambia el significado actual de
  "Vendí hoy" (hoy es solo lo no fiado) y "Me entró" reemplaza a "Me abonaron hoy": hay que ajustar `resumenDeHoy` y sus
  pruebas. El EMPLOYEE las ve solo con lo que registró él (D13).
- Si nadie debe, la tarjeta del total no muestra $0 en rojo: dice **"Nadie te debe"**. El EMPLOYEE sigue sin la tarjeta (P1).
- El botón principal pasa a ser **"Vender"**.
- El encabezado lleva el **nombre de la tienda**.

- **Acepta si**: las pruebas pasan (solo se ajustan las de `/hoy`) y lo revisas tú en un celular.
- **Prompt**: «Implementa el paso 6 de docs/SPRINT2-VENTAS.md.»

---

## 4. Preguntas abiertas

Ninguna: P1–P4 quedaron respondidas (ver "Decisiones aprobadas").

### Fiar y transferencia en la pantalla (hecho en 3b)

- Debajo de "Cobrar en efectivo": **Fiar** y **Transferencia**, también en venta por valor.
- Transferencia: tocar Nequi, Daviplata o Banco guarda la venta completa, sin redondeo.
- Fiar: cliente (con lo que debe y "+ Cliente nuevo" sin perder la venta), "¿Paga algo ahora?" (efectivo ya elegido) y
  "Quedó fiado" con las líneas y el total que debe según el servidor. El pago inicial siempre es menor que la venta.
- Cliente nuevo: `POST /api/clientes` ya acepta `clientId` y devuelve el existente al reintentar; no se tocó la API.
- En la ficha, un fiado que viene de una venta (`voidFromSale`) no muestra "Anular". La pantalla para anular desde la
  venta todavía no existe (paso 4 o posterior).


### La cuenta, libra y kilo (hecho en 3c)

- En celular, tocar "Son $X · Ver la cuenta" abre las líneas (producto, cantidad × precio y subtotal) para corregir o
  quitar. En pantalla ancha es la columna derecha; es el mismo componente.
- El estante incluye libra y kilo, con "la libra" / "el kilo". Al tocarlos: ¼, ½, 1 (cada uno con su valor) u otra
  cantidad en libras/kilos o gramos (libra = 500 g). Elegir reemplaza la cantidad que llevaba. Máximo 3 decimales.
- Al crear un producto, "Por unidad / libra / kilo" está en "Más datos", con unidad elegida.

### Precio y descuento en la pantalla (hecho en 3c, solo OWNER)

- Desde la cuenta: "precio" en cada línea (se ve el normal tachado) y "Hacer descuento" sobre el total.
- Rebajar **más del 30 %** (línea o total) pide confirmar.
- Si cambian las líneas, el descuento se quita y se avisa; con PRICE_CHANGED se quitan precios puestos y descuento.
- El EMPLOYEE no ve los controles (y la API los rechaza). La venta por valor no lleva descuento.

### Medio de pago en los abonos (hecho en 3c)

La hoja de "Abonó" pregunta Efectivo (ya elegido; no suma toques) o Transferencia y por dónde. Se envía como `method`
a `POST /api/abonos`, que ya lo aceptaba.

### Envíos sin respuesta (abono, fiado, cliente y producto)

La misma regla que en las ventas (`lib/envio.ts`, que usa `desenlace`):

- Sin respuesta, 408 o 5xx (20 s de límite): los datos se bloquean, "No sabemos si quedó guardado" y solo Reintentar,
  con el mismo `clientId` y los mismos datos. Se guarda en `localStorage` por tienda, usuario, tipo y cliente, así que
  sobrevive a cerrar la hoja, recargar y cerrar la app. La ficha lo avisa aunque el botón esté desactivado.
- Rechazo claro (4xx): se corrige y el siguiente intento lleva otro `clientId`.
- En abonos y fiados, al confirmar se muestra el monto y el saldo que devolvió el servidor.
- Un precio puesto a mano de **más del doble** del normal pide confirmación.

### Historial, anulación y Mis productos (hecho en 4a)

- `/ventas` pide la lista al abrir (así la venta nueva aparece también al volver atrás). El filtro queda en la dirección.
  Desde 768 px el detalle se abre al lado; en el celular, en `/ventas/[id]`.
- **Nuevo, de solo lectura y solo dueño**: `GET /api/ventas/[id]/anular` → `{ vuelven: [{ name, unit, quantity }] }`, las
  líneas de productos con inventario desde antes de la venta. Con eso la hoja dice qué vuelve al estante.
- El estante se escribe "Vuelven al estante: 4 × Huevo" (no se ponen en plural nombres escritos por el tendero).
- "Ver la venta" en la ficha solo sale al dueño.
- `/productos` redirige a quien no sea dueño. Editar envía solo lo que cambió (`lib/producto-cambios.ts`).

### Base de datos dormida (hecho en 4a)

- `lib/conexion.ts`: cada LECTURA que lo necesita se envuelve en `leer()`: 2 reintentos (0,5 s y 1,5 s) solo ante errores
  de conexión y sin empezar otro pasados 12 s. Las escrituras no se reintentan en el servidor.
- La API responde **503** `{ error, code: "DB_UNAVAILABLE" }`; las pantallas lo tratan como "sin respuesta". La sesión no
  se cierra. `app/error.tsx` y `app/global-error.tsx`: "Estamos abriendo la tienda".

## 5. Cómo va la tienda (Ventas → Resumen y "Hoy")

Esta sección manda sobre lo que arriba diga distinto de "Hoy" y de las cifras (§2b, §2m y el paso 6).

### Definiciones (`lib/negocio.ts`)

| En pantalla | Es |
|---|---|
| Vendí | Σ `Sale.total`, lo fiado incluido |
| Me entró | efectivo + transferencia de las ventas + abonos |
| Fié | la parte fiada (`criterioFiado`) |
| Me deben | la cartera de **hoy**, también al mirar un período pasado |

Lo anulado no cuenta. Un abono no es una venta. El día, la hora y la semana (desde el lunes) son de Bogotá. `/hoy` usa las
mismas, así que "Vendí hoy" ahora incluye lo fiado y "Me entró" reemplaza a "Me abonaron".

### Comparar lo mismo con lo mismo (`lib/periodos.ts`)

- Semana y mes en curso: contra el anterior **hasta el mismo día y hora** (si el mes anterior es más corto, hasta que
  termine). Un período terminado, contra el anterior completo.
- Día: contra el **mismo día de la semana pasada** (hasta la misma hora si es hoy).
- Sin ventas en la ventana anterior, o sin historia anterior a ella (la ventana estaría incompleta), no se compara.
- Mejor día y mejor hora: si dos empatan, no se nombra ninguno.

`GET /api/negocio?periodo=dia|semana|mes&atras=N`, permiso `stats.read` (solo dueño). 2 consultas en paralelo.

### La pantalla (`/ventas`)

- Dueño: pestañas **Resumen** (la primera) e **Historial**. Empleado: solo su Historial, sin pestañas. La barra de abajo no
  cambia.
- Resumen: Hoy, Semana (la que abre) y Mes, con flechas hacia atrás; una frase (`lib/frase.ts`), las cuatro cifras,
  "Todavía no resta tus gastos", barras por día (por hora en Hoy), "¿Cómo te pagan?" (las tres partes de lo vendido) y
  "Lo que más vendes" en repisas. No muestra ganancia.
- Tocar una barra dice cuánto fue y ofrece "Ver las ventas de ese día" (`/ventas?ver=historial&dia=YYYY-MM-DD`). Cada
  gráfica tiene su tabla para lector de pantalla.

### "Hoy" (rediseño adelantado del paso 6)

Letrero con el nombre de la tienda, **Vender** como botón principal, Vendí, Me entró y Fié, "Me deben en total" (o "Nadie te
debe"), barras de los últimos 7 días que abren ese día en el Resumen, las 3 últimas ventas y "Anotar fiado". El empleado ve
solo lo que registró él: sin "Me deben" y sin las barras de la tienda. Del paso 6 quedan `/fiados`, inicio de sesión y
registro.

## 6. Tienda de demostración

`npm run demo:reiniciar` crea o rehace "Donde Rosa" con 90 días de datos **inventados** hasta la hora en que se corre;
`npm run demo:borrar` la quita. Con `-- --pruebas` actúan sobre la base de pruebas.

- Tienda, código y celular reservados en `lib/demo/constantes.ts`. Si alguno pertenece a otra tienda, se aborta. Solo corre
  contra la base de desarrollo o la de pruebas, nunca en producción. Es el único código que borra filas, y todo borrado lleva
  el `storeId` de la demostración, en una sola transacción.
- Los PIN se sortean en cada corrida y quedan solo en `..\reportes\ACCESO-DEMO.txt`. Rehacerla cierra las sesiones abiertas.
- La franja "Datos de ejemplo" la pone `app/(app)/layout.tsx` en el servidor, solo para esa tienda.
- Los clientes no tienen celular: ningún botón de WhatsApp puede escribirle a un desconocido.
- Antes de mostrarla a un cliente, rehacerla ese día. De madrugada "Hoy" tiene muy pocas ventas, todas de madrugada.
