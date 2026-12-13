import { describe, it, expect } from "vitest";
import {
  quickCashAmounts,
  rankProducts,
  countCash,
  sessionTotals,
  expectedCash,
  sessionClosing,
  realCashSales,
  eventCashSummary,
  sessionCashDiff,
  sessionSales,
  diffTone,
  sessionView,
  sessionSummaryText,
} from "./cashMath";

describe("quickCashAmounts", () => {
  it("Exacto + billetes que cubren el total", () => {
    const r = quickCashAmounts(7500);
    expect(r[0]).toMatchObject({ exact: true, amount: 7500 });
    expect(r.slice(1).map((x) => x.amount)).toEqual([10000, 20000, 50000]);
  });
  it("no repite el monto exacto como billete", () => {
    expect(quickCashAmounts(5000).slice(1).map((x) => x.amount)).toEqual([10000, 20000, 50000]);
  });
  it("total mayor a todos los billetes: solo Exacto", () => {
    expect(quickCashAmounts(60000)).toHaveLength(1);
  });
});

describe("rankProducts", () => {
  const products = [
    { id: "a", productId: "a", name: "Cerveza" },
    { id: "b", productId: "b", name: "Agua" },
    { id: "c", productId: "c", name: "Bebida" },
  ];
  const orders = [
    { items: [{ productId: "c", quantity: 3 }, { productId: "a", quantity: 1 }] },
    { items: [{ productId: "c", quantity: 2 }] },
  ];
  it("más vendidos primero, luego alfabético", () => {
    expect(rankProducts(products, orders).map((p) => p.id)).toEqual(["c", "a", "b"]);
  });
  it("sin órdenes: alfabético", () => {
    expect(rankProducts(products, []).map((p) => p.id)).toEqual(["b", "c", "a"]);
  });
});

describe("arqueo de caja", () => {
  const orders = [
    { total: 385000, paymentMethod: "efectivo" },
    { total: 100000, paymentMethod: "tarjeta" },
    { total: 20000, paymentMethod: "transferencia" },
    { total: 5000, paymentMethod: "efectivo", status: "voided" },
  ];
  const movements = [
    { type: "expense", amount: 10000 },
    { type: "retiro", amount: 200000 },
  ];

  it("countCash suma denominaciones", () => {
    expect(countCash({ 20000: 3, 1000: 2, 500: 1 })).toBe(62500);
    expect(countCash({})).toBe(0);
    expect(countCash(null)).toBe(0);
  });

  it("sessionTotals separa medios, ignora anuladas y clasifica movimientos", () => {
    expect(sessionTotals(orders, [...movements, { type: "ingreso", amount: 3000 }])).toEqual({
      efectivo: 385000,
      tarjeta: 100000,
      transferencia: 20000,
      ventas: 505000,
      gastos: 10000,
      retiros: 200000,
      ingresos: 3000,
    });
  });

  it("ejemplo del plan: esperado 225.000, diferencia -1.000, efectivo real 384.000", () => {
    const totals = sessionTotals(orders, movements);
    expect(expectedCash(50000, totals)).toBe(225000);
    const closing = sessionClosing({ initialCash: 50000, totals, countedCash: 224000, declaredMachines: 100000 });
    expect(closing.expected).toEqual({ cash: 225000, card: 100000, transfer: 20000 });
    expect(closing.difference).toEqual({ cash: -1000, card: 0 });

    const session = { status: "closed", initialCash: 50000, count: { cash: 224000 }, totals, machines: { declared: 100000 } };
    expect(realCashSales(session)).toBe(384000);
    expect(eventCashSummary([session])).toEqual({ efectivo: 384000, maquinas: 100000, transferencia: 20000, cajas: 1 });
  });

  it("máquinas sin declarar: diferencia null y el evento usa la tarjeta registrada", () => {
    const totals = sessionTotals(orders, movements);
    expect(sessionClosing({ initialCash: 0, totals, countedCash: 0 }).difference.card).toBeNull();
    const s = { status: "closed", initialCash: 0, count: { cash: 0 }, totals, machines: { declared: null } };
    expect(eventCashSummary([s]).maquinas).toBe(100000);
  });

  it("eventCashSummary suma varias cajas e ignora abiertas o sin arqueo", () => {
    const a = { status: "closed", initialCash: 10000, count: { cash: 60000 }, totals: { gastos: 0, retiros: 0, ingresos: 0, tarjeta: 5000, transferencia: 1000 }, machines: { declared: 4000 } };
    const b = { status: "closed", initialCash: 0, count: { cash: 30000 }, totals: { gastos: 0, retiros: 0, ingresos: 0, tarjeta: 2000, transferencia: 0 } };
    const open = { status: "open", initialCash: 0, totals: {} };
    const old = { status: "closed", initialCash: 0, actualCash: 5 };
    expect(eventCashSummary([a, b, open, old])).toEqual({ efectivo: 80000, maquinas: 6000, transferencia: 1000, cajas: 2 });
  });

  it("lectores tolerantes con sesiones viejas", () => {
    expect(sessionCashDiff({ difference: -500 })).toBe(-500);
    expect(sessionCashDiff({ difference: { cash: 200, card: null } })).toBe(200);
    expect(sessionCashDiff({})).toBeNull();
    expect(sessionSales({ finalTotals: { totalSales: 900 } })).toBe(900);
    expect(sessionSales({ totals: { ventas: 700 } })).toBe(700);
  });

  it("diffTone", () => {
    expect(diffTone(0).key).toBe("ok");
    expect(diffTone(5).key).toBe("over");
    expect(diffTone(-5).key).toBe("short");
    expect(diffTone(null).key).toBe("none");
  });
});

describe("resumen de cierre", () => {
  const totals = { efectivo: 385000, tarjeta: 100000, transferencia: 20000, ventas: 505000, gastos: 10000, retiros: 200000, ingresos: 0 };
  const session = {
    cajaLetter: "B",
    eventName: "Colo-Colo vs U. Católica",
    status: "closed",
    initialCash: 50000,
    totals,
    expected: { cash: 225000, card: 100000, transfer: 20000 },
    count: { mode: "total", cash: 224000 },
    machines: { declared: 100000, registered: 100000 },
    difference: { cash: -1000, card: 0 },
    notes: "todo ok",
  };
  it("texto de WhatsApp con las cifras clave", () => {
    const text = sessionSummaryText(session, { when: "12-12-2026" });
    expect(text).toContain("CIERRE DE CAJA B");
    expect(text).toContain("Evento: Colo-Colo vs U. Católica");
    expect(text).toContain("Fondo inicial: $50.000");
    expect(text).toContain("Retiros: $200.000");
    expect(text).toContain("Efectivo contado: $224.000");
    expect(text).toContain("Diferencia efectivo: -$1.000 (Falta)");
    expect(text).toContain("Diferencia máquinas: $0 (Cuadra)");
    expect(text).toContain("Notas: todo ok");
  });
  it("sessionView lee sesiones antiguas", () => {
    const v = sessionView({
      status: "closed",
      initialCash: 1000,
      actualCash: 5000,
      expectedCash: 5500,
      difference: -500,
      finalTotals: { efectivo: 5000, tarjeta: 0, transferencia: 0, totalSales: 5000, totalExpenses: 500 },
    });
    expect(v.totals.ventas).toBe(5000);
    expect(v.totals.gastos).toBe(500);
    expect(v.countedCash).toBe(5000);
    expect(v.expectedCash).toBe(5500);
    expect(v.diffCash).toBe(-500);
    expect(v.hasMachines).toBe(false);
  });
});
