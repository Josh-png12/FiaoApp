# Sprint 2 — Ventas (diseño para aprobación)

Estado: **solo diseño**. No hay código, migraciones ni cambios de schema. Base: `chore/tests-estables` (`11b5207`).
Los puntos **[DECIDIR Dn]** están reunidos en §4.

La numeración de sprints de este documento (3 = catálogo, 4 = cifras, 6 = offline) sigue el plan externo al repo.
`docs/04-ROADMAP.md` usa otra numeración.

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
1. **Todos los abonos quedan como efectivo**: ni el validador ni la pantalla envían `method`.
2. **`/hoy` no distingue rol**: un EMPLOYEE ve las cifras de toda la tienda, contra lo decidido en D5.
3. **`/hoy` suma `total` según `paymentType`**: con venta mixta mostraría mal "Me deben" y "Fié hoy" (§2a).
4. `StockEntry.totalCost` obligatorio choca con "costo opcional" (§2d).
5. `registerFiado` devuelve la venta existente de un `clientId` sin comparar cliente ni monto. Se conserva ese contrato.

---

## 2. Diseño

### a) Venta mixta — [DECIDIR D1, D2, D3]

| Opción | Cómo | A favor | En contra |
|---|---|---|---|
| A. Columnas en `Sale` + tabla de pagos | montos en la venta y además un renglón por método | admite varios canales | dos fuentes de la misma cifra |
| B. Solo tabla `SalePayment` | un renglón por método | normalizada, extensible | "total = suma" no cabe en un CHECK (pide trigger diferido); el saldo pasa a ser un JOIN |
| **C. Solo columnas en `Sale`** | `cashAmount`, `transferAmount`, `creditAmount`, `transferMethod` | **un CHECK de una fila garantiza la suma**; saldo en una tabla; un INSERT | un solo canal de transferencia por venta |

**Recomendación: C.** "Mixta simple" es efectivo + transferencia + fiado. Partir una venta entre Nequi y Daviplata es raro;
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

**Datos de Sprint 1 [D2].** La migración rellena solo las columnas nuevas según `paymentType` (no toca ningún valor existente):
`CREDIT → creditAmount`, `CASH → cashAmount`, `NEQUI`/`DAVIPLATA → transferAmount` + `transferMethod`.
Alternativa: columnas nulas y `COALESCE(creditAmount, CASE …)`; evita el relleno pero deja dos representaciones para siempre.
Recomiendo rellenar.

Consecuencia: con `DEFAULT 0` y el CHECK de suma, **un código que no escriba las columnas nuevas falla**. Es deliberado,
pero una rama anterior conectada a la base de desarrollo ya migrada no podrá fiar.

**Saldo.** `computeBalance` no cambia: sigue sumando movimientos `FIADO` y restando `ABONO`. Cambia lo que se le entrega:

```
saldo = SUM(Sale.creditAmount  WHERE voidedAt IS NULL)
      - SUM(Payment.amount     WHERE voidedAt IS NULL)
```

- En `lib/fiados.ts`, las cinco consultas de §1.2 pasan de `total` + `paymentType='CREDIT'` a `creditAmount` (`> 0` al listar).
- `registerFiado` escribe además `creditAmount = total`.
- En el historial del cliente, una venta mixta aparece como fiado por su parte fiada, con enlace al detalle de la venta.
- `voidFiado` queda **solo** para fiados libres puros (sin items y `creditAmount = total`). Las demás ventas se anulan desde
  su detalle; si no, se anularían efectivo y stock desde una pantalla que no los muestra.

**`/hoy` [D3].** Pediste no cambiarlo, pero sin tocar sus consultas mostraría mal el fiado apenas exista una venta mixta.
Recomiendo un cambio **solo de consultas, sin cambio visual ni de significado**:
"Vendí hoy" = Σ(`cashAmount` + `transferAmount`) (igual a lo que hoy significa: lo no fiado), "Fié hoy" = Σ `creditAmount`,
"Me deben" = `portfolioSummary()`. La alternativa es no permitir venta mixta hasta Sprint 4.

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

**[DECIDIR D7]** Para separar efectivo de transferencia en "dinero recibido" hace falta que el abono pregunte el medio
(hoy siempre queda `CASH`). Recomiendo agregarlo en este sprint (paso 3): el campo ya existe y los abonos viejos seguirán
como efectivo, sin forma de saber si lo fueron.

### c) Venta libre por valor — [DECIDIR D6]

**Se permite**: venta sin items, solo con el total (igual que el fiado de Sprint 1). No mueve stock, `totalCost = null`,
admite nota, cualquier medio y venta mixta.

No recomiendo mezclar en una misma venta productos y un valor libre: obligaría a `SaleItem.productId` nulo y a tratar
líneas sin costo ni stock. Quien venda algo sin catalogar registra una segunda venta libre.

El "Le fío" de la ficha sigue igual: es una venta libre 100 % fiada.

### d) Catálogo mínimo — [DECIDIR D10]

Entra: crear producto (nombre, precio, unidad; costo y stock inicial opcionales), buscar, productos frecuentes,
y editar nombre, precio, costo o desactivar (sin esto, un precio mal escrito no tiene arreglo).

Queda para Sprint 3: categorías, fotos, entradas de mercancía posteriores, conteos y ajustes, mínimos, proveedores,
código de barras, carga masiva.

- **Solo OWNER** crea y edita (`product.write` ya es así). El EMPLOYEE vende lo que hay o usa venta libre.
- Nombre repetido: aviso, no bloqueo.
- **Frecuentes**: los 8 productos activos con más líneas vendidas (no anuladas) en 30 días, completando por orden alfabético.
  Se calculan, no se guardan.
- El stock inicial se guarda como una `StockEntry`, para lo cual `totalCost` y `unitCost` pasan a admitir `NULL`
  (poner 0 diría que la mercancía fue gratis).

### e) Cantidades y redondeo — [DECIDIR D9]

- `Product.unit`: `UNIDAD` | `LIBRA` | `KILO` (libra = 500 g). Se copia a `SaleItem.unit`.
- Precio por unidad en pesos enteros. Cantidad `Decimal(12,3)`, mayor que 0; en `UNIDAD` debe ser entera.
- Los gramos son solo entrada en pantalla: 250 g = 0,500 lb = 0,250 kg. No hay unidad "gramo": su precio en pesos enteros
  sería demasiado grueso.
- **Redondeo**: `subtotal = round(cantidad × precio, 0)` mitad hacia arriba (`Decimal.ROUND_HALF_UP`, explícito), por línea.
  `total = Σ subtotales − descuento`. Nunca se redondea dos veces.

| Cantidad × precio | Exacto | Subtotal |
|---|---|---|
| 0,500 lb × 3.500 | 1.750 | 1.750 |
| 0,333 kg × 4.200 | 1.398,6 | 1.399 |
| 1,500 lb × 2.333 | 3.499,5 | 3.500 |
| dos líneas de 0,335 × 1.500 | 502,5 cada una | 503 + 503 = **1.006** (no 1.005) |
| 0,001 × 100 | 0,1 | rechazado (subtotal 0) |

Las cinco filas son pruebas unitarias. Además un CHECK `subtotal = round(quantity * "unitPrice", 0)`.

"Deme 2.000 de queso" (vender por plata) **no entra**: se registra como venta libre. Calcular la cantidad desde el valor
exige decidir cómo cuadrar el redondeo.

### f) Inventario — [DECIDIR D4, D5]

| | Derivado de movimientos | Columna `Product.stock` |
|---|---|---|
| Fórmula | Σ entradas − Σ vendido en ventas no anuladas | se suma y resta en cada operación |
| Anular | se revierte solo | hay que devolverlo a mano |
| Ventas simultáneas | dos INSERT, nada que se pise | incremento atómico y bloqueo por producto |
| Descuadre | imposible | posible |
| Costo de leer | una agregación | inmediato |

**Recomendación: derivado**, la misma regla que el saldo. Al volumen de una tienda la agregación es barata
(índice `SaleItem(productId)`); si un día pesa, se agrega una columna recalculable. `Product.stock` queda **sin uso**
(no se borra) y se documenta en el schema.

- **[D5]** Un producto **sin ninguna `StockEntry` no lleva inventario**: no muestra stock ni advierte. Si no, todo producto
  creado sin stock inicial advertiría en cada venta. Cuando lleva inventario, solo cuentan las ventas desde su primera entrada.
  Un stock inicial de 0 es válido y activa el inventario (por eso el CHECK es `quantity >= 0`).
- **Nunca se bloquea** una venta. La advertencia aparece en la línea al agregarla ("Quedan 2, vas a vender 3") y la
  respuesta de crear venta devuelve `warnings` con los que quedaron en negativo.
- Con ventas simultáneas la advertencia previa puede estar desactualizada; la de la respuesta es la buena.

### g) Precio, descuento y vuelto — [DECIDIR D8]

- `SaleItem` guarda `productName`, `unit`, `listPrice` (el del producto), `unitPrice` (el cobrado), `unitCost`, `subtotal`.
- `Sale.discountAmount` (pesos enteros, por defecto 0): rebaja sobre el total. `total = Σ subtotales − discountAmount`.
- **Solo OWNER** manda un `unitPrice` distinto del de lista o un descuento; un EMPLOYEE recibe 403. El servidor lo compara
  contra el producto (contrato en §2l): no confía en la pantalla.
- Límites: precio > 0, `0 ≤ descuento < Σ subtotales`, total ≤ `MAX_AMOUNT`. Sin tope porcentual; la pantalla pide confirmar
  si se rebaja más del 30 %. Se permite subir el precio. No hay descuento en venta libre.
- `totalCost` = Σ costo × cantidad **solo si todas las líneas tienen costo**; si no, `null`. No se muestra una ganancia parcial.
- **Vuelto**: se calcula en pantalla y **no se guarda**. `cashAmount` es lo que quedó pagando la venta, no el billete recibido.

### h) Anulación — [DECIDIR D11]

Solo OWNER, motivo obligatorio. Anular es poner `voidedAt`, `voidedByUserId` y `voidReason`; nada más cambia.

- **Stock**: vuelve solo (derivado).
- **Dinero recibido**: la venta deja de contar. La app no mueve plata: la pantalla dice "Recuerda devolver $5.000".
- **Fiado**: si `creditAmount > 0` se bloquea al cliente y, si `saldo − creditAmount < 0`, 409 `WOULD_GO_NEGATIVE` con el
  mensaje de Sprint 1.
- **Venta con abonos**: los abonos van contra el saldo general, no contra una venta, así que solo importa el saldo.
  Rosa: fiado 10.000, abonó 6.000, debe 4.000 → anular dejaría −6.000 → bloqueado; primero se anulan los abonos.
  Si además debiera otros 8.000 (saldo 12.000), se permite y queda debiendo 2.000.
- Segunda anulación: 409 `ALREADY_VOIDED`. No hay anulación parcial ni "des-anular".
- **[D11]** Sin límite de antigüedad; se revisa cuando exista el cierre de caja.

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

Son presupuestos; las pruebas cuentan las consultas, como en `fiados.int.test.ts`.

### j) Preparación para offline (no se implementa) — [DECIDIR D12]

- **Carga autosuficiente**: `clientId`, líneas (`productId`, `quantity`, `listPrice`, `unitPrice`), descuento, montos por medio,
  `customerId`, `total`. El servidor recalcula y, si no cuadra, rechaza en vez de "arreglar".
- **Fechas**: `createdAt` la pone el servidor (es el `receivedAt` de D10, sin columna nueva). `soldAt` en Sprint 2 es
  siempre `now()` del servidor y **se ignora cualquier fecha del cliente**.
- Sprint 6: aceptar la fecha del dispositivo solo dentro de una ventana (propuesta: hasta 72 h antes y 5 min después de la
  recepción); fuera de ella, usar la del servidor y marcar "llegó tarde" para el dueño. La fecha del cliente nunca es un
  control de seguridad. La autoría de usuarios desactivados sigue §6.4 de `R2-AUTENTICACION.md`.
- **Pendiente de Sprint 6**: una venta offline de un EMPLOYEE con un precio que ya cambió. No hay historial de precios;
  la propuesta es aceptarla y marcarla para revisión.

### k) Permisos

| Acción | OWNER | EMPLOYEE | Nota |
|---|---|---|---|
| `sale.read` (nueva) | todas | **solo las suyas** | una ajena responde 404 |
| `sale.create` | sí | sí | si hay fiado exige además `fiado.create` |
| `sale.void` | sí | no | |
| `sale.price.override` (nueva) | sí | no | |
| `sale.discount` (nueva) | sí | no | |
| `product.read` | sí | sí | **sin costo** para EMPLOYEE |
| `product.write` | sí | no | crear, editar, desactivar |
| `stock.write` | sí | no | se exige si se manda stock inicial |
| `stats.profit.read` | sí | no | gobierna `unitCost` y `totalCost` en las respuestas |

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
  "note": null
}
```
- Con `items`, `amount` es el total que vio el usuario y debe coincidir con el calculado. Sin `items`, `amount` es el total.
- `cash`, `transfer`, `credit` y `discount` ausentes o `"0"` valen 0; si son mayores que 0 pasan por `parseAmount()`.
- `listPrice` es el precio del producto que mostró la pantalla; `unitPrice`, el que se cobra.
  Si `listPrice` ya no es el del producto → 409 `PRICE_CHANGED` para cualquier rol (así una pantalla vieja no se convierte
  en un cambio de precio). Si `unitPrice` difiere de `listPrice`, es un cambio deliberado: solo OWNER.
- Respuesta 201/200: `{ ok, created, sale, balance?, warnings: [{ productId, name, stock }] }`.

**`GET /api/ventas`** (`sale.read`): `?cursor=&desde=YYYY-MM-DD&hasta=YYYY-MM-DD&medio=efectivo|transferencia|fiado&cliente=id`.
30 por página, de la más reciente a la más vieja, con cursor por `(soldAt, id)` resuelto en SQL.
`medio` significa "tiene algo de ese medio", así que una mixta sale en varios. Las anuladas salen marcadas.

**`GET /api/ventas/[id]`** (`sale.read`): venta, líneas, montos, cliente, autor y anulación.

**`POST /api/ventas/[id]/anular`** (`sale.void`): `{ "reason": "…" }` → `{ ok, balance? }`.

**`GET /api/productos`** (`product.read`): `?q=&frecuentes=1` → `{ products: [{ id, name, unit, salePrice, stock|null }] }`.
**`POST /api/productos`** (`product.write`): `{ clientId, name, salePrice, unit, unitCost?, initialStock? }`.
**`PATCH /api/productos/[id]`** (`product.write`): `name`, `salePrice`, `unitCost`, `archived`.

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

La barra inferior (Hoy, Fiados, Ventas) no cambia.

**`/ventas` — historial**
```
Ventas
[ ＋ Nueva venta            ]
[Hoy] [Ayer] [7 días]  [Todo]
──────────────────────────────
3:45 p. m.            $15.000
Arroz, huevos…  Mixto · Rosa
──────────────────────────────
2:10 p. m.     ~~$4.000~~  ANULADA
[ Ver más ]
```
- Vacío: "Todavía no has anotado ventas" + botón. Carga: filas grises. Error: "No pudimos cargar tus ventas" + Reintentar.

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
[ Cobrar $4.900             ]
```
- Tocar un producto `UNIDAD` suma 1. `LIBRA`/`KILO` abre una hoja con ¼, ½, 1 y otra cantidad.
- Dueño: tocar la línea permite cambiar el precio; enlace "Hacer descuento".
- Vacío: "Aún no tienes productos. Vende por valor o crea el primero". Carga: tarjetas grises. Error: la venta por valor
  sigue disponible.

**Hoja "Cobrar"**
```
Total $4.900
[ 💵 Efectivo ]        ← guarda
[ 📲 Nequi ] [ Daviplata ] [ Banco ]   ← guardan
[ 📒 Fiado ]           ← pide cliente y guarda
  Pagó una parte y quedó debiendo ›
¿Con cuánto paga? (opcional)  → "Devuelve $100"
```
- **Parte fiada**: "¿Cuánto pagó ya?" + medio + cliente; muestra "Queda debiendo $X".
- Si total ≥ `SOFT_CONFIRM_AMOUNT`: "¿Seguro? Es una suma grande" (un toque más).
- Mientras guarda, la hoja se bloquea; el `clientId` se reutiliza al reintentar. Error visible sin perder la venta.

**Toques**: producto frecuente → Cobrar → Efectivo = **3**, contados desde `/ventas/nueva`. **[D14]** Desde otra pestaña son 5;
recomiendo aceptarlo y no convertir `/ventas` en la pantalla de venta.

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

**Cómo alimenta `/hoy` (Sprint 4)**: con las columnas de §2a, las tres cifras de §2b salen con una agregación por rango.
Sprint 4 decide cuál se llama "Vendí hoy". **[D13]** Filtrar `/hoy` por autor para el EMPLOYEE: recomiendo hacerlo en el paso 1,
junto al cambio de D3, porque contradice lo ya decidido. Se filtrarían "Vendí", "Fié" y "Me abonaron"; "Me deben" sigue
siendo de la tienda, porque el EMPLOYEE puede ver los saldos.

### n) Migración

Dos migraciones, porque un valor de enum añadido no puede usarse hasta que su transacción se confirme.

1. `sprint2_ventas_enums`: `ALTER TYPE "PaymentType" ADD VALUE 'TRANSFER'` y `'MIXED'`; `CREATE TYPE "ProductUnit"`.
2. `sprint2_ventas`:
   - `Sale`: tres montos, `transferMethod`, `discountAmount`; relleno (§2a); CHECK nuevos.
   - `SaleItem`: `productName`, `unit`, `listPrice`, `subtotal` (`NOT NULL`; la tabla debe estar vacía, se comprueba antes).
   - `Product`: `unit` (por defecto `UNIDAD`), CHECK `salePrice > 0`, `unitCost >= 0`.
   - `StockEntry`: `totalCost` y `unitCost` admiten `NULL`; CHECK `quantity >= 0`.

No borra ni reescribe datos existentes.

**`down.sql`** (manual y con aprobación). **Aborta** si hay datos que no caben atrás: ventas `MIXED` o `TRANSFER`, con
descuento, con líneas, productos en libra o kilo, o entradas sin costo. Si pasa: quita CHECK y columnas, restaura `NOT NULL`. PostgreSQL no permite
quitar un valor de un enum: hay que recrear `PaymentType` (soltando y recreando lo que dependa de la columna). Borra los dos
registros de `_prisma_migrations`.

**Protocolo en desarrollo** (como R1 y R2):
1. Parar si `DATABASE_URL` existe en el entorno; puerto 3000 libre.
2. URL directa del `.env` (sin `-pooler`), host `ep-soft-flower`, pasada solo al comando; nunca impresa.
3. `migrate status`: solo las dos nuevas pendientes.
4. Chequeo de solo lectura: ventas por `paymentType`; `CREDIT` sin cliente (0); anuladas sin motivo (0);
   filas en `SaleItem`, `StockEntry`, `Product`; `Product.stock <> 0`; precios ≤ 0.
5. Conteos, huellas y saldo por cliente **antes**.
6. Solo `migrate deploy`. Nunca `db push`, `migrate dev` ni `reset`.
7. Repetir conteos y saldos: deben ser idénticos. Verificar `pg_constraint`.

Antes de dev: **up → down → up** en un schema aislado de pruebas, con datos tipo Sprint 1.

**Pruebas existentes que habrá que ajustar**: `seedStore` y otras crean `Sale` sin montos (y las que creen `SaleItem`,
sin las columnas nuevas); y `r2-migration.int.test.ts`
compara contra `public` filtrando a mano las migraciones posteriores (por `voidReason`), así que hay que generalizar ese filtro.

### o) Pruebas

Unitarias: redondeo (tabla de §2e) · suma de medios · `paymentType` derivado de los montos · saldo con ventas mixtas y
anuladas · las tres cifras con el ejemplo de §2b · límites de día en Bogotá (23:59 / 00:00) · matriz de permisos ·
validadores (cantidad entera en `UNIDAD`, subtotal 0, descuento ≥ subtotal).

Integración (sesiones sintéticas con `signToken` + `route()`, como `session` y `fiados`):
- Aislamiento: producto, cliente y venta de otra tienda → mismo cuerpo que inexistente; FK de `SaleItem` cruzada.
- Idempotencia: mismo `clientId` dos veces y en paralelo → una venta, stock bajado una vez.
- Concurrencia: venta fiada vs abono, vs archivar y vs anulación; dos anulaciones → una gana.
- Stock: negativo permitido con `warnings`; anular lo devuelve; producto sin inventario no advierte; dos ventas simultáneas.
- Anulación con abonos: bloqueada y permitida (los dos casos de §2h).
- EMPLOYEE: sin precio, descuento, producto ni anulación; solo ve lo suyo; ninguna respuesta trae costo.
- CHECK de la BD con inserciones directas que los violen. Migración up/down/up y aborto del down.
- Atomicidad: si falla una línea no queda venta. Conteo de viajes por operación.
- Origin ausente o ajeno → 403; `route-coverage.test.ts` cubre las rutas nuevas.

### p) Riesgos y deuda (fuera de este sprint)

| Fuera | Por qué |
|---|---|
| Devoluciones parciales, editar una venta | se anula y se rehace; una devolución es otro movimiento |
| Cierre de caja | sprint posterior; aquí solo se guardan los datos |
| Recibo impreso o por WhatsApp | no afecta el registro |
| Offline, `/api/sync` | Sprint 6 |
| Varios canales de transferencia en una venta | ver D1 |
| Vender por plata, gramos como unidad | §2e |
| Categorías, entradas, ajustes, conteos | Sprint 3 |

Riesgos: (1) con inventario derivado y sin ajustes hasta Sprint 3, un stock mal inicializado no se puede corregir;
(2) ramas anteriores no podrán fiar contra la base ya migrada; (3) nada se ha probado en un celular real (igual que Sprint 1);
(4) los montos `MAX_AMOUNT` y `SOFT_CONFIRM_AMOUNT` siguen marcados como provisionales en `lib/money.ts` **[D15]**.

---

## 3. Plan de implementación

Orden estricto 1 → 5. Cada paso: rama `feat/sprint2-ventas`, commits pequeños, `typecheck`, `lint`, `test`, `build` y
`test:integration` en verde, sin push.

### Paso 1 — Esquema y saldo
Las dos migraciones y `down.sql`; `lib/fiados.ts` y `/hoy` pasan a `creditAmount` (D3, D13); ajustar pruebas.
- **Acepta si**: up/down/up pasa; en dev conteos y saldos idénticos antes y después; todo Sprint 1 sigue en verde;
  una venta mixta insertada a mano suma solo su parte fiada.
- **Se puede probar**: fiar, abonar y anular como siempre.
- **Prompt**: «Implementa el paso 1 de docs/SPRINT2-VENTAS.md (esquema, migraciones con down.sql, saldo sobre creditAmount,
  consultas de /hoy). No apliques a dev sin mostrarme el chequeo previo. Sin push.»

### Paso 2 — Lógica y rutas
Funciones puras (redondeo, totales, medios), `lib/ventas.ts`, `lib/productos.ts`, validadores, permisos, rutas de §2l.
- **Acepta si**: pasan las pruebas de §2o de creación, idempotencia, concurrencia, permisos, aislamiento y viajes.
- **Se puede probar**: crear productos y ventas por API.
- **Prompt**: «Implementa el paso 2 de docs/SPRINT2-VENTAS.md. Primero las funciones puras con sus pruebas. Sin UI.»

### Paso 3 — Pantalla de venta
`/ventas/nueva`, hoja de cobro, venta libre, crear producto rápido, frecuentes, advertencias, confirmación de monto grande,
medio en el abono (D7).
- **Acepta si**: producto frecuente en 3 toques; las cuatro formas de cobro funcionan; se ve bien a 320 px; la revisas tú
  en un celular.
- **Se puede probar**: vender de principio a fin.
- **Prompt**: «Implementa el paso 3 de docs/SPRINT2-VENTAS.md reutilizando AmountInput y BottomSheet. No toques el diseño de /hoy.»

### Paso 4 — Historial, detalle y anulación
`/ventas`, `/ventas/[id]`, filtros, cursor, anular, enlace desde la ficha del cliente.
- **Acepta si**: el EMPLOYEE ve solo lo suyo y sin costo; anular devuelve stock y saldo; bloqueo con abonos.
- **Se puede probar**: corregir un error del día.
- **Prompt**: «Implementa el paso 4 de docs/SPRINT2-VENTAS.md.»

### Paso 5 — Pulido y punta a punta
Estados vacío, carga y error; recorrido completo por API; guion de prueba manual en celular; documento de cierre del sprint.
- **Acepta si**: el recorrido (crear producto → vender mixto → abonar → anular) cuadra en las tres cifras; guion ejecutado.
- **Prompt**: «Implementa el paso 5 de docs/SPRINT2-VENTAS.md y anota lo que no se pudo verificar.»

---

## 4. Decisiones pendientes

| # | Decisión | Recomendación | Porqué |
|---|---|---|---|
| D1 | Modelo de venta mixta | **C**: columnas en `Sale` | un CHECK garantiza la suma |
| D2 | Datos viejos | rellenar columnas nuevas | una sola representación |
| D3 | Tocar consultas de `/hoy` | sí, sin cambio visual | si no, el fiado sale mal |
| D4 | Stock | derivado; `Product.stock` sin uso | sin descuadres; anular revierte solo |
| D5 | Producto sin entradas | no lleva inventario | evita advertencias en todo |
| D6 | Venta libre | sí, sin mezclarla con productos | no frena el arranque y simplifica las líneas |
| D7 | Medio en el abono | agregarlo en este sprint | sin eso el efectivo recibido sale inflado |
| D8 | Precio y descuento | por línea y sobre el total, sin tope | es el dueño; la pantalla confirma |
| D9 | Unidades | unidad, libra, kilo; sin vender por plata | cubre lo común sin ambigüedad |
| D10 | Catálogo mínimo | crear y editar, solo OWNER | un precio mal escrito debe poder corregirse |
| D11 | Anular ventas viejas | sin límite | el cierre de caja aún no existe |
| D12 | Fecha offline (Sprint 6) | ventana de 72 h y marca "llegó tarde" | el reloj del celular no es confiable |
| D13 | `/hoy` del EMPLOYEE | filtrarlo en el paso 1 | hoy ve más de lo decidido |
| D14 | Los 3 toques | desde `/ventas/nueva` | `/ventas` queda como historial |
| D15 | Tope $20.000.000 y confirmación $1.000.000 | confirmarlos | siguen provisionales en el código |
