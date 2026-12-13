import { formatMoney } from "./finance";

const BILLS = [1000, 2000, 5000, 10000, 20000, 50000];

// Montos rápidos para el modal de efectivo: "Exacto" + los billetes que cubren el total.
export const quickCashAmounts = (total) => {
  const t = Math.max(0, Math.floor(Number(total) || 0));
  const bills = BILLS.filter((b) => b >= t && b !== t);
  return [{ label: "Exacto", amount: t, exact: true }, ...bills.map((b) => ({ label: null, amount: b, exact: false }))];
};

// Productos ordenados: primero los más vendidos (según las órdenes dadas), luego alfabético.
export const rankProducts = (products, orders) => {
  const counts = new Map();
  (orders || []).forEach((o) =>
    (o.items || []).forEach((it) => {
      const key = it.productId || it.name;
      counts.set(key, (counts.get(key) || 0) + (Number(it.quantity) || 0));
    })
  );
  const score = (p) => counts.get(p.productId || p.id) || counts.get(p.name) || 0;
  return [...products].sort(
    (a, b) => score(b) - score(a) || String(a.name).localeCompare(String(b.name), "es")
  );
};

// ---------------------------------------------------------------------------
// Arqueo de caja (sesiones por dispositivo)
// ---------------------------------------------------------------------------

export const DENOMINATIONS = [20000, 10000, 5000, 2000, 1000, 500, 100, 50, 10];

const n = (v) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};

// { 20000: 3, 1000: 2 } -> 62000
export const countCash = (denominations) =>
  Object.entries(denominations || {}).reduce(
    (sum, [value, qty]) => sum + n(value) * Math.max(0, Math.floor(n(qty))),
    0
  );

// Totales de una sesión a partir de sus órdenes y movimientos. Ignora órdenes anuladas.
export const sessionTotals = (orders, movements) => {
  const t = { efectivo: 0, tarjeta: 0, transferencia: 0, ventas: 0, gastos: 0, retiros: 0, ingresos: 0 };
  (orders || []).forEach((o) => {
    if (o.status === "voided") return;
    const total = n(o.total);
    const method = o.paymentMethod || "efectivo";
    if (method === "tarjeta") t.tarjeta += total;
    else if (method === "transferencia") t.transferencia += total;
    else t.efectivo += total;
    t.ventas += total;
  });
  (movements || []).forEach((m) => {
    const amount = n(m.amount);
    if (m.type === "retiro") t.retiros += amount;
    else if (m.type === "ingreso") t.ingresos += amount;
    else t.gastos += amount; // "expense" (y movimientos viejos sin tipo)
  });
  return t;
};

// Efectivo que debería haber: inicial + ventas en efectivo + ingresos - gastos - retiros
export const expectedCash = (initialCash, totals) =>
  n(initialCash) + n(totals?.efectivo) + n(totals?.ingresos) - n(totals?.gastos) - n(totals?.retiros);

// Cuadre al cerrar. `declaredMachines` null/undefined = no se declaró el cierre del Point.
export const sessionClosing = ({ initialCash, totals, countedCash, declaredMachines }) => {
  const expected = {
    cash: expectedCash(initialCash, totals),
    card: n(totals?.tarjeta),
    transfer: n(totals?.transferencia),
  };
  const declared = declaredMachines === null || declaredMachines === undefined;
  return {
    expected,
    difference: {
      cash: n(countedCash) - expected.cash,
      card: declared ? null : n(declaredMachines) - expected.card,
    },
  };
};

// Efectivo vendido según el arqueo: lo contado menos el fondo, devolviendo lo que
// salió (gastos, retiros) y descontando lo que entró (ingresos).
export const realCashSales = (session) =>
  n(session?.count?.cash) - n(session?.initialCash) + n(session?.totals?.gastos) + n(session?.totals?.retiros) - n(session?.totals?.ingresos);

// Resumen para el informe financiero del evento, a partir de sus sesiones cerradas.
export const eventCashSummary = (closedSessions) => {
  const sessions = (closedSessions || []).filter((s) => s.status === "closed" && s.count);
  return sessions.reduce(
    (acc, s) => {
      const declared = s.machines?.declared;
      return {
        efectivo: acc.efectivo + realCashSales(s),
        maquinas: acc.maquinas + (declared === null || declared === undefined ? n(s.totals?.tarjeta) : n(declared)),
        transferencia: acc.transferencia + n(s.totals?.transferencia),
        cajas: acc.cajas + 1,
      };
    },
    { efectivo: 0, maquinas: 0, transferencia: 0, cajas: 0 }
  );
};

// Lectores tolerantes con sesiones viejas (difference numérico, finalTotals).
export const sessionCashDiff = (s) => {
  if (typeof s?.difference === "number") return s.difference;
  const d = s?.difference?.cash;
  return typeof d === "number" ? d : null;
};
export const sessionSales = (s) => n(s?.totals?.ventas ?? s?.finalTotals?.totalSales);

// Color/etiqueta del cuadre: cuadra (verde), sobra (ámbar), falta (rojo)
export const diffTone = (diff) => {
  if (diff === null || diff === undefined) return { key: "none", label: "Sin dato", text: "text-gray-500", bg: "bg-gray-50", border: "border-gray-200" };
  if (diff === 0) return { key: "ok", label: "Cuadra", text: "text-green-700", bg: "bg-green-50", border: "border-green-300" };
  if (diff > 0) return { key: "over", label: "Sobra", text: "text-amber-700", bg: "bg-amber-50", border: "border-amber-300" };
  return { key: "short", label: "Falta", text: "text-red-700", bg: "bg-red-50", border: "border-red-300" };
};

// ---------------------------------------------------------------------------
// Resumen de una sesión cerrada (nueva o antigua) y texto para WhatsApp
// ---------------------------------------------------------------------------

// Normaliza una sesión cerrada. Las antiguas guardaban actualCash/expectedCash/difference
// numérico y finalTotals; las nuevas, count/expected/difference/totals.
export const sessionView = (s) => {
  const legacy = !s?.totals && s?.finalTotals;
  const totals = legacy
    ? {
        efectivo: n(s.finalTotals.efectivo),
        tarjeta: n(s.finalTotals.tarjeta),
        transferencia: n(s.finalTotals.transferencia),
        ventas: n(s.finalTotals.totalSales),
        gastos: n(s.finalTotals.totalExpenses),
        retiros: 0,
        ingresos: 0,
      }
    : { efectivo: 0, tarjeta: 0, transferencia: 0, ventas: 0, gastos: 0, retiros: 0, ingresos: 0, ...(s?.totals || {}) };
  const declared = s?.machines?.declared;
  return {
    totals,
    initialCash: n(s?.initialCash),
    expectedCash: s?.expected?.cash ?? (legacy ? n(s?.expectedCash) : expectedCash(s?.initialCash, totals)),
    countedCash: s?.count?.cash ?? (s?.actualCash !== undefined ? n(s.actualCash) : null),
    diffCash: sessionCashDiff(s),
    hasMachines: declared !== null && declared !== undefined,
    declaredMachines: declared ?? null,
    registeredMachines: s?.machines?.registered ?? totals.tarjeta,
    diffCard: typeof s?.difference?.card === "number" ? s.difference.card : null,
  };
};

const signed = (v) => `${v > 0 ? "+" : ""}${formatMoney(v)}`;

// Texto del cierre para pegar en WhatsApp. `when` = fecha ya formateada.
export const sessionSummaryText = (s, { when = "" } = {}) => {
  const v = sessionView(s);
  const t = v.totals;
  const lines = [`🧾 CIERRE DE CAJA ${s?.cajaLetter || ""}`.trim()];
  lines.push(`Evento: ${s?.eventName || "Sin evento"}`);
  if (when) lines.push(`Fecha: ${when}`);
  lines.push(
    "",
    `Fondo inicial: ${formatMoney(v.initialCash)}`,
    `Ventas: ${formatMoney(t.ventas)}`,
    `  Efectivo: ${formatMoney(t.efectivo)}`,
    `  Tarjeta: ${formatMoney(t.tarjeta)}`,
    `  Transferencia: ${formatMoney(t.transferencia)}`,
    `Gastos: ${formatMoney(t.gastos)}`,
    `Retiros: ${formatMoney(t.retiros)}`
  );
  if (t.ingresos > 0) lines.push(`Ingresos: ${formatMoney(t.ingresos)}`);
  lines.push("", `Efectivo esperado: ${formatMoney(v.expectedCash)}`);
  if (v.countedCash !== null) lines.push(`Efectivo contado: ${formatMoney(v.countedCash)}`);
  if (v.diffCash !== null) lines.push(`Diferencia efectivo: ${signed(v.diffCash)} (${diffTone(v.diffCash).label})`);
  if (v.hasMachines) {
    lines.push(
      "",
      `Máquinas declarado: ${formatMoney(v.declaredMachines)}`,
      `Máquinas registrado: ${formatMoney(v.registeredMachines)}`
    );
    if (v.diffCard !== null) lines.push(`Diferencia máquinas: ${signed(v.diffCard)} (${diffTone(v.diffCard).label})`);
  }
  if (s?.notes) lines.push("", `Notas: ${s.notes}`);
  return lines.join("\n");
};
