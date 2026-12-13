// Informe financiero del partido: réplica de la calculadora del dueño.
// Todo es puro y determinista (sin depender del ICU del navegador/Node).

export const FINANCE_DEFAULTS = {
  socio1: "Socio 1",
  socio2: "Socio 2",
  pctInversion: 47,
  pctIVA: 15.9, // factor simplificado ≈ 19/119
  // Valores iniciales de la calculadora del dueño; luego se usan los últimos guardados.
  defaultGastosFijos: 60000,
  defaultBencina: 10000,
  defaultGastoProrrateado: 13286,
};

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

// 1234567 -> "1.234.567" (separador de miles con punto, siempre).
export const formatThousands = (n) => {
  const r = Math.round(num(n));
  const digits = String(Math.abs(r)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return r < 0 ? `-${digits}` : digits;
};

export const formatMoney = (n) => {
  const r = Math.round(num(n));
  return r < 0 ? `-$${formatThousands(-r)}` : `$${formatThousands(r)}`;
};

// Texto de un input de dinero -> entero (ignora puntos y cualquier no-dígito).
export const parseMoney = (text) => {
  const digits = String(text ?? "").replace(/\D/g, "");
  return digits ? parseInt(digits, 10) : 0;
};

// Valor para mostrar en un input de dinero ("" si es 0 y no se ha escrito nada).
export const moneyInputValue = (n) => (num(n) ? formatThousands(n) : "");

// Líneas extra { id, label, amount }: se ignoran las de monto 0 en el texto.
export const sumExtras = (list) => (Array.isArray(list) ? list : []).reduce((t, x) => t + num(x?.amount), 0);
const activeExtras = (list) => (Array.isArray(list) ? list : []).filter((x) => num(x?.amount) !== 0);

export const newExtra = (label = "", amount = 0) => ({
  id: `x${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
  label,
  amount,
});

export const financeReport = (input) => {
  const efectivo = num(input.efectivo);
  const maquinas = num(input.maquinas);
  const transferencia = num(input.transferencia);
  const gastosFijos = num(input.gastosFijos);
  const bencina = num(input.bencina);
  const gastoProrrateado = num(input.gastoProrrateado);
  const pctIVA = num(input.pctIVA);
  const pctInversion = num(input.pctInversion);

  const ivaMaquinas = Math.round((maquinas * pctIVA) / 100);
  const totalIngresos = efectivo + maquinas + transferencia + sumExtras(input.otrosIngresos);
  const totalGastos = gastosFijos + bencina + gastoProrrateado + ivaMaquinas + sumExtras(input.otrosGastos);
  const margenBase = totalIngresos - totalGastos;
  const margenInversion = Math.round((margenBase * pctInversion) / 100);
  const margenGanancia = margenBase - margenInversion;
  const parteSocio1 = Math.round(margenGanancia * 0.5);
  const parteSocio2 = margenGanancia - parteSocio1;

  return {
    ivaMaquinas,
    totalIngresos,
    totalGastos,
    margenBase,
    margenInversion,
    margenGanancia,
    parteSocio1,
    parteSocio2,
  };
};

const MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

// "2026-12-12" -> "12 de diciembre de 2026". Se parsea en local (no UTC).
export const longDate = (fecha) => {
  const d = new Date(`${fecha}T00:00:00`);
  if (Number.isNaN(d.getTime())) return String(fecha || "");
  return `${d.getDate()} de ${MONTHS[d.getMonth()]} de ${d.getFullYear()}`;
};

const SEP = "━━━━━━━━━━━━━━━━━━━";

// Texto para WhatsApp, idéntico al de la calculadora del dueño.
export const financeText = ({ partido, fecha, ...input }, calc) => {
  const m = formatMoney;
  const socio1 = input.socio1 || FINANCE_DEFAULTS.socio1;
  const socio2 = input.socio2 || FINANCE_DEFAULTS.socio2;
  const lines = [
    `📊 INFORME FINANCIERO – ${String(partido || "").toUpperCase()}`,
    `📅 ${longDate(fecha)}`,
    "",
    SEP,
    "",
    "💰 INGRESOS",
    `Efectivo:    ${m(input.efectivo)}`,
    `Máquinas:    ${m(input.maquinas)}`,
  ];
  if (num(input.transferencia) > 0) lines.push(`Transferencia: ${m(input.transferencia)}`);
  activeExtras(input.otrosIngresos).forEach((x) => lines.push(`${x.label || "Otro ingreso"}: ${m(x.amount)}`));
  lines.push(
    SEP,
    `Total ingresos: ${m(calc.totalIngresos)}`,
    "",
    SEP,
    "",
    "💸 GASTOS",
    `Gastos fijos:      ${m(input.gastosFijos)}`,
    `Bencina:           ${m(input.bencina)}`,
    `Gasto prorrateado: ${m(input.gastoProrrateado)}`,
    `IVA (${num(input.pctIVA)}% máq):  ${m(calc.ivaMaquinas)}`
  );
  activeExtras(input.otrosGastos).forEach((x) => lines.push(`${x.label || "Otro gasto"}: ${m(x.amount)}`));
  lines.push(
    SEP,
    `Total gastos: ${m(calc.totalGastos)}`,
    "",
    SEP,
    "",
    "📈 MÁRGENES",
    "",
    "Margen Base:",
    `${m(calc.totalIngresos)} - ${m(calc.totalGastos)} = ${m(calc.margenBase)}`,
    "",
    `Margen Inversión (${num(input.pctInversion)}%):`,
    m(calc.margenInversion),
    "",
    "Margen Ganancia:",
    m(calc.margenGanancia),
    "",
    `${socio1} (50%): ${m(calc.parteSocio1)}`,
    `${socio2} (50%): ${m(calc.parteSocio2)}`,
    "",
    SEP,
    "",
    "✅ RESUMEN",
    "",
    `Total ingresos:    ${m(calc.totalIngresos)}`,
    `Total gastos:      ${m(calc.totalGastos)}`,
    `Margen Base:       ${m(calc.margenBase)}`,
    `Margen Inversión:  ${m(calc.margenInversion)}`,
    `Margen Ganancia:   ${m(calc.margenGanancia)}`,
    `${socio1}:  ${m(calc.parteSocio1)}`,
    `${socio2}:  ${m(calc.parteSocio2)}`
  );
  return lines.join("\n");
};

// Ingresos según ventas registradas (summary.sales.byPayment o conteo de órdenes).
export const fromSalesOf = (byPayment = {}) => ({
  efectivo: Math.round(num(byPayment.efectivo)),
  maquinas: Math.round(num(byPayment.tarjeta)),
  transferencia: Math.round(num(byPayment.transferencia)),
});

// Ingresos según el arqueo de caja (eventCashSummary); null si no hay cajas cerradas.
export const fromCajaOf = (summary) =>
  summary && num(summary.cajas) > 0
    ? {
        efectivo: Math.round(num(summary.efectivo)),
        maquinas: Math.round(num(summary.maquinas)),
        transferencia: Math.round(num(summary.transferencia)),
      }
    : null;

// Arma el input completo del informe a partir de ventas + gastos + configuración.
export const buildFinanceInput = (fromSales, expenses = {}, settings = {}) => {
  const s = { ...FINANCE_DEFAULTS, ...settings };
  return {
    efectivo: fromSales.efectivo,
    maquinas: fromSales.maquinas,
    transferencia: fromSales.transferencia,
    gastosFijos: num(expenses.gastosFijos),
    bencina: num(expenses.bencina),
    gastoProrrateado: num(expenses.gastoProrrateado),
    otrosGastos: expenses.otrosGastos || [],
    otrosIngresos: expenses.otrosIngresos || [],
    pctIVA: num(s.pctIVA),
    pctInversion: num(s.pctInversion),
    socio1: s.socio1,
    socio2: s.socio2,
  };
};
