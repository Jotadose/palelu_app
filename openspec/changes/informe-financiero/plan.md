# Plan Sprint 3: Informe financiero del partido

Base: rama `feature/caja-rapida-vip`. Esta rama: `feature/informe-financiero`.

El usuario ya usa una calculadora propia ("Informe Financiero", estilo oscuro) que
llena a mano después de cada partido y envía por WhatsApp. Objetivo: que la app la
genere **sola** al cerrar el evento, rellenada con las ventas registradas, manteniendo
**exactamente** sus fórmulas y su texto, y permitiendo corregir cualquier valor.

## 1. Fórmulas (idénticas a la calculadora del usuario)

Entradas:
```
efectivo, maquinas            // ingresos ($ enteros CLP)
transferencia                 // NUEVO: ingreso aparte (la app lo registra); sin IVA máquinas
gastosFijos, bencina, gastoProrrateado
pctIVA = 15.9                 // % sobre máquinas (factor simplificado de 19/119)
pctInversion = 47             // % del margen base
socios = ["Socio 1", "Socio 2"]  // reparto 50/50 del margen de ganancia
```
Cálculo (`src/lib/finance.js`, función pura `financeReport(input)`):
```
ivaMaquinas      = round(maquinas * pctIVA / 100)
totalIngresos    = efectivo + maquinas + transferencia
totalGastos      = gastosFijos + bencina + gastoProrrateado + ivaMaquinas
margenBase       = totalIngresos - totalGastos
margenInversion  = round(margenBase * pctInversion / 100)
margenGanancia   = margenBase - margenInversion
parteSocio1      = round(margenGanancia * 0.5)
parteSocio2      = margenGanancia - parteSocio1
```
Test obligatorio con el ejemplo del usuario (transferencia 0):
efectivo 385.000, máquinas 550.000, fijos 60.000, bencina 10.000, prorrateado 13.286,
IVA 15,9 %, inversión 47 % →
ivaMaquinas 87.450 · totalIngresos 935.000 · totalGastos 170.736 · margenBase 764.264 ·
margenInversion 359.204 · margenGanancia 405.060 · socios 202.530 / 202.530.
Más tests: margen negativo, todo en cero, monto impar (reparto suma exacta), transferencia > 0.

## 2. Texto para WhatsApp

`financeText({ partido, fecha, ...input }, calc)` en `src/lib/finance.js`, con tests.
Debe reproducir el formato del usuario carácter por carácter (emojis, separador
`━━━━━━━━━━━━━━━━━━━`, secciones 📊 INFORME FINANCIERO – NOMBRE EN MAYÚSCULAS, 📅 fecha
larga es-CL, 💰 INGRESOS, 💸 GASTOS, 📈 MÁRGENES con "Margen Base:\n$X - $Y = $Z",
✅ RESUMEN). Única diferencia: línea `Transferencia: $X` en INGRESOS solo si > 0.
Montos con `"$" + Math.round(n).toLocaleString("es-CL")`. Fecha: parsear
`fecha + "T00:00:00"` (local, no UTC).

Plantilla de referencia (sin transferencia):
```
📊 INFORME FINANCIERO – {PARTIDO}
📅 {dd de mes de aaaa}

━━━━━━━━━━━━━━━━━━━

💰 INGRESOS
Efectivo:    $385.000
Máquinas:    $550.000
━━━━━━━━━━━━━━━━━━━
Total ingresos: $935.000

━━━━━━━━━━━━━━━━━━━

💸 GASTOS
Gastos fijos:      $60.000
Bencina:           $10.000
Gasto prorrateado: $13.286
IVA (15.9% máq):  $87.450
━━━━━━━━━━━━━━━━━━━
Total gastos: $170.736

━━━━━━━━━━━━━━━━━━━

📈 MÁRGENES

Margen Base:
$935.000 - $170.736 = $764.264

Margen Inversión (47%):
$359.204

Margen Ganancia:
$405.060

Socio 1 (50%): $202.530
Socio 2 (50%): $202.530

━━━━━━━━━━━━━━━━━━━

✅ RESUMEN

Total ingresos:    $935.000
Total gastos:      $170.736
Margen Base:       $764.264
Margen Inversión:  $359.204
Margen Ganancia:   $405.060
Socio 1:  $202.530
Socio 2:  $202.530
```

## 3. Configuración compartida (Firestore)

Doc `artifacts/{appId}/public/data/settings/finance`:
```
socio1, socio2, pctInversion (47), pctIVA (15.9),
defaultGastosFijos, defaultBencina, defaultGastoProrrateado   // último valor usado
```
Hook `useFinanceSettings(app, appId)` con `onSnapshot` y valores por defecto si no
existe. Se edita desde un panel "⚙ Configuración del informe" dentro del informe
(nombres socios, % inversión, % IVA, con la nota "15,9 % ≈ 19/119"). Guardar con
`setDoc(..., { merge: true })`.

## 4. Datos en el evento

`event.finance`:
```
input: { efectivo, maquinas, transferencia, gastosFijos, bencina, gastoProrrateado,
         pctIVA, pctInversion, socio1, socio2 },
fromSales: { efectivo, maquinas, transferencia },   // lo que dicen las ventas registradas
calc: { ...resultado de financeReport },
updatedAt, updatedBy
```
- `fromSales` se calcula de las órdenes del evento: efectivo = `paymentMethod
  "efectivo"`, máquinas = `"tarjeta"`, transferencia = `"transferencia"`.
- Los % y socios se copian al evento al guardarlo (un cambio de config posterior no
  altera informes pasados).

## 5. Flujo en la app

### Al cerrar el evento (`EventCloseModal`)
Después del conteo, un segundo paso **"Gastos del partido"** en la misma modal:
- Tres campos de dinero (gastos fijos, bencina, gasto prorrateado) pre-rellenados con
  los últimos valores usados (`settings/finance.default*`). Campo de dinero como el del
  usuario: teclado numérico, miles con punto mientras escribe, selecciona todo al enfocar.
- Vista previa en vivo de Margen Ganancia y el reparto por socio.
- "Cerrar evento" guarda en el mismo batch del cierre `finance` en el evento y
  actualiza los `default*` en settings (escritura aparte, no bloqueante).
- Se puede saltar ("Completar después"): `finance.input` queda con gastos 0 y
  `finance.pending = true`.

### Informe (`EventReport`)
Nueva sección **al principio**: "Informe financiero", con la estructura de la
calculadora del usuario:
1. Partido y fecha.
2. Ingresos: Efectivo, Máquinas (POS / tarjeta), Transferencia (si > 0) — **editables**,
   y bajo cada uno en gris "según ventas: $X" si difiere (p. ej. el cierre real de la
   Point no coincide con lo registrado).
3. Gastos: fijos, bencina, prorrateado (editables) + IVA máquinas (calculado).
4. Resultado: filas Total ingresos, Total gastos, Margen base, Margen inversión (47 %),
   **Margen ganancia** destacado, dos tarjetas con el monto de cada socio.
5. Botones: **"Enviar por WhatsApp"** (verde #25D366, `https://wa.me/?text=` +
   `encodeURIComponent(texto)` con `window.open`), **"Copiar texto"** (Clipboard API
   con fallback textarea + `execCommand("copy")`, como el del usuario) y
   **"Ver texto"** (modal con textarea de solo lectura para copiar a mano).
6. Editar valores marca cambios sin guardar → botón "Guardar cambios" (actualiza
   `event.finance`). Aviso ámbar si `finance.pending`.

Debajo se mantiene el informe operativo del Sprint 1 (unidades, costo de mercadería,
merma, tabla por producto) bajo el título "Detalle de productos".

Estilo: colores y componentes de la app (rosado), no el tema oscuro del usuario;
pero mismo orden, mismas etiquetas y misma jerarquía (margen ganancia y socios
destacados).

### Eventos viejos / sin cierre nuevo
Si el evento cerrado no tiene `finance`, el informe lo construye al vuelo desde las
órdenes + configuración, marcado como "sin guardar".

### Calculadora suelta
En `ReportsPage`, botón "Informe manual" que abre la misma sección sin evento
(todos los campos a mano, como su calculadora actual, guardado solo en localStorage),
para partidos donde no se usó la app.

## 6. Verificación
- `npm run test` (incluye el ejemplo exacto y el texto exacto), `npm run lint` 0 errores,
  `npm run build`.

## Commits
1. `feat: cálculo y texto del informe financiero`
2. `feat: gastos del partido en el cierre y configuración de socios`
3. `feat: informe financiero en el reporte de evento con WhatsApp`
4. `feat: informe financiero manual`
