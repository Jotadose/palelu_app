import { describe, it, expect } from "vitest";
import { formatTicket, nextTicket, normalizeLetter, takeNextTicket, ticketSeqKey } from "./ticket";

const fakeStorage = () => {
  const data = {};
  return { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = v; }, data };
};

describe("formatTicket", () => {
  it("rellena con ceros", () => {
    expect(formatTicket("A", 1)).toBe("A-001");
    expect(formatTicket("B", 17)).toBe("B-017");
    expect(formatTicket("c", 999)).toBe("C-999");
  });
  it("pasa de 999 a 1000 sin romperse", () => {
    expect(formatTicket("A", 1000)).toBe("A-1000");
  });
  it("letra inválida cae a A", () => {
    expect(normalizeLetter("")).toBe("A");
    expect(normalizeLetter("9")).toBe("A");
    expect(normalizeLetter("zeta")).toBe("Z");
  });
});

describe("nextTicket", () => {
  it("incrementa", () => {
    expect(nextTicket("A", 0)).toEqual({ seq: 1, ticket: "A-001" });
    expect(nextTicket("A", 16)).toEqual({ seq: 17, ticket: "A-017" });
    expect(nextTicket("A", 999)).toEqual({ seq: 1000, ticket: "A-1000" });
  });
  it("tolera valores basura", () => {
    expect(nextTicket("A", undefined).seq).toBe(1);
    expect(nextTicket("A", "x").seq).toBe(1);
  });
});

describe("takeNextTicket", () => {
  const now = new Date(2026, 0, 5, 12);
  it("correlativo por evento y día", () => {
    const storage = fakeStorage();
    expect(takeNextTicket("A", "ev1", { now, storage }).ticket).toBe("A-001");
    expect(takeNextTicket("A", "ev1", { now, storage }).ticket).toBe("A-002");
    expect(takeNextTicket("A", "ev2", { now, storage }).ticket).toBe("A-001");
    expect(storage.data[ticketSeqKey("ev1", now)]).toBe("2");
    expect(ticketSeqKey(null, now)).toBe("palelu.ticketSeq.bodega.2026-01-05");
  });
  it("sobrevive a un storage que lanza error", () => {
    const broken = { getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("x"); } };
    const a = takeNextTicket("A", "evX", { now, storage: broken });
    const b = takeNextTicket("A", "evX", { now, storage: broken });
    expect(b.seq).toBe(a.seq + 1);
  });
});
