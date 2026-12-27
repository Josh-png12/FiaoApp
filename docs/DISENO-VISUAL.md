# Dirección visual — "los objetos de la tienda"

Dirección del dueño del producto. Este documento la deja escrita, con las mediciones y las pantallas que faltaban.
La referencia aprobada es `prototipo-vender.html` con sus dos capturas, fuera del repo (`../referencia-diseno/`).

**Si el prototipo y este documento difieren:** manda el **prototipo** en el precio sobre la repisa, el botón de quitar arriba
a la derecha (área de 48 px), el número de cantidad arriba a la izquierda, los billetes de color fuerte y los botones directos
de **Fiar** y **Transferencia** (no hay "Otra forma de pago"). Manda este **documento** en los colores corregidos por
contraste, el contorno de 2 px en amarillo y rosa sobre fondos claros, el foco visible y la calculadora con 7-8-9 arriba.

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
| Asap Condensed 700 | textos | 22.052 B |
| Asap Condensed 800 | cifras, teclas y billetes | 22.340 B |
| **Total en la venta** | | **68.228 B ≈ 67 KB** |
| Kalam 700 | **solo** el cuaderno (llega con fiar) | 21.964 B |

- Archivos de los paquetes `@fontsource` (Ranchers y Asap Condensed). El subconjunto `latin` cubre el español.
- Con `next/font/local`: archivos en `app/fonts/` (con las licencias), `variable` por fuente y `display: "swap"`. Las
  variables se ponen en el marco de la app, no en el inicio de sesión. Nada se pide a servidores externos.

## 4. Formas recortadas y foco

`clip-path` recorta también el contorno de foco. Por eso **nunca se aplica al elemento que recibe el foco**: se aplica a un
`::before` de fondo. El botón conserva su rectángulo completo (área táctil ≥ 48 px) y su contorno.

Foco doble, visible sobre cualquier fondo: `outline: 3px solid #12182B` más un anillo interior `#FCFDFF`
(texto sobre pared 10,60; papel sobre repisa 8,75 y sobre base 5,72). Reemplaza el azul actual de `globals.css`.

Bordes irregulares con `polygon()` de pocos puntos y SVG en línea. Sin imágenes rasterizadas ni texturas.

## 5. Estante a 320 px

```
  ④        [−]     ← número (cambia la cantidad) y quitar, 48 px cada uno
     dibujo 82 px
 ══════════════    ← la tabla empieza en el precio
     [$2.200]      ← cartulina un poco torcida
     Arroz lb      ← hasta 2 líneas
```
Tres columnas iguales, sin márgenes entre ellas (≈106 px a 320). Número y quitar solo si la cantidad es mayor que 0; caben
lado a lado. Precios de 8 caracteres o más bajan de tamaño. Falta comprobarlo en un celular.

## 5b. Tamaños (un solo árbol de componentes, del celular hacia arriba)

Revisado en 320, 390, 768, 1024 y 1440 px de ancho y en horizontal 667×375.

- **Vender desde 768 px** (o celular acostado: ≥ 600 px de ancho y ≤ 500 de alto, variante `ancho`): estante a la
  izquierda y la cuenta a la derecha, con líneas, total y cobro siempre visibles.
- **Más productos por repisa** según el ancho (mínimo 3, ~128 px cada uno); los dibujos no se estiran.
- **Navegación**: abajo en celular y a un lado desde 1024 px. En vender no hay barra: tiene su flecha para volver.
- Las pantallas viejas conservan su columna angosta hasta el paso 6.
- Las hojas de la tienda son una ventana centrada en pantalla ancha, con el foco atrapado, Escape y retorno del foco.
- **Teclado físico**: números y Borrar en la calculadora. Enter no cobra desde el buscador y, sostenido, no repite un
  cobro.

## 6. Pantallas

Barra visible en todas menos en `/ventas/nueva`, que tiene flecha para volver (D14), cuatro columnas:
```
[ Hoy ] [ Fiados ] [ (＋) VENDER ] [ Ventas ]
```
Iconos SVG propios, no emojis.

### Vender
```
[←]  Letrero de la tienda        [ Solo el valor ]  ← rosa
[ Buscar producto ]
  dibujos sobre repisas (frecuentes primero)
▔▔▔▔▔▔▔▔ base roja ondulada ▔▔▔▔▔▔▔▔
  Son                                    $7.300
  [ Cobrar en efectivo ]                        ← amarillo
  [ Fiar ]        [ Transferencia ]             ← directos (llegan en el 3b)
```
Vacío: "Toca lo que se lleva". Buscar filtra mientras se escribe, sin tildes y con la ñ como n. Sin resultados:
"No hay «aguacate». Véndelo por valor".

### Venta por valor: calculadora
```
┌ ¿Cuánto vale todo?   $2.000 ┐
 [7][8][9]
 [4][5][6]
 [1][2][3]
 [000][0][Borrar]
[ COBRAR EN EFECTIVO ]
```
Solo pesos enteros. El letrero queda arriba y el botón rosa dice "Productos".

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
Tocar **Cobrar en efectivo** guarda la venta. Luego, sobre fondo cobrado:
```
¡Listo!                               ✔
Cobraste en efectivo
$7.300
¿Con qué te pagó?                [ Borrar ]
[10.000] [20.000] [50.000]      ← se ELIGE una (reemplaza la anterior)
[100.000] [ Otro valor ]
┌ Devuélvele              $2.700 ┐  ← amarillo
└ [2.000] (500) (200)            ┘
▔▔▔ [ Otra venta ] ▔▔▔
```
Se puede tocar **Otra venta** sin decir con cuánto pagó. Lo recibido y el cambio **no se guardan**.

- **Sugerencias** (`sugerenciasPago`): 1.000, 2.000, 5.000, 10.000, 20.000, 50.000, 100.000 y el total subido al
  siguiente múltiplo de 5.000, 10.000, 50.000 y 100.000; solo mayores que el total, sin repetir, de menor a mayor,
  máximo 5. Lo que no existe como billete o moneda va en cartulina blanca.
- Tocar una opción la **selecciona** (contorno, marca y `aria-pressed`); no suma.
- **Otro valor** abre la calculadora con "¿Cuánto te dio?", "Volver" y "Listo". Queda "Te dio $X" y se puede corregir.
- Menos que la venta: "Faltan $X", sin tono de error (la venta ya quedó anotada). Igual: "Está completo".

Desglose: el mayor primero entre 100.000, 50.000, 20.000, 10.000, 5.000, 2.000 (billetes) y 1.000, 500, 200, 100, 50
(monedas). Una venta 100 % en efectivo ya llega redondeada a $50, **hacia abajo** (`SPRINT2-VENTAS.md` §2e). Si el
cambio no es múltiplo de $50 (venta mixta, venta de menos de $50), se muestra **hacia arriba** al siguiente múltiplo, a
favor del cliente: con $1.399 en efectivo de una venta mixta y $2.000 recibidos, "Devuélvele $650" (exacto serían $601).

Billetes y monedas son **formas propias** (rectángulo y círculo) con el valor escrito; no imitan los reales. Colores
fuertes del prototipo; contraste comprobado en `lib/billetes.test.ts`.

| Valor | Relleno | Texto |
|---|---|---|
| 100.000 | `#125C31` | blanco |
| 50.000 | `#6B3FA0` | blanco |
| 20.000 | `#AD4A0B` | blanco |
| 10.000 | `#B3261E` | blanco |
| 5.000 | `#7A5230` | blanco |
| 2.000 | `#2B5AA0` | blanco |
| monedas 1.000 y 500 | `#E3C27A` | oscuro |
| monedas 200, 100 y 50 | `#D5DAE0` | oscuro |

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

Estados vacío, carga y error: los de `SPRINT2-VENTAS.md` §2m.

## 7. Dibujos y empaques

Una tienda de barrio vende de todo (también ferretería y papelería): **se canceló la lista de 40 dibujos**. Hay 9
dibujos propios y 10 formas de empaque. Sin marcas ni empaques reconocibles.

| | Claves de `Product.iconKey` |
|---|---|
| Dibujos (9) | huevo, gaseosa, pan, arroz, leche, paquete (mecato), panela, cafe, jabon |
| Formas (10) | bolsa, botella, lata, caja, frasco, empaque (paquete), barra, rollo, suelto, herramienta |

La forma "paquete" tiene la clave `empaque` porque `paquete` ya era el dibujo del mecato.

- **Sin `iconKey`** (o con una clave que ya no existe): `formaPorNombre` deduce la forma por las palabras del nombre;
  si no reconoce nada, caja.
- **Color**: sale del id del producto, de una paleta corta (`lib/formas.ts`) con contraste comprobado y sin el amarillo.
- **Etiqueta**: la primera palabra del nombre si cabe entera (hasta 9 letras); si no, las iniciales. Nunca se parten
  palabras.
- **Crear producto**: a la vista solo nombre y precio; dibujo, existencias y costo van en "Más datos", cerrado.
- **Hojas nuevas** (cantidad, producto, confirmar): papel recortado y botones de cartulina. Las de las pantallas viejas
  cambian en el paso 6.

## 8. Conflictos y preguntas

| # | Choque | Cómo queda |
|---|---|---|
| V1 | La dirección es de toda la app, pero D3 dice "sin cambio visual" en `/hoy`, y `/hoy`, `/fiados` e inicio de sesión son hoy tarjetas redondeadas. | El Sprint 2 la aplica a la venta, el historial, el detalle, el abono y la barra. **Decidido (Q1)**: lo demás, en el último paso del Sprint 2. |
| V2 | La barra, los botones y el foco son comunes: restilizarlos cambia también las pantallas viejas. | Estilos nuevos en componentes nuevos; solo la barra y el foco cambian en todas. |
| V3 | El catálogo de dibujos necesita un campo que no existe. | `Product.iconKey` entró en la migración del paso 1. |
| V4 | Las ventas por peso pueden dar $1.399, que no se puede devolver exacto en monedas. | **Decidido (Q2)**: el total 100 % en efectivo se redondea a $50 hacia abajo. |
| V5 | `clip-path` oculta el foco. | Resuelto en §4. |

- **Q1. Decidido: sí.** `/hoy`, `/fiados`, inicio de sesión y registro se rediseñan en el **último paso del Sprint 2**
  (paso 6 de `SPRINT2-VENTAS.md`), antes del piloto y solo en lo visual.
- **Q2. Decidido: sí.** El total 100 % en efectivo se redondea a $50, siempre hacia abajo (`SPRINT2-VENTAS.md` §2e).
