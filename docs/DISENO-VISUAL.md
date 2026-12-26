# Dirección visual — "los objetos de la tienda"

Dirección del dueño del producto. Este documento la deja escrita, con las mediciones y las pantallas que faltaban.
Las capturas de referencia **no llegaron** con el encargo: todo sale de la descripción escrita y hay que contrastarlo con ellas.

## 1. Concepto

| Cosa en la app | Objeto |
|---|---|
| Productos | estante con repisas |
| Precio | cartulina fluorescente |
| Venta por valor | calculadora |
| Fiado | cuaderno rayado |
| Efectivo | billetes y monedas |

**Prohibido** volver a tarjetas redondeadas genéricas.

## 2. Color

| Nombre | Valor | Uso |
|---|---|---|
| pared | `#8ED6CB` | fondo |
| repisa / borde | `#0B5257` / `#10767A` | estante |
| base | `#C4231C` | base del estante |
| acción | `#EDFF3A` | **solo** acción principal, precio y resaltado |
| transferencia | `#FF9BC6` | |
| cobrado | `#095C31` | |
| papel | `#FCFDFF` | |
| tinta | `#1C2F7A` | cuaderno |
| deuda | `#9C150F` | |
| texto | `#12182B` | |

### Contraste medido (WCAG; AA = 4,5 texto normal, 3 texto grande y bordes necesarios)

| Combinación | Original | Corregido |
|---|---|---|
| deuda sobre pared | `#A81912`: 4,49 ✗ | `#9C150F`: **5,00** (sobre papel 8,16) |
| cobrado sobre pared | `#0B6B39`: 3,98 ✗ | `#095C31`: **4,88** (sobre papel 7,98) |
| papel sobre borde | `#14888C`: 4,19 ✗ | `#10767A`: **5,30** |
| acción sobre pared (contorno del botón) | 1,50 ✗ | contorno `texto`: **10,60** |
| transferencia sobre pared | 1,17 ✗ | contorno `texto`: **10,60** |
| acción sobre papel | 1,09 ✗ | contorno `texto`: 17,32 |

Cumplen sin cambios: texto sobre pared 10,60 · papel 17,32 · acción 15,92 · rosa 9,03; tinta sobre papel 11,88;
papel sobre repisa 8,75 · base 5,72; acción sobre repisa 8,04 · base 5,26; rosa sobre repisa 4,56.

Reglas que salen de ahí:
- Todo botón amarillo o rosa lleva contorno `texto` de 2 px.
- `base` sobre pared (3,50) solo como forma o texto grande, nunca texto normal.
- El borde de la repisa contra la repisa (1,65) es adorno: no transmite información.

## 3. Tipografía (autoalojada, licencia OFL-1.1)

| Fuente | Uso | Archivo latin (woff2) |
|---|---|---|
| Ranchers 400 | letrero, precios, botones | 23.836 B |
| Asap Condensed 400 | textos | 21.032 B |
| Asap Condensed 700 | textos destacados | 21.164 B |
| Kalam 700 | **solo** el cuaderno | 21.964 B |
| **Total** | | **87.996 B ≈ 86 KB** |

- Medido sobre los paquetes `@fontsource` 6.0.0. El subconjunto `latin` cubre el español; `latin-ext` no hace falta.
- Sin Kalam (todas las pantallas menos el cuaderno): 66.032 B ≈ 64 KB. Cada peso extra de Asap suma ≈ 21 KB.
- Con `next/font/local`: archivos en `app/fonts/` (con la licencia), `variable` por fuente, `display: "swap"` y
  `preload: false` en Kalam. Nada se pide a servidores externos, y sirve sin conexión cuando exista la PWA.

## 4. Formas recortadas y foco

`clip-path` recorta también el contorno de foco. Por eso **nunca se aplica al elemento que recibe el foco**: se aplica a un
`::before` de fondo. El botón conserva su rectángulo completo (área táctil ≥ 48 px) y su contorno.

Foco doble, visible sobre cualquier fondo: `outline: 3px solid #12182B` más un anillo interior `#FCFDFF`
(texto sobre pared 10,60; papel sobre repisa 8,75 y sobre base 5,72). Reemplaza el azul actual de `globals.css`.

Bordes irregulares con `polygon()` de pocos puntos y SVG en línea. Sin imágenes rasterizadas ni texturas.

## 5. Estante a 320 px

```
320 = 8 margen + 96 + 8 + 96 + 8 + 96 + 8 margen
┌──────────┐
│  dibujo ②│  64 px; la cantidad va sobre el dibujo
│ Arroz    │  hasta 2 líneas
│ [$2.200] │  cartulina; nada encima
│ [ − quitar ] │  48 px, solo si cantidad > 0
└══════════┘  repisa
```
Las piezas van apiladas, así que el precio y "quitar" no se pueden tapar entre sí. Precios de 7 caracteres o más bajan de
tamaño de letra. Falta comprobarlo en un celular.

## 6. Pantallas

Barra siempre visible (D14), cuatro columnas de 80 px:
```
[ Hoy ] [ Cuaderno* ] [ ＋VENDER ] [ Ventas ]
```
\*El rótulo actual es "Fiados"; no se cambia sin tu visto bueno. Los iconos serían SVG, no emojis.

### Vender, con buscador
```
╔ VENDER (letrero) ═══════╗
[ 🔍 Buscar producto…   ✕ ]
 [dibujo] [dibujo] [dibujo]
 ══════════ repisa ═══════
 [dibujo] [dibujo] [dibujo]
 ══════════ repisa ═══════
[ 🖩 Vender por valor ]
[ COBRAR EN EFECTIVO $4.900 ]   ← amarillo
[ Otra forma de pago ]
[ barra ]
```
Buscar filtra el estante mientras se escribe, sin distinguir tildes. Sin resultados: "No hay «aguacate». Véndelo por valor".

### Venta por valor: calculadora
```
┌ pantalla:      $2.000 ┐
 [7][8][9]
 [4][5][6]
 [1][2][3]
 [000][0][⌫]
[ COBRAR EN EFECTIVO ]
```
Teclas ≥ 64 px. Solo pesos enteros.

### Cantidades por libra y kilo
```
Queso · $7.000 la libra
[ ¼ lb ] [ ½ lb ] [ 1 lb ]
[ Otra: ____ ]  [ libras | gramos ]
0,5 lb = $3.500
[ AGREGAR ]
```
En kilo, los mismos atajos en kg. En gramos se convierte (libra = 500 g).

### Efectivo: primero se guarda, después el cambio
Tocar **Cobrar en efectivo** guarda la venta. Luego:
```
✔ Venta anotada  $4.900
¿Con cuánto pagó?
[$5.000] [$10.000] [$20.000] [$50.000] [Justo] [Otro]
──
Devuelve $5.100
[5.000] (100)          ← billete y moneda dibujados
[ LISTO ]
```
Se puede tocar **Listo** sin decir con cuánto pagó. El cambio **no se guarda**. Si el valor es menor que la venta:
"Faltan $X"; la venta ya quedó anotada.

Desglose: el mayor primero entre 100.000, 50.000, 20.000, 10.000, 5.000, 2.000 (billetes) y 1.000, 500, 200, 100, 50
(monedas). Una venta 100 % en efectivo ya llega redondeada a $50, **hacia abajo** (`SPRINT2-VENTAS.md` §2e). Si el
cambio no es múltiplo de $50 (venta mixta, venta de menos de $50 o un valor raro en "Otro"), se muestra **hacia
arriba** al siguiente múltiplo, a favor del cliente: con $1.399 en efectivo de una venta mixta y $2.000 recibidos,
"Devuelve $650" (exacto serían $601).

Billetes y monedas son **formas propias** (rectángulo recortado y círculo) con el valor escrito; no imitan los reales.

| Valor | Relleno | Contraste con texto |
|---|---|---|
| 100.000 | `#B9E4B0` | 12,41 |
| 50.000 | `#CDB8EC` | 9,79 |
| 20.000 | `#F6C99A` | 11,53 |
| 10.000 | `#F4A9A0` | 9,26 |
| 5.000 | `#E3D5B8` | 12,15 |
| 2.000 | `#BFD9F2` | 12,11 |
| monedas 1.000 y 500 | `#EBCB7A` | 11,21 |
| monedas 200, 100 y 50 | `#D7DCE3` | 12,79 |

El valor siempre va escrito: el color nunca es la única pista.

### Abono: cuaderno
```
╔ Doña Rosa ══════════════╗   papel rayado, Kalam 700, tinta
  Te debe        $14.000      (deuda)
  Abona          [ $5.000 ]
  [1.000][2.000][5.000][Todo]
  [ Efectivo ✓ ] [ Transferencia ]
     ↳ [Nequi] [Daviplata] [Banco]
  Queda debiendo  $9.000
[ GUARDAR ABONO ]
```
Efectivo preseleccionado (D7); transferencia en rosa.

### Historial
```
VENTAS
[Hoy] [Ayer] [7 días] [Todo]
3:45 p. m.      $15.000
Arroz, huevos   ◼efectivo ◼fiado · Rosa
~~2:10 p. m.  $4.000~~   ANULADA
1:05 p. m.       $2.000
Por valor       ⚠ Fecha por revisar
[ Ver más ]
```
Cada medio lleva **color y palabra**: cobrado, transferencia o deuda.

### Detalle
```
← VENTA                $15.000
hoy 3:45 p. m. · la anotó Ana
2 × Huevo $700            $1.400
0,5 lb Queso $7.000/lb    $3.500
Descuento                  −$500
──
Efectivo  $5.000     (cobrado)
Fiado    $10.000     Doña Rosa ›
[ Anular venta ]     (solo dueño, contorno deuda)
```
Anulada: sello "ANULADA" y el motivo debajo, sin tapar las cifras.

Estados vacío, carga y error: los de `SPRINT2-VENTAS.md` §2m, con la repisa vacía como fondo.

## 7. Dibujos de producto (40)

SVG propios, planos, de hasta 2 KB cada uno (≈ 60 KB en total, meta). Sin marcas ni empaques reconocibles.

| Grupo | Dibujos (clave) |
|---|---|
| Granos y abarrotes (12) | arroz, azucar, sal, panela, aceite, harina, pasta, frijol, lenteja, cafe, chocolate, caldo |
| Frescos (9) | huevo, pan, leche, queso, salchicha, pollo, mantequilla, yogur, hielo |
| Verduras (6) | papa, tomate, cebolla, platano, yuca, limon |
| Bebidas (4) | gaseosa, agua, jugo, cerveza |
| Latas y salsas (2) | atun, salsa |
| Mecato (3) | galletas, dulces, paquete |
| Aseo y hogar (4) | jabon, detergente, papelhigienico, cremadental |

Sin dibujo: **empaque genérico** con el nombre encima. El dueño elige el dibujo al crear o editar el producto; se guarda
la clave en `Product.iconKey` (texto, opcional). Una clave desconocida muestra el genérico.

## 8. Conflictos y preguntas

| # | Choque | Cómo queda |
|---|---|---|
| V1 | La dirección es de toda la app, pero D3 dice "sin cambio visual" en `/hoy`, y `/hoy`, `/fiados` e inicio de sesión son hoy tarjetas redondeadas. | El Sprint 2 la aplica a la venta, el historial, el detalle, el abono y la barra. **Decidido (Q1)**: lo demás, en el último paso del Sprint 2. |
| V2 | La barra, los botones y el foco son comunes: restilizarlos cambia también las pantallas viejas. | Estilos nuevos en componentes nuevos; solo la barra y el foco cambian en todas. |
| V3 | El catálogo de dibujos necesita un campo que no existe. | `Product.iconKey` entra en la migración del paso 1. |
| V4 | Las ventas por peso pueden dar $1.399, que no se puede devolver exacto en monedas. | **Decidido (Q2)**: el total 100 % en efectivo se redondea a $50 hacia abajo. |
| V5 | `clip-path` oculta el foco. | Resuelto en §4. |

- **Q1. Decidido: sí.** `/hoy`, `/fiados`, inicio de sesión y registro se rediseñan en el **último paso del Sprint 2**
  (paso 6 de `SPRINT2-VENTAS.md`), antes del piloto y solo en lo visual.
- **Q2. Decidido: sí.** El total 100 % en efectivo se redondea a $50, siempre hacia abajo (`SPRINT2-VENTAS.md` §2e).
