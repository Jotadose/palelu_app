// Número de comanda: letra de la caja + correlativo ("A-017").
// El correlativo vive en localStorage (por dispositivo, evento y día) para que
// funcione sin conexión y sin transacciones.

export const normalizeLetter = (letter) => {
  const l = String(letter ?? "").trim().toUpperCase().slice(0, 1);
  return /^[A-Z]$/.test(l) ? l : "A";
};

export const formatTicket = (letter, seq) => {
  const n = Math.max(0, Math.floor(Number(seq) || 0));
  return `${normalizeLetter(letter)}-${String(n).padStart(3, "0")}`;
};

// Siguiente número a partir del último usado.
export const nextTicket = (letter, lastSeq) => {
  const last = Math.max(0, Math.floor(Number(lastSeq) || 0));
  const seq = last + 1;
  return { seq, ticket: formatTicket(letter, seq) };
};

const pad2 = (n) => String(n).padStart(2, "0");
export const localDateKey = (date = new Date()) =>
  `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;

export const ticketSeqKey = (eventId, date = new Date()) =>
  `palelu.ticketSeq.${eventId || "bodega"}.${localDateKey(date)}`;

const defaultStorage = () => {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
};

// Lee el último correlativo, lo incrementa, lo guarda y devuelve { seq, ticket }.
// Si localStorage no está disponible usa un respaldo en memoria (no se repite en la sesión).
const memorySeq = {};
export const takeNextTicket = (letter, eventId, { now = new Date(), storage } = {}) => {
  const store = storage === undefined ? defaultStorage() : storage;
  const key = ticketSeqKey(eventId, now);
  let last = 0;
  try {
    last = parseInt(store?.getItem(key) ?? "", 10);
  } catch {
    last = NaN;
  }
  if (!Number.isFinite(last)) last = memorySeq[key] || 0;
  const result = nextTicket(letter, last);
  memorySeq[key] = result.seq;
  try {
    store?.setItem(key, String(result.seq));
  } catch {
    // sin almacenamiento: queda el respaldo en memoria
  }
  return result;
};
