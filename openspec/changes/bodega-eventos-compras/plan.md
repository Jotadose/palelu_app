# Plan: Bodega, eventos y compras (v2)

Objetivo: que Palelu pueda (1) cargar rápido lo que sale de bodega a cada evento,
(2) cerrar el evento contando lo que vuelve, (3) obtener un informe de cierre con
ventas, costos, margen, IVA y merma, y (4) ingresar compras (boletas/facturas) que
suman stock a bodega y alimentan el costo de cada producto.

Principio rector: **la app debe ser liviana y rápida de usar en el celular**. Menos
pantallas, valores pre-rellenados, un botón principal por pantalla.

---

## 0. Diagnóstico (bugs actuales que este plan corrige)

| # | Bug | Dónde |
|---|-----|-------|
| B1 | Al crear evento / importar productos NO se descuenta stock de bodega → al cerrar y "reintegrar" el stock se duplica (50 → sacar 10 → sigue 50 → vuelven 2 → 52… o 60). | `EventContext.createEvent`, `ImportProductsToEventModal.handleImport` |
| B2 | Las ventas en evento no descuentan stock del evento: el carrito usa el id del doc de `eventInventories` pero `updateEventStock` busca `where("productId","==", id)` → nunca encuentra. Además `order.items[].productId` guarda el id del doc del evento, no el del producto. | `SalesPage.handleSubmitSale`, `EventContext.updateEventStock` |
| B3 | Cierre solo permite "reintegrar todo" o "descartar todo" por producto, sin conteo real. | `EventCloseModal` |
| B4 | Eventos cerrados muestran $0: nunca se guardan totales. | `EventContext.closeEvent` |
| B5 | `loadEventInventory` abre un `onSnapshot` que nunca se cierra (fuga, listeners duplicados). | `EventContext` |
| B6 | Merma de producto de evento usa `product.eventId` que no existe → ruta inválida. | `InventoryPage.MermaModal` |
| B7 | Logout llama `useAuth()` dentro de un callback (viola reglas de hooks). | `App.jsx:158` |
| B8 | Stock se actualiza leyendo valor y escribiendo `valor - n` (condición de carrera con 2 vendedores). | varios |
| B9 | Productos no tienen costo → imposible calcular margen. | modelo de datos |

---

## 1. Modelo de datos (Firestore, bajo `artifacts/{appId}/public/data/`)

### `products/{productId}` — BODEGA (antes "maestro")
```
name, price (venta, IVA incluido), category, imageUrl, active,
stock          // unidades en bodega
cost           // NUEVO: costo unitario promedio ponderado (CLP, lo pagado, IVA incl.)
lastCost       // NUEVO: último costo de compra
lastPurchaseAt // NUEVO
```
Productos sin `cost` se tratan como `cost = 0` y el informe lo marca ("sin costo").

### `events/{eventId}`
```
name, date (YYYY-MM-DD), status: "open" | "closed",
createdAt, createdBy, closedAt, closedBy,
copiedFromEventId?   // si se usó "copiar de evento anterior"
summary?             // NUEVO: snapshot del informe al cerrar (ver §5)
```

### `events/{eventId}/eventInventories/{productId}`  ← **id del doc = productId**
```
productId, name, price, cost, category, imageUrl,
taken      // unidades sacadas de bodega (suma de cargas)
sold       // unidades vendidas (increment en cada venta)
stock      // taken - sold - waste en vivo (lo que debería haber)
waste      // merma registrada durante el evento
returned?  // al cerrar: unidades contadas que vuelven a bodega
```
Compatibilidad: docs viejos con id aleatorio y campos `initialStock` siguen leyéndose
(`taken = taken ?? initialStock`). Los productos "exclusivos de evento" se eliminan
como concepto: crear un producto durante un evento lo crea en bodega con stock 0 y
lo carga al evento en el mismo batch (así siempre tiene productId y costo).

### `orders/{orderId}` (sin cambios de forma, solo corrección)
`items[]`: `{ productId (real, de bodega), inventoryDocId?, name, quantity, price, unitCost, subtotal }`
`unitCost` NUEVO: snapshot del costo al momento de vender.

### `purchases/{purchaseId}` — NUEVO
```
supplier, date (YYYY-MM-DD), docType: "boleta" | "factura" | "otro", docNumber,
total (lo que dice el documento), itemsTotal (suma de líneas),
photo?  // dataURL JPEG comprimido (máx ~1200px, calidad 0.6; abortar si > 700 KB)
items[]: { productId, name, quantity, unitCost, subtotal }
notes, createdBy, createdAt
```
Foto en Firestore como base64 comprimido (igual que hoy las imágenes de productos),
para no depender de Firebase Storage (requiere plan Blaze y reglas).

### `inventory_movements/{id}` (ya existe; se generaliza = kardex)
```
productId, productName, type: "compra" | "salida_evento" | "retorno_evento" |
"merma" | "merma_evento" | "ajuste" | "venta_bodega",
quantity (con signo, respecto a bodega o al evento según `location`),
location: "bodega" | "evento", eventId?, purchaseId?, unitCost?, reason?, notes,
createdBy, createdAt
```

### Regla de oro de stock
Todas las modificaciones de stock usan `increment()` dentro de `writeBatch`
(nunca leer-y-escribir). Cada operación (carga, venta, cierre, compra) es **un solo
batch**: o se aplica entera o no se aplica. Batches ≤ 500 escrituras (trocear si hace falta).

---

## 2. Módulo de cálculos puros: `src/lib/inventoryMath.js` (+ tests)

Funciones sin Firebase, testeadas con Vitest (`npm i -D vitest`, script `"test": "vitest run"`):

- `weightedAverageCost(currentStock, currentCost, qtyIn, unitCostIn)` → redondeo a entero CLP.
  Si `currentStock <= 0` → `unitCostIn`. Ej: (10, 500, 20, 600) → 567.
- `expectedRemaining(item)` → `taken - sold - waste` (mín 0).
- `closingLine(item, countedReturned)` → `{ taken, sold, returned, waste: max(0, expected - returned) + item.waste, surplus: max(0, returned - expected) }`.
- `netFromGross(gross, rate = 0.19)` → `{ net: round(gross/1.19), iva: gross - net }`.
- `buildEventSummary({ event, inventory, orders, closingLines })` → objeto `summary` (§5).
- `purchaseCheck(items, declaredTotal)` → `{ itemsTotal, diff, ok: |diff| <= 1 }`.

Tests mínimos: ejemplo de las 10 bebidas (sacar 10, vender 8, contar 2 → merma 0;
contar 1 → merma 1; contar 3 → sobrante 1), costo promedio, IVA, resumen con 2 productos
y 3 medios de pago.

---

## 3. Fase 1 — Corregir el núcleo (bugs B1–B8)

1. **`EventContext`** reescrito:
   - Un único `useEffect` para el evento abierto y otro para su inventario, ambos con
     unsubscribe correcto (B5).
   - `createEvent(name, date, lines, { copiedFromEventId })` → batch: crea evento +
     doc `eventInventories/{productId}` por línea + `increment(-qty)` en `products` +
     movimiento `salida_evento` (B1).
   - `addToEvent(lines)` → misma lógica para cargas adicionales con el evento abierto
     (si el doc existe: `increment` en `taken` y `stock`).
   - `returnToWarehouse(productId, qty)` durante el evento (por si se llevó de más):
     inverso de lo anterior.
   - `closeEvent(eventId, countedByProductId, orders)` → ver §5.
   - Eliminar `updateEventStock`; la venta lo hace en su propio batch.
2. **`SalesPage`**: productos del evento llevan `productId` y `inventoryDocId`.
   El batch de la venta: crea orden + `increment(-q)` en `stock` y `increment(q)` en
   `sold` del doc del evento (o `increment(-q)` en `products` si no hay evento) (B2, B8).
   `order.items[].productId` = id real de bodega; `unitCost` del producto.
   Sin evento abierto se sigue vendiendo desde bodega (+ movimiento `venta_bodega`).
3. **`MermaModal`**: recibir `eventId` explícito; usar `increment`; tipo `merma_evento`
   con `waste += q` en el doc del evento (B6).
4. **`App.jsx`**: logout con `const { logout } = useAuth()` al nivel del componente (B7).
5. Borrar `src/App.jsx.backup` (código muerto, sigue en git).
6. Dejar `npm run lint` sin errores en los archivos tocados (idealmente en todo el repo).

Commit: `fix: stock consistente entre bodega, eventos y ventas`

---

## 4. Fase 2 — Costos y Compras

1. **Formulario de producto** (`ProductForm`): campo "Costo unitario" opcional; mostrar
   margen % en vivo (`(price - cost) / price`). En la lista de bodega, badge "sin costo"
   si `cost` falta.
2. **Nueva página `PurchasesPage.jsx`** (pestaña "Compras" en nav móvil y escritorio):
   - Lista de compras recientes (fecha, proveedor, nº doc, total, miniatura foto).
     Tocar una → detalle de solo lectura con la foto grande.
   - Botón principal "➕ Nueva compra" → `PurchaseModal` (fullscreen móvil), **una sola
     pantalla con scroll**:
     1. Proveedor (input con `<datalist>` de proveedores usados antes), fecha (hoy por
        defecto), tipo (chips Boleta/Factura/Otro), nº documento, total del documento.
     2. 📷 "Foto de la boleta" (`<input type="file" accept="image/*" capture="environment">`),
        comprimida.
     3. Líneas: buscador de producto → al elegir agrega línea con cantidad (−/+ y input)
        y costo unitario (pre-rellenado con `lastCost`). Opción "Ingresar total de la
        línea" que calcula el unitario (las boletas suelen traer total por línea).
        "＋ Producto nuevo" crea producto inline (nombre, categoría, precio de venta).
     4. Barra fija inferior: suma de líneas vs total del documento (verde si cuadra,
        ámbar con la diferencia si no; permite guardar igual con confirmación).
     5. "Guardar compra" → un batch: doc `purchases`, por línea `increment(qty)` en
        `stock`, `cost` = promedio ponderado (calculado con el stock/cost leídos justo
        antes; aceptable), `lastCost`, `lastPurchaseAt`, movimiento `compra`.
   - Guardar borrador en `localStorage` mientras se llena (no perder datos si se cierra).
3. Anular compra: botón en el detalle → batch inverso (`increment(-qty)`, movimiento
   `ajuste`, `purchase.status = "voided"`). No recalcula costo promedio (se documenta).

Commit: `feat: compras con boleta, costo promedio y kardex`

---

## 5. Fase 3 — Carga rápida y cierre por conteo

### Carga rápida (reemplaza `EventCreateModal` + `ImportProductsToEventModal`)
`EventLoadModal` con modo "crear" o "agregar a evento abierto":
- Paso único: nombre + fecha arriba (solo en crear), luego lista de **todos** los
  productos activos de bodega agrupados por categoría, buscador, y por fila:
  nombre · "en bodega: N" · stepper −/[n]/+ (máx = stock de bodega).
- Botón "📋 Copiar de evento anterior": selector de eventos cerrados → rellena con lo
  que se llevó (`taken`) ese evento, recortado al stock disponible (avisar si se recortó).
- Filtro "Solo seleccionados". Contador sticky: "12 productos · 148 unidades".
- Confirmar → `createEvent` / `addToEvent` (un batch).

### Cierre por conteo (`EventCloseModal` reescrito)
- Una fila por producto del evento:
  `Bebida 350cc — llevaste 10 · vendiste 8 · volvieron [ 2 ]`
  El input viene pre-rellenado con `expectedRemaining`. Si el usuario cambia el valor:
  muestra "merma 1" (rojo) o "sobran 1" (ámbar) al lado.
- Botón "Todo cuadra" no necesario: los valores ya vienen correctos; un solo botón
  "Cerrar y devolver a bodega".
- Confirmación breve con totales (unidades que vuelven, merma, ventas $).
- Batch de cierre:
  - por producto: `products.stock increment(returned)`, movimiento `retorno_evento`;
    si merma > 0 movimiento `merma_evento`; si sobrante > 0 movimiento `ajuste`.
  - doc del evento: `status: "closed"`, `closedAt`, `closedBy`, `summary`.
  - doc de inventario del evento: `returned`, `waste` final.

### `summary` guardado en el evento
```
generatedAt,
sales: { gross, net, iva, orders, avgTicket,
         byPayment: { efectivo, transferencia, tarjeta } },
cost: { soldCost, wasteCost },
margin: { gross: net - soldCost, pct },          // margen sobre neto
profit: gross - soldCost - wasteCost,            // ganancia simple (bruto - costos)
units: { taken, sold, returned, waste, surplus },
items: [{ productId, name, price, cost, taken, sold, returned, waste,
          revenue, soldCost, margin, share /* % de las ventas del evento */ }],
missingCost: [productId...]
```
Ventas e ítems vendidos se calculan desde `orders where eventId == id` (fuente de
verdad monetaria); unidades desde el inventario del evento.

Commit: `feat: carga rápida y cierre por conteo de eventos`

---

## 6. Fase 4 — Informe de cierre

`EventReport.jsx` (página/modal accesible desde: el cierre recién hecho, la lista de
eventos cerrados en `EventsPage` y `ReportsPage` al elegir un evento cerrado).
Lee `event.summary` (eventos viejos sin summary: se calcula al vuelo desde orders).

Secciones:
1. Encabezado: nombre, fecha, duración (createdAt→closedAt).
2. KPIs: Ventas brutas · Neto · IVA 19% · Costo de lo vendido · Margen ($ y %) ·
   Merma ($) · Ganancia · Nº ventas · Ticket promedio.
3. Medios de pago: barras horizontales simples (CSS, sin librería).
4. Tabla por producto: Producto · Llevé · Vendí · Volvió · Merma · Ventas $ · Costo $ ·
   Margen $ · % del total. Ordenada por ventas. Fila de totales.
5. Avisos: productos sin costo, sobrantes, diferencias.
6. Acciones: "🖨️ Imprimir / PDF" (`window.print()` + CSS `@media print` que oculta nav)
   y "📋 Copiar resumen" (texto plano para WhatsApp).

`EventsPage`: eventos cerrados muestran ventas y ganancia desde `summary`; tocar → informe.
`ReportsPage`: si el evento está cerrado, renderiza `EventReport`; si está abierto,
las métricas en vivo actuales.

> El diseño final del informe se ajustará al prototipo del usuario cuando lo comparta;
> la estructura de `summary` ya contiene los datos necesarios.

Commit: `feat: informe de cierre de evento`

---

## 7. Fase 5 — Pulido UX

- Renombrar en la UI "Maestro" → "Bodega".
- Nav: Venta · Bodega · Eventos · Compras · Caja (móvil); Reportes en escritorio y
  accesible desde Eventos en móvil.
- `InventoryPage` vista evento: mostrar taken/sold/stock y botones "Cargar más" y
  "Devolver a bodega".
- Estados vacíos y de carga coherentes; deshabilitar botones durante batches.
- Montos siempre con `toLocaleString("es-CL")` y prefijo `$`.

Commit: `chore: pulido de UI bodega/eventos`

---

## 8. Verificación

- `npm run test` (Vitest) verde.
- `npm run lint` sin errores.
- `npm run build` OK.
- Revisión manual del flujo con el ejemplo: bodega 50 bebidas → evento lleva 10 →
  bodega 40 → vender 8 → evento stock 2, sold 8 → cerrar contando 2 → bodega 42,
  summary.units = {taken 10, sold 8, returned 2, waste 0}.
- Compra: 20 bebidas a $600 con stock 42 a costo $500 → stock 62, costo 532.

## Fuera de alcance
- Migración automática de datos viejos (se leen con compatibilidad).
- Reglas de seguridad de Firestore (no están en el repo).
- OCR de boletas.
- Registrar la compra como egreso de caja (posible siguiente paso).
