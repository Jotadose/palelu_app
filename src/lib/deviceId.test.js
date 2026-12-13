import { describe, it, expect } from "vitest";
import { getDeviceId, loadLastInitialCash, saveLastInitialCash } from "./deviceId";

const fakeStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
};

describe("deviceId", () => {
  it("crea un id una vez y lo reutiliza", () => {
    const s = fakeStorage();
    const a = getDeviceId(s);
    expect(a).toBeTruthy();
    expect(getDeviceId(s)).toBe(a);
  });
  it("recuerda el último fondo inicial", () => {
    const s = fakeStorage();
    expect(loadLastInitialCash(s)).toBe(0);
    saveLastInitialCash(50000, s);
    expect(loadLastInitialCash(s)).toBe(50000);
  });
  it("sin almacenamiento no falla", () => {
    expect(getDeviceId(null)).toBeTruthy();
    expect(loadLastInitialCash(null)).toBe(0);
  });
});
