import { describe, it, expect } from "vitest";
import { createScanBuffer } from "./scanBuffer";

const feed = (buf, keys, start, step) => {
  let t = start;
  let result = { scan: false };
  for (const k of keys) {
    result = buf.push(k, t);
    t += step;
  }
  return result;
};

describe("scanBuffer", () => {
  it("secuencia rápida + Enter produce el código", () => {
    const buf = createScanBuffer();
    const keys = [..."7801234567890", "Enter"];
    expect(feed(buf, keys, 1000, 10)).toEqual({ scan: true, code: "7801234567890" });
  });

  it("tecleo humano lento no produce nada", () => {
    const buf = createScanBuffer();
    expect(feed(buf, [..."78012", "Enter"], 1000, 200)).toEqual({ scan: false });
  });

  it("Enter sin buffer no produce nada", () => {
    const buf = createScanBuffer();
    expect(buf.push("Enter", 1000)).toEqual({ scan: false });
  });

  it("menos de 4 caracteres no es escaneo", () => {
    const buf = createScanBuffer();
    expect(feed(buf, [..."123", "Enter"], 1000, 5)).toEqual({ scan: false });
  });

  it("Enter tardío después de caracteres rápidos no cuenta", () => {
    const buf = createScanBuffer();
    feed(buf, [..."12345"], 1000, 5);
    expect(buf.push("Enter", 5000)).toEqual({ scan: false });
  });

  it("ignora teclas no imprimibles (Shift) dentro del escaneo", () => {
    const buf = createScanBuffer();
    const keys = ["A", "Shift", "B", "C", "D", "Enter"];
    expect(feed(buf, keys, 1000, 5)).toEqual({ scan: true, code: "ABCD" });
  });

  it("tras un tecleo lento, un escaneo posterior sigue funcionando", () => {
    const buf = createScanBuffer();
    feed(buf, [..."99"], 1000, 300);
    expect(feed(buf, [..."555666", "Enter"], 5000, 10)).toEqual({ scan: true, code: "555666" });
  });

  it("se reinicia después de cada escaneo", () => {
    const buf = createScanBuffer();
    feed(buf, [..."11111", "Enter"], 1000, 5);
    expect(buf.push("Enter", 1100)).toEqual({ scan: false });
  });
});
