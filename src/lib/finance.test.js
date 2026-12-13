import { describe, it, expect } from "vitest";
import {
  financeReport,
  financeText,
  formatThousands,
  formatMoney,
  parseMoney,
  longDate,
  fromSalesOf,
  fromCajaOf,
  buildFinanceInput,
  sumExtras,
} from "./finance";

const example = {
  efectivo: 385000,
  maquinas: 550000,
  transferencia: 0,
  gastosFijos: 60000,
  bencina: 10000,
  gastoProrrateado: 13286,
  pctIVA: 15.9,
  pctInversion: 47,
  socio1: "Socio 1",
  socio2: "Socio 2",
};

const expectedText = `📊 INFORME FINANCIERO – COLO-COLO VS U. CATÓLICA
📅 12 de diciembre de 2026

━━━━━━━━━━━━━━━━━━━

💰 INGRESOS
Efectivo:    $385.000
Máquinas:    $550.000
━━━━━━━━━━━━━━━━━━━
Total ingresos: $935.000

━━━━━━━━━━━━━━━━━━━

💸 GASTOS
Gastos fijos:      $60.000
Bencina:           $10.000
Gasto prorrateado: $13.286
IVA (15.9% máq):  $87.450
━━━━━━━━━━━━━━━━━━━
Total gastos: $170.736

━━━━━━━━━━━━━━━━━━━

📈 MÁRGENES

Margen Base:
$935.000 - $170.736 = $764.264

Margen Inversión (47%):
$359.204

Margen Ganancia:
$405.060

Socio 1 (50%): $202.530
Socio 2 (50%): $202.530

━━━━━━━━━━━━━━━━━━━

✅ RESUMEN

Total ingresos:    $935.000
Total gastos:      $170.736
Margen Base:       $764.264
Margen Inversión:  $359.204
Margen Ganancia:   $405.060
Socio 1:  $202.530
Socio 2:  $202.530`;

describe("financeReport", () => {
  it("reproduce el ejemplo del usuario", () => {
    const c = financeReport(example);
    expect(c.ivaMaquinas).toBe(87450);
    expect(c.totalIngresos).toBe(935000);
    expect(c.totalGastos).toBe(170736);
    expect(c.margenBase).toBe(764264);
    expect(c.margenInversion).toBe(359204);
    expect(c.margenGanancia).toBe(405060);
    expect(c.parteSocio1).toBe(202530);
    expect(c.parteSocio2).toBe(202530);
  });

  it("margen negativo", () => {
    const c = financeReport({ ...example, efectivo: 0, maquinas: 0 });
    expect(c.totalIngresos).toBe(0);
    expect(c.margenBase).toBe(-83286);
    expect(c.margenInversion).toBe(Math.round(-83286 * 0.47));
    expect(c.margenInversion + c.margenGanancia).toBe(c.margenBase);
    expect(c.parteSocio1 + c.parteSocio2).toBe(c.margenGanancia);
  });

  it("todo en cero", () => {
    const c = financeReport({ pctIVA: 15.9, pctInversion: 47 });
    Object.values(c).forEach((v) => expect(v === 0).toBe(true));
  });

  it("monto impar: el reparto suma exacto", () => {
    const c = financeReport({ efectivo: 1001, pctIVA: 0, pctInversion: 0 });
    expect(c.margenGanancia).toBe(1001);
    expect(c.parteSocio1 + c.parteSocio2).toBe(1001);
  });

  it("transferencia suma a ingresos y no paga IVA de máquinas", () => {
    const c = financeReport({ ...example, transferencia: 100000 });
    expect(c.ivaMaquinas).toBe(87450);
    expect(c.totalIngresos).toBe(1035000);
    expect(c.margenBase).toBe(864264);
  });
});

describe("financeText", () => {
  const calc = financeReport(example);
  it("coincide exactamente con la plantilla", () => {
    expect(financeText({ partido: "Colo-Colo vs U. Católica", fecha: "2026-12-12", ...example }, calc)).toBe(
      expectedText
    );
  });

  it("agrega Transferencia solo si es mayor a 0", () => {
    const withT = { ...example, transferencia: 25000 };
    const text = financeText({ partido: "X", fecha: "2026-12-12", ...withT }, financeReport(withT));
    expect(text).toContain("Máquinas:    $550.000\nTransferencia: $25.000\n━");
    expect(expectedText).not.toContain("Transferencia");
  });

  it("usa los nombres de los socios", () => {
    const named = { ...example, socio1: "Ana", socio2: "Luis" };
    const text = financeText({ partido: "x", fecha: "2026-12-12", ...named }, financeReport(named));
    expect(text).toContain("Ana (50%): $202.530");
    expect(text).toContain("Luis:  $202.530");
  });
});

describe("extras", () => {
  const withExtras = {
    ...example,
    otrosIngresos: [{ id: "a", label: "Propina", amount: 5000 }],
    otrosGastos: [
      { id: "b", label: "Hielo", amount: 3000 },
      { id: "c", label: "Vacío", amount: 0 },
    ],
  };
  it("suman a ingresos y gastos sin tocar el IVA", () => {
    const c = financeReport(withExtras);
    expect(sumExtras(withExtras.otrosGastos)).toBe(3000);
    expect(c.ivaMaquinas).toBe(87450);
    expect(c.totalIngresos).toBe(940000);
    expect(c.totalGastos).toBe(173736);
    expect(c.margenBase).toBe(766264);
  });
  it("aparecen en el texto tras las líneas fijas y antes del separador", () => {
    const text = financeText({ partido: "X", fecha: "2026-12-12", ...withExtras }, financeReport(withExtras));
    expect(text).toContain("Máquinas:    $550.000\nPropina: $5.000\n━");
    expect(text).toContain("IVA (15.9% máq):  $87.450\nHielo: $3.000\n━");
    expect(text).not.toContain("Vacío");
  });
  it("sin extras el texto no cambia", () => {
    const e = { ...example, otrosIngresos: [], otrosGastos: [] };
    expect(financeText({ partido: "Colo-Colo vs U. Católica", fecha: "2026-12-12", ...e }, financeReport(e))).toBe(
      expectedText
    );
  });
});

describe("formatos", () => {
  it("miles con punto, determinista", () => {
    expect(formatThousands(0)).toBe("0");
    expect(formatThousands(999)).toBe("999");
    expect(formatThousands(1000)).toBe("1.000");
    expect(formatThousands(1234567)).toBe("1.234.567");
    expect(formatMoney(-83286)).toBe("-$83.286");
    expect(formatMoney(12.6)).toBe("$13");
  });
  it("parseMoney ignora puntos y letras", () => {
    expect(parseMoney("1.234.567")).toBe(1234567);
    expect(parseMoney("")).toBe(0);
    expect(parseMoney("$ 60.000")).toBe(60000);
  });
  it("fecha larga local", () => {
    expect(longDate("2026-01-05")).toBe("5 de enero de 2026");
    expect(longDate("2026-12-31")).toBe("31 de diciembre de 2026");
  });
  it("fromSalesOf y buildFinanceInput", () => {
    const fs = fromSalesOf({ efectivo: 10, tarjeta: 20, transferencia: 30 });
    expect(fs).toEqual({ efectivo: 10, maquinas: 20, transferencia: 30 });
    const inp = buildFinanceInput(fs, { bencina: 5 }, {});
    expect(inp.bencina).toBe(5);
    expect(inp.pctIVA).toBe(15.9);
    expect(inp.pctInversion).toBe(47);
  });
});

describe("fromCajaOf", () => {
  it("null sin cajas cerradas", () => {
    expect(fromCajaOf({ efectivo: 0, maquinas: 0, transferencia: 0, cajas: 0 })).toBeNull();
    expect(fromCajaOf(null)).toBeNull();
  });
  it("redondea el arqueo del evento", () => {
    expect(fromCajaOf({ efectivo: 384000.4, maquinas: 100000, transferencia: 20000, cajas: 1 })).toEqual({
      efectivo: 384000,
      maquinas: 100000,
      transferencia: 20000,
    });
  });
});
