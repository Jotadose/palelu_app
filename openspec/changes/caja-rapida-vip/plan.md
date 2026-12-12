# Plan Sprint 2: Caja rápida (Sector VIP)

Base: rama `feature/bodega-eventos-compras` (Sprint 1). Esta rama: `feature/caja-rapida-vip`.

Objetivo: en el Sector VIP (p. ej. CDLS) se cobra en una caja con **lector de código
de barras**, se entrega una **comanda impresa** con un número grande, y el pedido se
retira con esa comanda. En el entretiempo hay ~15 minutos: cada venta debe tomar
segundos y **no debe depender de la señal** del estadio.

Hardware aún no comprado; todo debe funcionar y poder probarse sin él:
- Lector = teclado (USB/Bluetooth HID): escribe el código muy rápido y envía Enter.
  Se prueba tecleando el código + Enter.
- Impresora térmica 58/80 mm: se imprime con `window.print()` y CSS de ticket.
  Se prueba con "Guardar como PDF". (En PC: Chrome con `--kiosk-printing` imprime sin
  diálogo; en Android: impresora Bluetooth + app RawBT como impresora del sistema.)

Principios: liviano, botones grandes, un toque por acción, todo configurable por
dispositivo (cada caja es un celular/tablet/PC distinto).

---

## 1. Funcionar sin conexión (prioridad 1)

- En `App.jsx`, reemplazar `getFirestore(app)` por, una sola vez antes de cualquier uso:
  `initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) })`.
  Todas las demás llamadas `getFirestore(app)` siguen funcionando (devuelven la misma
  instancia). Si `initializeFirestore` falla (navegador sin IndexedDB), caer a `getFirestore`.
- Las ventas ya son `writeBatch` + `increment()` → se encolan offline y se sincronizan
  solas. **Prohibido** usar `runTransaction` o lecturas obligatorias del servidor en el
  camino de una venta (las transacciones fallan sin conexión).
- `src/hooks/useConnectionStatus.js`: `navigator.onLine` + eventos online/offline, y
  número de ventas pendientes de subir: `onSnapshot` de las órdenes de hoy con
  `{ includeMetadataChanges: true }` contando `doc.metadata.hasPendingWrites`.
- Indicador en el header (todas las páginas): punto verde "En línea"; ámbar
  "Sin conexión · 3 ventas por subir"; al volver la señal, "Sincronizando…" → verde.
- Probar en DevTools → Network → Offline: vender 3 veces, recargar NO es requisito,
  volver online y ver que suben.

## 2. Configuración del dispositivo

`src/lib/deviceSettings.js` (localStorage, con try/catch y valores por defecto) +
pantalla `DeviceSettingsModal` (ícono engranaje en el header):
```
cajaLetter: "A"        // letra de esta caja (A–Z) para numerar comandas
printEnabled: true
autoPrint: true        // imprimir al confirmar la venta, sin preguntar
copies: 1 | 2          // 2 = copia cliente + copia "ENTREGA"
paperWidth: "80" | "58"
showDeliveryQueue: false
```
Hook `useDeviceSettings()` que expone settings y `update(partial)`.

## 3. Número de comanda (funciona offline)

- Formato `A-017`: letra de la caja + correlativo de 3 dígitos.
- Correlativo en localStorage por dispositivo y por evento: clave
  `palelu.ticketSeq.<eventId|"bodega">.<yyyy-mm-dd>`; se incrementa al confirmar cada venta.
  Sin servidor → sin transacciones → funciona offline. Dos cajas no chocan porque
  tienen letras distintas (la configuración advierte si la letra no se ha cambiado de "A").
- `order.ticket = "A-017"`, además del `orderNumber` actual (se conserva).
- Funciones puras en `src/lib/ticket.js` con tests: `nextTicket(letter, lastSeq)`,
  `formatTicket(letter, seq)` (rellena con ceros, pasa de 999 a 1000 sin romperse).

## 4. Lector de código de barras

- Producto: nuevo campo `barcode` (string, opcional) en `ProductForm`, con botón
  "Escanear": enfoca el input para que el lector escriba ahí. Validar que no exista
  otro producto activo con el mismo código (aviso, no bloqueo duro). Mostrar el código
  en la lista de bodega.
- Productos del evento: al cargar un producto a un evento, copiar `barcode` al doc
  `eventInventories` (en `createEvent`/`addToEvent`/`createProductForEvent`). Si un
  doc del evento no lo tiene, resolver por `productId` contra bodega en memoria.
- `src/hooks/useBarcodeScanner.js`: escucha `keydown` en `window` mientras la caja está
  abierta. Acumula caracteres que llegan con < 50 ms entre sí; al recibir Enter con
  ≥ 4 caracteres acumulados → `onScan(code)`. Ignora si el foco está en un input que
  NO sea el buscador de la caja (para no robar lo que se escribe en otros campos).
  Lógica pura de detección en `src/lib/scanBuffer.js` con tests (secuencia rápida →
  código; tecleo humano lento → nada; Enter sin buffer → nada).
- En la caja: `onScan` busca por `barcode` en los productos disponibles → suma 1 al
  carrito + feedback (vibración corta `navigator.vibrate?.(30)` y destello en la tarjeta).
  No encontrado → toast "Código 7801234567890 no asignado" con acción "Asignar a un
  producto" (abre selector de producto y guarda el `barcode` en bodega).
- El buscador de la caja también acepta un código pegado/tecleado + Enter.

## 5. Caja más rápida

Mejoras sobre `SalesForm` (no crear una segunda caja):
- Orden de la grilla: primero los más vendidos del evento actual (contar en las órdenes
  del evento ya cargadas; si no hay evento, de hoy), luego alfabético. Tarjetas grandes
  (mín. 44 px de alto el botón), nombre + precio + stock.
- Cobro en un toque: tres botones grandes en el pie del carrito
  "Efectivo · Tarjeta · Transferencia" que **cobran directamente** (reemplazan el
  selector + botón "Confirmar"). Tarjeta y transferencia confirman sin modal.
- Efectivo: el modal de vuelto existente gana botones de monto rápido
  ("Exacto", y los billetes que cubran el total: $1.000, $2.000, $5.000, $10.000,
  $20.000), y Enter confirma.
- Tras confirmar: imprime (si `autoPrint`) y deja la caja **lista para la siguiente
  venta** con el carrito vacío, mostrando un aviso compacto "A-017 · $7.500 · vuelto
  $2.500" durante 4 s con botón "Reimprimir". Sin pantalla intermedia de confirmación
  cuando `autoPrint` está activo (si no, se mantiene la actual).
- Atajos de teclado en PC: Esc vacía el carrito (con confirmación dentro de la página),
  F1 efectivo, F2 tarjeta, F3 transferencia.

## 6. Comanda impresa

- `src/components/TicketPrint.jsx`: área fuera de pantalla que solo se ve al imprimir
  (`@media print` oculta todo lo demás; `@page { size: 80mm auto; margin: 0 }` o 58mm
  según configuración; fuente monoespaciada del sistema, negro sobre blanco).
- Contenido copia CLIENTE: "PALELU", nombre del evento, número `A-017` muy grande,
  fecha y hora, líneas `2 x Bebida 350cc ..... $3.000`, total, medio de pago,
  recibido/vuelto si es efectivo, "Retira tu pedido con esta comanda".
- Copia ENTREGA (si `copies === 2`): número gigante, hora, ítems con cantidad en
  grande, sin precios. Salto de página entre copias.
- `printTicket(order, settings)` en `src/lib/printTicket.js`: pone la orden en el
  área de impresión, llama `window.print()` en el siguiente frame. Función pura
  `ticketLines(order, width)` con tests (ancho 32 col para 58 mm, 48 col para 80 mm,
  nombres largos se recortan, montos alineados a la derecha, formato es-CL).
- "Reimprimir" disponible en el aviso post-venta y en la lista de ventas del día.

## 7. Cola de entrega (opcional por dispositivo)

Para cuando una persona cobra y otra entrega:
- `order.deliveryStatus: "pendiente" | "entregado"` (`"pendiente"` al crear la venta
  si `showDeliveryQueue` está activo en la caja que vende; si no, no se setea) y
  `deliveredAt`.
- Página/vista "Entregas" (visible en nav solo si `showDeliveryQueue`): tarjetas grandes
  con el número de comanda e ítems, más antiguas primero, botón "Entregado" (un
  `updateDoc`, funciona offline). Buscador por número. Filtra por evento activo.

## 8. Verificación

- Tests (Vitest): `ticket.js`, `scanBuffer.js`, `ticketLines`.
- `npm run test`, `npm run lint` (0 errores), `npm run build` antes de cada commit.
- Manual (documentar en el informe final, no se puede ejecutar aquí sin Firebase):
  1. Asignar código a un producto; en la caja teclear el código rápido + Enter → se suma.
  2. Venta en efectivo con "$10.000" → aviso con vuelto, se abre impresión con ticket
     80 mm (Guardar como PDF) con número A-001; la siguiente es A-002.
  3. DevTools Offline: 3 ventas → indicador ámbar "3 ventas por subir" → online → verde.

## Commits
1. `feat: modo sin conexión e indicador de sincronización`
2. `feat: configuración del dispositivo y número de comanda`
3. `feat: lector de código de barras en bodega y caja`
4. `feat: cobro en un toque y montos rápidos de efectivo`
5. `feat: impresión de comanda térmica 58/80 mm`
6. `feat: cola de entrega por comanda`

## Fuera de alcance
- Integración con Mercado Pago Point (pendiente confirmar modelo y plan Blaze).
- Escaneo con cámara del celular (BarcodeDetector) — posible siguiente sprint.
- Impresión ESC/POS directa por WebUSB/WebBluetooth.
- Pedidos al asiento.
