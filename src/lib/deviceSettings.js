import { normalizeLetter } from "./ticket";

const KEY = "palelu.deviceSettings";

export const DEFAULT_SETTINGS = {
  cajaLetter: "A",
  printEnabled: true,
  autoPrint: true,
  copies: 1,
  paperWidth: "80",
  showDeliveryQueue: false,
};

export const sanitizeSettings = (raw) => {
  const r = raw && typeof raw === "object" ? raw : {};
  const bool = (v, d) => (typeof v === "boolean" ? v : d);
  return {
    cajaLetter: normalizeLetter(r.cajaLetter ?? DEFAULT_SETTINGS.cajaLetter),
    printEnabled: bool(r.printEnabled, DEFAULT_SETTINGS.printEnabled),
    autoPrint: bool(r.autoPrint, DEFAULT_SETTINGS.autoPrint),
    copies: Number(r.copies) === 2 ? 2 : 1,
    paperWidth: String(r.paperWidth) === "58" ? "58" : "80",
    showDeliveryQueue: bool(r.showDeliveryQueue, DEFAULT_SETTINGS.showDeliveryQueue),
  };
};

export const loadSettings = (storage) => {
  try {
    const store = storage === undefined ? globalThis.localStorage : storage;
    const text = store?.getItem(KEY);
    return sanitizeSettings(text ? JSON.parse(text) : null);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
};

export const saveSettings = (settings, storage) => {
  try {
    const store = storage === undefined ? globalThis.localStorage : storage;
    store?.setItem(KEY, JSON.stringify(settings));
  } catch {
    // sin almacenamiento: los cambios valen solo en esta sesión
  }
};
