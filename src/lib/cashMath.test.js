import { describe, it, expect } from "vitest";
import { quickCashAmounts, rankProducts } from "./cashMath";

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
