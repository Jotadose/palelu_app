import React, { useMemo, useState } from "react";
import { Modal, Button } from "../UI";
import { MoneyInput } from "../MoneyInput";
import { SessionSummary } from "./SessionSummary";
import { DENOMINATIONS, countCash, sessionTotals, sessionClosing, diffTone } from "../../lib/cashMath";
import { formatMoney, parseMoney } from "../../lib/finance";
import { LockIcon, MinusIcon, PlusIcon } from "../Icons";

const Section = ({ title, children }) => (
  <section className="space-y-3">
    <h4 className="font-bold text-gray-800">{title}</h4>
    {children}
  </section>
);

const DiffBox = ({ label, value }) => {
  const tone = diffTone(value);
  return (
    <div className={`rounded-xl border-2 p-3 flex justify-between items-center ${tone.bg} ${tone.border}`} aria-live="polite">
      <span className={`font-medium ${tone.text}`}>
        {label}: {tone.label}
      </span>
      <span className={`font-bold text-lg ${tone.text}`}>
        {value > 0 ? "+" : ""}
        {formatMoney(value)}
      </span>
    </div>
  );
};

const ModeButton = ({ active, onClick, children }) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={active}
    className={`min-h-[44px] rounded-xl font-medium text-sm border-2 touch-target ${
      active ? "bg-pink-600 border-pink-600 text-white" : "bg-white border-gray-300 text-gray-700 active:bg-gray-100"
    }`}
  >
    {children}
  </button>
);

const DenominationRow = ({ value, qty, onChange }) => (
  <li className="flex items-center gap-2 py-1.5">
    <span className="w-20 font-bold text-gray-800">{formatMoney(value)}</span>
    <button
      type="button"
      onClick={() => onChange(Math.max(0, qty - 1))}
      aria-label={`Quitar uno de ${formatMoney(value)}`}
      className="w-11 h-11 flex items-center justify-center rounded-xl bg-gray-100 active:bg-gray-200 touch-target"
    >
      <MinusIcon className="w-4 h-4" />
    </button>
    <input
      type="text"
      inputMode="numeric"
      value={qty || ""}
      placeholder="0"
      onChange={(e) => onChange(Math.min(99999, parseMoney(e.target.value)))}
      onFocus={(e) => e.target.select()}
      aria-label={`Cantidad de ${formatMoney(value)}`}
      className="w-16 h-11 text-center text-base font-bold border-2 border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-pink-500"
    />
    <button
      type="button"
      onClick={() => onChange(qty + 1)}
      aria-label={`Agregar uno de ${formatMoney(value)}`}
      className="w-11 h-11 flex items-center justify-center rounded-xl bg-pink-100 text-pink-700 active:bg-pink-200 touch-target"
    >
      <PlusIcon className="w-4 h-4" />
    </button>
    <span className="flex-1 text-right text-sm text-gray-600">{qty ? formatMoney(value * qty) : ""}</span>
  </li>
);

const CloseForm = ({ target, onClose, onConfirm }) => {
  const { session, orders, movements } = target;
  const totals = useMemo(() => sessionTotals(orders, movements), [orders, movements]);
  const [mode, setMode] = useState("billetes");
  const [denominations, setDenominations] = useState({});
  const [totalCash, setTotalCash] = useState(null); // null = aún no ingresado
  const [declared, setDeclared] = useState(totals.tarjeta); // cierre del Point, pre-rellenado con lo registrado
  const [notes, setNotes] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState(null);

  const counted = mode === "billetes" ? countCash(denominations) : totalCash;
  const closing = sessionClosing({
    initialCash: session.initialCash,
    totals,
    countedCash: counted ?? 0,
    declaredMachines: declared,
  });

  const handleClose = () => {
    const count =
      mode === "billetes"
        ? { mode: "billetes", denominations: Object.fromEntries(Object.entries(denominations).filter(([, q]) => q > 0)), cash: counted }
        : { mode: "total", cash: counted };
    setResult(onConfirm({ count, declaredMachines: declared, notes }, target));
  };

  if (result) {
    return (
      <div className="space-y-4">
        <SessionSummary session={result} />
        <Button type="button" variant="primary" onClick={onClose} className="w-full py-3 touch-target pb-safe">
          Listo
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-gray-50 rounded-xl p-3 text-sm space-y-1">
        <div className="flex justify-between"><span className="text-gray-600">Fondo inicial</span><b>{formatMoney(session.initialCash)}</b></div>
        <div className="flex justify-between"><span className="text-gray-600">Ventas del turno</span><b className="text-green-600">{formatMoney(totals.ventas)}</b></div>
      </div>

      <Section title="1. Efectivo">
        <div className="grid grid-cols-2 gap-2">
          <ModeButton active={mode === "billetes"} onClick={() => setMode("billetes")}>Contar por billetes</ModeButton>
          <ModeButton active={mode === "total"} onClick={() => setMode("total")}>Ingresar total</ModeButton>
        </div>

        {mode === "billetes" ? (
          <ul className="divide-y">
            {DENOMINATIONS.map((d) => (
              <DenominationRow
                key={d}
                value={d}
                qty={denominations[d] || 0}
                onChange={(q) => setDenominations((prev) => ({ ...prev, [d]: q }))}
              />
            ))}
          </ul>
        ) : (
          <MoneyInput label="Efectivo contado" value={totalCash} onChange={setTotalCash} />
        )}

        <div className="bg-blue-50 rounded-xl p-3 text-sm space-y-1">
          <div className="flex justify-between"><span className="text-blue-800">Efectivo esperado</span><b className="text-blue-800">{formatMoney(closing.expected.cash)}</b></div>
          <div className="flex justify-between"><span className="text-blue-800">Efectivo contado</span><b className="text-blue-800">{counted === null ? "—" : formatMoney(counted)}</b></div>
          <p className="text-xs text-blue-600">Fondo + ventas en efectivo{totals.ingresos > 0 ? " + ingresos" : ""} − gastos − retiros</p>
        </div>
        {counted !== null && <DiffBox label="Efectivo" value={closing.difference.cash} />}
      </Section>

      <Section title="2. Máquinas">
        <MoneyInput
          label="Total del cierre del Point"
          value={declared}
          onChange={setDeclared}
          hint={`Registrado en la app: ${formatMoney(totals.tarjeta)}`}
        />
        <DiffBox label="Máquinas" value={closing.difference.card ?? 0} />
      </Section>

      <Section title="3. Transferencias">
        <div className="bg-gray-50 rounded-xl p-3 text-sm flex justify-between">
          <span className="text-gray-600">Registradas (solo informativo)</span>
          <b>{formatMoney(totals.transferencia)}</b>
        </div>
      </Section>

      <label className="block">
        <span className="block text-sm font-medium text-gray-700 mb-1">Notas (opcional)</span>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          className="w-full px-3 py-3 text-base border-2 border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-pink-500"
          placeholder="Observaciones del cierre..."
        />
      </label>

      {confirming ? (
        <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-xl p-3 text-sm" role="alert">
          <span className="flex-1 text-red-800">¿Cerrar la caja? No se puede deshacer.</span>
          <button type="button" onClick={handleClose} className="px-3 py-2 rounded-lg bg-red-600 text-white font-medium touch-target">
            Sí, cerrar
          </button>
          <button type="button" onClick={() => setConfirming(false)} className="px-3 py-2 rounded-lg bg-white border border-gray-300 text-gray-700 touch-target">
            No
          </button>
        </div>
      ) : (
        <div className="flex gap-3 pb-safe">
          <Button type="button" variant="outline" onClick={onClose} className="flex-1 py-3 touch-target">
            Cancelar
          </Button>
          <Button
            type="button"
            variant="danger"
            icon={LockIcon}
            disabled={counted === null}
            onClick={() => setConfirming(true)}
            className="flex-1 py-3 touch-target"
          >
            Cerrar caja
          </Button>
        </div>
      )}
    </div>
  );
};

// target: { session, orders, movements } de la caja que se cierra (o null = cerrado).
// onConfirm(payload, target) debe devolver la sesión cerrada para mostrar el resumen.
export const CloseCajaModal = ({ target, onClose, onConfirm }) => {
  if (!target) return null;
  return (
    <Modal isOpen onClose={onClose} title={`Cerrar caja ${target.session.cajaLetter || ""}`.trim()} size="lg" fullScreenMobile>
      <CloseForm target={target} onClose={onClose} onConfirm={onConfirm} />
    </Modal>
  );
};
