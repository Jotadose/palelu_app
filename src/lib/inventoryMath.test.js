import { describe, it, expect } from "vitest";
import {
  weightedAverageCost,
  expectedRemaining,
  closingLine,
  netFromGross,
  purchaseCheck,
  buildEventSummary,
  normalizeInventoryItem,
} from "./inventoryMath";

describe("weightedAverageCost", () => {
  it("promedia ponderado y redondea", () => {
    expect(weightedAverageCost(42, 500, 20, 600)).toBe(532);
    expect(weightedAverageCost(10, 500, 20, 600)).toBe(567);
  });
  it("sin stock previo usa el costo nuevo", () => {
    expect(weightedAverageCost(0, 500, 20, 600)).toBe(600);
    expect(weightedAverageCost(-3, 500, 20, 600)).toBe(600);
  });
  it("sin cantidad entrante mantiene el costo", () => {
    expect(weightedAverageCost(10, 500, 0, 600)).toBe(500);
  });
});

describe("cierre por conteo (10 bebidas, vendidas 8)", () => {
  const item = { taken: 10, sold: 8, waste: 0 };
  it("esperado = 2", () => expect(expectedRemaining(item)).toBe(2));
  it("contar 2 -> sin merma", () => {
    expect(closingLine(item, 2)).toMatchObject({ taken: 10, sold: 8, returned: 2, waste: 0, surplus: 0 });
  });
  it("contar 1 -> merma 1", () => {
    expect(closingLine(item, 1)).toMatchObject({ returned: 1, waste: 1, surplus: 0 });
  });
  it("contar 3 -> sobrante 1", () => {
    expect(closingLine(item, 3)).toMatchObject({ returned: 3, waste: 0, surplus: 1 });
  });
  it("suma la merma previa del evento", () => {
    const withWaste = { taken: 10, sold: 6, waste: 1 };
    expect(expectedRemaining(withWaste)).toBe(3);
    expect(closingLine(withWaste, 2)).toMatchObject({ waste: 2, missing: 1 });
  });
  it("lee docs viejos con initialStock", () => {
    expect(expectedRemaining({ initialStock: 5, sold: 1 })).toBe(4);
    const n = normalizeInventoryItem({ id: "abc", productId: "p1", initialStock: 10, stock: 7 });
    expect(n).toMatchObject({ taken: 10, sold: 3, stock: 7, legacy: true, productId: "p1" });
  });
});

describe("netFromGross", () => {
  it("separa IVA 19%", () => {
    expect(netFromGross(11900)).toEqual({ net: 10000, iva: 1900 });
    expect(netFromGross(1000)).toEqual({ net: 840, iva: 160 });
  });
});

describe("purchaseCheck", () => {
  const items = [
    { quantity: 20, unitCost: 600 },
    { quantity: 2, unitCost: 500, subtotal: 1000 },
  ];
  it("cuadra con tolerancia de $1", () => {
    expect(purchaseCheck(items, 13000)).toEqual({ itemsTotal: 13000, diff: 0, ok: true });
    expect(purchaseCheck(items, 13001).ok).toBe(true);
  });
  it("detecta diferencia", () => {
    expect(purchaseCheck(items, 14000)).toEqual({ itemsTotal: 13000, diff: 1000, ok: false });
  });
});

describe("buildEventSummary", () => {
  const inventory = [
    { id: "a", productId: "a", name: "Bebida", price: 1500, cost: 500, taken: 10, sold: 8, waste: 0, stock: 2 },
    { id: "b", productId: "b", name: "Sandwich", price: 3000, cost: 0, taken: 5, sold: 5, waste: 0, stock: 0 },
  ];
  const orders = [
    { total: 4500, paymentMethod: "efectivo", items: [{ productId: "a", name: "Bebida", quantity: 3, price: 1500, subtotal: 4500, unitCost: 500 }] },
    { total: 9000, paymentMethod: "tarjeta", items: [{ productId: "b", name: "Sandwich", quantity: 3, price: 3000, subtotal: 9000, unitCost: 0 }] },
    { total: 10500, paymentMethod: "transferencia", items: [
      { productId: "a", name: "Bebida", quantity: 5, price: 1500, subtotal: 7500, unitCost: 500 },
      { productId: "b", name: "Sandwich", quantity: 1, price: 3000, subtotal: 3000, unitCost: 0 },
    ] },
  ];
  const closingLines = {
    a: closingLine(inventory[0], 1),
    b: closingLine(inventory[1], 0),
  };
  const s = buildEventSummary({ inventory, orders, closingLines, now: new Date("2026-01-01T00:00:00Z") });

  it("ventas y medios de pago", () => {
    expect(s.sales.gross).toBe(24000);
    expect(s.sales.orders).toBe(3);
    expect(s.sales.avgTicket).toBe(8000);
    expect(s.sales.byPayment).toEqual({ efectivo: 4500, transferencia: 10500, tarjeta: 9000 });
    expect(s.sales.net + s.sales.iva).toBe(24000);
  });
  it("costos, margen y ganancia", () => {
    expect(s.cost.soldCost).toBe(4000); // 8 bebidas * 500
    expect(s.cost.wasteCost).toBe(500); // 1 bebida de merma
    expect(s.margin.gross).toBe(s.sales.net - 4000);
    expect(s.profit).toBe(24000 - 4000 - 500);
  });
  it("unidades e ítems", () => {
    expect(s.units).toEqual({ taken: 15, sold: 13, returned: 1, waste: 1, surplus: 0 });
    expect(s.items[0].revenue).toBeGreaterThanOrEqual(s.items[1].revenue); // ordenado por ventas
    expect(s.items.find((i) => i.productId === "a")).toMatchObject({ revenue: 12000, soldCost: 4000, share: 50 });
  });
  it("marca productos sin costo", () => {
    expect(s.missingCost).toEqual(["b"]);
  });
});
