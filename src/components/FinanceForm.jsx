import React from "react";
import { MoneyInput } from "./MoneyInput";
import { formatMoney, newExtra } from "../lib/finance";

// Lista editable de líneas extra { id, label, amount }.
export const ExtrasEditor = ({ title, addLabel, items = [], onChange, placeholder }) => {
  const update = (id, patch) => onChange(items.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  return (
    <div className="space-y-2">
      {items.map((x) => (
        <div key={x.id} className="flex items-end gap-2">
          <label className="flex-1 min-w-0">
            <span className="block text-sm font-medium text-gray-700 mb-1">{title}</span>
            <input
              type="text"
              value={x.label}
              placeholder={placeholder}
              onChange={(e) => update(x.id, { label: e.target.value })}
              className="w-full px-3 py-3 border-2 border-gray-300 rounded-xl text-base focus:outline-none focus:ring-2 focus:ring-pink-500 touch-target"
            />
          </label>
          <MoneyInput className="w-32 shrink-0" value={x.amount} onChange={(amount) => update(x.id, { amount })} />
          <button
            type="button"
            onClick={() => onChange(items.filter((i) => i.id !== x.id))}
            aria-label="Quitar"
            className="px-3 py-3 rounded-xl bg-red-50 text-red-600 font-bold active:bg-red-100 touch-target"
          >
            ✕
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange([...items, newExtra()])}
        className="w-full px-3 py-2 text-sm font-medium text-pink-700 bg-pink-50 border border-pink-200 rounded-xl active:bg-pink-100 touch-target"
      >
        + {addLabel}
      </button>
    </div>
  );
};

// Pista bajo el campo: lo registrado en ventas y, si hay arqueo, lo contado en caja.
const hintOf = (value, sales, caja) => {
  if (caja !== undefined && caja !== null) {
    if (sales === caja && value === caja) return undefined;
    return `según ventas: ${formatMoney(sales ?? 0)} · según caja: ${formatMoney(caja)}`;
  }
  return sales !== undefined && sales !== value ? `según ventas: ${formatMoney(sales)}` : undefined;
};

const Hinted = ({ label, value, onChange, sales, caja }) => (
  <MoneyInput label={label} value={value} onChange={onChange} hint={hintOf(value, sales, caja)} />
);

// Campos del informe: ingresos y gastos, todos editables.
// `input` es finance.input; `onChange(patch)`; `fromSales` / `fromCaja` opcionales para mostrar la diferencia.
export const FinanceFields = ({ input, onChange, fromSales, fromCaja, ivaMaquinas }) => (
  <div className="space-y-5">
    <section className="space-y-3">
      <h4 className="font-bold text-gray-800">💰 Ingresos</h4>
      <Hinted label="Efectivo" value={input.efectivo} sales={fromSales?.efectivo} caja={fromCaja?.efectivo} onChange={(v) => onChange({ efectivo: v })} />
      <Hinted label="Máquinas (POS / tarjeta)" value={input.maquinas} sales={fromSales?.maquinas} caja={fromCaja?.maquinas} onChange={(v) => onChange({ maquinas: v })} />
      <Hinted label="Transferencia" value={input.transferencia} sales={fromSales?.transferencia} caja={fromCaja?.transferencia} onChange={(v) => onChange({ transferencia: v })} />
      <ExtrasEditor
        title="Otro ingreso"
        addLabel="Agregar ingreso"
        placeholder="Descripción"
        items={input.otrosIngresos || []}
        onChange={(otrosIngresos) => onChange({ otrosIngresos })}
      />
    </section>
    <section className="space-y-3">
      <h4 className="font-bold text-gray-800">💸 Gastos</h4>
      <MoneyInput label="Gastos fijos" value={input.gastosFijos} onChange={(v) => onChange({ gastosFijos: v })} />
      <MoneyInput label="Bencina" value={input.bencina} onChange={(v) => onChange({ bencina: v })} />
      <MoneyInput label="Gasto prorrateado" value={input.gastoProrrateado} onChange={(v) => onChange({ gastoProrrateado: v })} />
      <ExtrasEditor
        title="Otro gasto"
        addLabel="Agregar gasto"
        placeholder="Descripción"
        items={input.otrosGastos || []}
        onChange={(otrosGastos) => onChange({ otrosGastos })}
      />
      {ivaMaquinas !== undefined && (
        <div className="flex justify-between text-sm text-gray-600 bg-gray-50 rounded-xl px-3 py-2">
          <span>IVA máquinas ({input.pctIVA}%)</span>
          <span className="font-medium">{formatMoney(ivaMaquinas)}</span>
        </div>
      )}
    </section>
  </div>
);

const Row = ({ label, value, strong, tone = "text-gray-800" }) => (
  <div className={`flex justify-between ${strong ? "font-bold" : ""}`}>
    <span className="text-gray-600">{label}</span>
    <span className={tone}>{value}</span>
  </div>
);

// Resultado: totales, margen ganancia destacado y tarjetas por socio.
export const FinanceResult = ({ input, calc }) => (
  <div className="space-y-3">
    <div className="bg-white border rounded-xl p-4 space-y-1.5 text-sm">
      <Row label="Total ingresos" value={formatMoney(calc.totalIngresos)} />
      <Row label="Total gastos" value={formatMoney(calc.totalGastos)} />
      <Row label="Margen base" value={formatMoney(calc.margenBase)} tone={calc.margenBase < 0 ? "text-red-600" : "text-gray-800"} />
      <Row label={`Margen inversión (${input.pctInversion}%)`} value={formatMoney(calc.margenInversion)} />
    </div>
    <div className="bg-gradient-to-r from-pink-500 to-rose-500 rounded-xl p-4 text-white">
      <p className="text-sm opacity-90">Margen ganancia</p>
      <p className="text-3xl font-bold">{formatMoney(calc.margenGanancia)}</p>
    </div>
    <div className="grid grid-cols-2 gap-3">
      {[
        [input.socio1, calc.parteSocio1],
        [input.socio2, calc.parteSocio2],
      ].map(([name, amount], i) => (
        <div key={i} className="bg-pink-50 border border-pink-200 rounded-xl p-3 text-center">
          <p className="text-xs text-gray-600 truncate">{name} (50%)</p>
          <p className="text-xl font-bold text-pink-700">{formatMoney(amount)}</p>
        </div>
      ))}
    </div>
  </div>
);
