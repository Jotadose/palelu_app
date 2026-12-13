# Plan Sprint 4: Caja unificada (Venta + Caja en un solo módulo)

Base: `main` (incluye sprints 1–3). Rama: `feature/caja-unificada`.

Problema: "Venta" y "Caja" son dos pestañas pero para el usuario son lo mismo:
abrir caja → vender → anotar gastos → cerrar y cuadrar. Además la sesión de caja es
**una sola global** (`where status == "open" limit 1`), no sabe de qué evento es, y
el cierre solo cuenta efectivo.

Objetivo: **un solo módulo "Caja"**, una sesión por dispositivo (caja A, B…),
ligada al evento, con cuadre de efectivo y de máquinas, que alimenta el informe
financiero.

---

## 1. Modelo de datos

### `cash_sessions/{id}` (se amplía)
```
deviceId          // id aleatorio del dispositivo (localStorage "palelu.deviceId")
cajaLetter        // de la configuración del dispositivo
eventId, eventName  // evento abierto al momento de abrir (null si no hay)
openedAt, openedBy, initialCash, status: "open" | "closed",
closedAt, closedBy,
count: { mode: "billetes" | "total", denominations?: {20000: n, ...}, cash },
machines: { declared, registered }      // cierre del Point vs ventas con tarjeta
expected: { cash, card, transfer },
difference: { cash, card },
totals: { efectivo, tarjeta, transferencia, ventas, gastos, retiros, ingresos },
notes
```
Compatibilidad: sesiones viejas sin `deviceId` se siguen leyendo (historial) y, si
hay una abierta, la pantalla ofrece "Hay una caja antigua abierta → Cerrarla".

### `cash_movements/{id}` (se amplía)
```
sessionId, eventId, cajaLetter,
type: "expense" | "retiro" | "ingreso",   // retiro = efectivo sacado a resguardo
amount, description, category, addedBy, createdAt
```

### `orders` (sin cambio de forma)
`sessionId` ya existe; ahora siempre es la sesión del dispositivo.

## 2. Cálculos puros: `src/lib/cashMath.js` (ya existe: ampliar) + tests
- `DENOMINATIONS = [20000, 10000, 5000, 2000, 1000, 500, 100, 50, 10]`
- `countCash(denominations)` → total.
- `sessionTotals(orders, movements)` → `{ efectivo, tarjeta, transferencia, ventas, gastos, retiros, ingresos }`
  (ignora órdenes anuladas si existe `status: "voided"`).
- `expectedCash(initialCash, totals)` = inicial + efectivo + ingresos − gastos − retiros.
- `sessionClosing({ initialCash, totals, countedCash, declaredMachines })` →
  `{ expected, difference: { cash, card } }`.
- `eventCashSummary(closedSessions)` → por evento: efectivo real
  (`countedCash − initialCash + gastos + retiros − ingresos`, es decir las ventas en
  efectivo reales según el arqueo), máquinas declaradas (suma de `machines.declared`,
  o tarjeta registrada si no se declaró), transferencia registrada, nº de cajas.
Tests con ejemplo: inicial 50.000, ventas efectivo 385.000, gasto 10.000, retiro
200.000 → esperado 225.000; contado 224.000 → diferencia −1.000; efectivo real
del evento = 224.000 − 50.000 + 10.000 + 200.000 = 384.000.

## 3. `CashSessionContext` reescrito
- `deviceId` estable (crear si no existe).
- Escucha **la sesión abierta de este dispositivo**: `where("deviceId","==",id)`,
  `where("status","==","open")` → si requiere índice compuesto, usar solo
  `where("deviceId","==",id)` y filtrar status en el cliente (preferido: sin índices).
- Además expone `legacyOpenSession` (sesión abierta sin deviceId) para ofrecer cerrarla.
- `openSession(initialCash)`: id generado en cliente (`doc(collection(...))`) +
  `setDoc` **sin await bloqueante** (offline-safe, igual que la venta); guarda
  `cajaLetter`, `eventId`, `eventName` del evento abierto.
- `addMovement(type, amount, description, category)`: offline-safe, con `eventId` y `cajaLetter`.
- `closeSession({ count, declaredMachines, notes })`: calcula con `cashMath`, actualiza
  la sesión. Offline-safe.
- `sessionOrders`, `sessionMovements`, `totals`, `expectedCash` en vivo.
- Último fondo inicial usado guardado en localStorage para pre-rellenar.

## 4. Página única `CajaPage` (reemplaza `SalesPage` como página y `CashRegisterPage`)

### Sin caja abierta en este dispositivo
Pantalla simple: "Caja B · Evento: Colo-Colo vs U. Católica" (o "Sin evento"),
campo **Fondo inicial** (pre-rellenado con el último), botón grande **Abrir caja**.
Si hay sesión antigua global abierta: aviso con botón para cerrarla (va al cierre).

### Con caja abierta
La **terminal de venta es la pantalla principal** (el `SalesForm` actual, ya no dentro
de un modal; reutilizar el componente y sus funciones de sprint 2: lector, cobro en un
toque, comanda, aviso post-venta). Barra superior compacta:
`Caja B · Colo-Colo vs UC · Efectivo en caja $225.000` y botones:
- **Gasto** (modal existente adaptado: tipo Gasto / Retiro / Ingreso, monto, descripción).
- **Turno** → panel/hoja con: ventas del turno (lista con reimprimir, de sprint 2),
  movimientos, totales por medio de pago, top productos (lo que hoy muestra el
  dashboard de `SalesPage`).
- **Cerrar caja** → flujo de cierre.

### Cierre de caja (modal fullscreen móvil)
1. **Efectivo**: toggle "Contar por billetes" (filas por denominación con −/+ y
   cantidad, total en vivo) o "Ingresar total". Muestra esperado y diferencia en vivo
   (verde si 0, ámbar si sobra, rojo si falta).
2. **Máquinas**: "Total del cierre del Point" (pre-rellenado con la tarjeta registrada)
   → diferencia con lo registrado.
3. **Transferencias**: solo informativo.
4. Notas. Botón **Cerrar caja** → guarda y muestra resumen (con botón "Copiar resumen"
   para WhatsApp: caja, evento, inicial, ventas por medio, gastos, retiros, contado,
   diferencias).

### Historial
En la pantalla "sin caja abierta", sección "Cierres anteriores": últimas 20 sesiones de
cualquier dispositivo (caja, evento, fecha, ventas, diferencia de efectivo coloreada).
Tocar → resumen de solo lectura.

## 5. Navegación
- Pestañas: **Caja** · Bodega · Eventos · Compras · (Reportes escritorio) · (Entregas
  si activado). Se elimina "Venta"; la página inicial es Caja.
- Borrar `CashRegisterPage.jsx` y el contenedor de `SalesPage.jsx` que ya no se usen
  (mover `SalesForm` y sus subcomponentes a `src/components/caja/`). Sin código muerto.

## 6. Integración con eventos e informe financiero
- `fetchEventExpenses(event)`: usar `cash_movements where eventId == id` y
  `type == "expense"` (filtrar tipo en cliente si evita índice). Mantener la
  heurística por hora **solo** para movimientos sin `eventId` (datos viejos).
- Informe financiero: `fromSales` se mantiene; nuevo `fromCaja` con
  `eventCashSummary` de las sesiones cerradas del evento. Si hay sesiones cerradas, el
  pre-relleno usa **efectivo real del arqueo** y **máquinas declaradas**; la pista bajo
  cada campo muestra "según ventas: $X · según caja: $Y" cuando difieren.
- Retiros e ingresos NO son gastos del informe (son movimientos de efectivo).
- Cerrar evento con cajas abiertas de ese evento: aviso "Hay 2 cajas abiertas (A, B):
  ciérralas primero para usar el arqueo real" con opción de continuar igual.

## 7. Verificación
- Tests de `cashMath` (ejemplo de §2), lint 0 errores, build.
- Manual: abrir caja A con $50.000 → vender en efectivo/tarjeta → gasto $10.000 →
  retiro $200.000 → cerrar contando por billetes → diferencia correcta → cerrar evento →
  informe con efectivo real y máquinas declaradas y el gasto como línea extra.
- Offline: abrir caja, vender y anotar gasto sin conexión → todo se sube al volver.

## Commits
1. `feat: sesiones de caja por dispositivo ligadas al evento`
2. `feat: módulo Caja único con terminal de venta`
3. `feat: cierre de caja con arqueo por billetes y cuadre de máquinas`
4. `feat: historial de cajas e integración con informe financiero`
