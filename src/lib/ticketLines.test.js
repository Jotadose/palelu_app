import { describe, it, expect } from "vitest";
import { colsFor, deliveryLines, itemLine, money, padBetween, ticketLines } from "./ticketLines";

const order = {
  items: [
    { name: "Bebida 350cc", quantity: 2, price: 1500, subtotal: 3000 },
    { name: "Completo Italiano Gigante Con Todo Lo Que Quieras", quantity: 1, price: 4500 },
  ],
  total: 7500,
  paymentMethod: "efectivo",
  cashReceived: 10000,
  changeGiven: 2500,
};

describe("ticketLines", () => {
  it("columnas por ancho de papel", () => {
    expect(colsFor("58")).toBe(32);
    expect(colsFor("80")).toBe(48);
    expect(colsFor(undefined)).toBe(48);
  });

  it("formato es-CL", () => {
    expect(money(3000)).toBe("$3.000");
    expect(money(1234567)).toBe("$1.234.567");
  });

  it("monto alineado a la derecha y largo exacto", () => {
    [32, 48].forEach((w) => {
      const { items, total, payment } = ticketLines(order, w);
      [...items, total, ...payment].forEach((l) => expect(l.length).toBe(w));
      expect(items[0].endsWith("$3.000")).toBe(true);
      expect(items[0].startsWith("2 x Bebida 350cc ")).toBe(true);
      expect(total.startsWith("TOTAL")).toBe(true);
      expect(total.endsWith("$7.500")).toBe(true);
    });
  });

  it("recorta nombres largos con …", () => {
    const { items } = ticketLines(order, 32);
    expect(items[1].length).toBe(32);
    expect(items[1]).toContain("…");
    expect(items[1].endsWith("$4.500")).toBe(true);
  });

  it("efectivo muestra recibido y vuelto; tarjeta no", () => {
    const cash = ticketLines(order, 48).payment;
    expect(cash).toHaveLength(3);
    expect(cash[2].endsWith("$2.500")).toBe(true);
    expect(ticketLines({ ...order, paymentMethod: "tarjeta" }, 48).payment).toHaveLength(1);
  });

  it("padBetween nunca desborda aunque el texto sea largo", () => {
    expect(padBetween("x".repeat(100), "$1.000", 20).length).toBe(20);
  });

  it("itemLine calcula subtotal si falta", () => {
    expect(itemLine({ name: "A", quantity: 3, price: 100 }, 20).endsWith("$300")).toBe(true);
  });

  it("copia de entrega sin precios y recortada", () => {
    const lines = deliveryLines(order, 16);
    expect(lines[0]).toBe("2 x Bebida 350cc");
    expect(lines[1].length).toBe(16);
    expect(lines.join("")).not.toContain("$");
  });
});
