const ID_KEY = "palelu.deviceId";
const LAST_CASH_KEY = "palelu.lastInitialCash";

const store = (storage) => (storage === undefined ? globalThis.localStorage : storage);

const randomId = () => {
  try {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  } catch {
    // sin crypto: se usa el respaldo
  }
  return `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
};

// Id estable de este dispositivo (se crea la primera vez y queda en localStorage).
export const getDeviceId = (storage) => {
  try {
    const s = store(storage);
    let id = s?.getItem(ID_KEY);
    if (!id) {
      id = randomId();
      s?.setItem(ID_KEY, id);
    }
    return id;
  } catch {
    return randomId();
  }
};

// Último fondo inicial usado, para pre-rellenar al abrir la caja.
export const loadLastInitialCash = (storage) => {
  try {
    const v = Number(store(storage)?.getItem(LAST_CASH_KEY));
    return Number.isFinite(v) && v > 0 ? Math.round(v) : 0;
  } catch {
    return 0;
  }
};

export const saveLastInitialCash = (amount, storage) => {
  try {
    store(storage)?.setItem(LAST_CASH_KEY, String(Math.round(Number(amount) || 0)));
  } catch {
    // sin almacenamiento
  }
};
