import { describe, it, expect } from "vitest";
import { DEFAULT_SETTINGS, loadSettings, saveSettings, sanitizeSettings } from "./deviceSettings";

const fakeStorage = (initial = {}) => {
  const data = { ...initial };
  return { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = v; } };
};

describe("deviceSettings", () => {
  it("usa valores por defecto", () => {
    expect(loadSettings(fakeStorage())).toEqual(DEFAULT_SETTINGS);
  });
  it("ignora JSON corrupto y storage que falla", () => {
    expect(loadSettings(fakeStorage({ "palelu.deviceSettings": "{no" }))).toEqual(DEFAULT_SETTINGS);
    const broken = { getItem: () => { throw new Error("x"); } };
    expect(loadSettings(broken)).toEqual(DEFAULT_SETTINGS);
  });
  it("guarda y recupera, saneando", () => {
    const s = fakeStorage();
    saveSettings({ ...DEFAULT_SETTINGS, cajaLetter: "b", copies: 2, paperWidth: "58" }, s);
    expect(loadSettings(s)).toMatchObject({ cajaLetter: "B", copies: 2, paperWidth: "58" });
    expect(sanitizeSettings({ copies: 7, paperWidth: "99", autoPrint: "si" })).toMatchObject({
      copies: 1,
      paperWidth: "80",
      autoPrint: true,
    });
  });
});
