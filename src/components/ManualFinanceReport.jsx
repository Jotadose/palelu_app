import React, { useState } from "react";
import { FinanceSection } from "./FinanceSection";
import { useFinanceSettings } from "../hooks/useFinanceSettings";
import { buildFinanceInput } from "../lib/finance";
import { ArrowLeftIcon } from "./Icons";

const KEY = "palelu.manualFinance.v1";

// Hoy en fecha local (nunca toISOString: en Chile cambia de día por UTC).
const todayLocal = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

const load = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || null;
  } catch {
    return null;
  }
};

const empty = (settings) => ({
  partido: "",
  fecha: todayLocal(),
  input: buildFinanceInput({ efectivo: 0, maquinas: 0, transferencia: 0 }, {}, settings),
});

// Calculadora suelta: sin evento, todo a mano. Se guarda solo en este dispositivo (localStorage).
export const ManualFinanceReport = ({ app, appId, onBack }) => {
  const { settings, save } = useFinanceSettings(app, appId);
  const [draft, setDraft] = useState(() => load() || empty(settings));
  const [version, setVersion] = useState(0);

  const persist = (input, partido, fecha) => {
    const next = { input, partido, fecha };
    setDraft(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* sin espacio o modo privado: se sigue sin guardar */
    }
  };

  const reset = () => {
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* nada */
    }
    setDraft(empty(settings));
    setVersion((v) => v + 1);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between no-print">
        <button onClick={onBack} className="flex items-center gap-1 text-pink-600 font-medium py-2 touch-target">
          <ArrowLeftIcon className="w-5 h-5" /> Volver
        </button>
        <button
          onClick={reset}
          className="px-3 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-xl active:bg-gray-200 touch-target"
        >
          Nuevo informe
        </button>
      </div>
      <p className="text-xs text-gray-500 no-print">
        Informe manual: para partidos sin la app. Se guarda solo en este dispositivo.
      </p>
      <FinanceSection
        key={version}
        editableHeader
        partido={draft.partido}
        fecha={draft.fecha}
        initialInput={draft.input}
        settings={settings}
        onSaveSettings={save}
        followSettings
        onChange={persist}
      />
    </div>
  );
};
