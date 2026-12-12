import React, { useState } from "react";
import { useToast } from "../contexts/ToastContext";

const toPct = (text, fallback) => {
  const n = parseFloat(String(text).replace(",", "."));
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : fallback;
};

const Field = ({ label, children }) => (
  <label className="block">
    <span className="block text-xs font-medium text-gray-600 mb-1">{label}</span>
    {children}
  </label>
);

const inputCls =
  "w-full px-3 py-3 border-2 border-gray-300 rounded-xl text-base focus:outline-none focus:ring-2 focus:ring-pink-500 touch-target";

// Panel plegable "Configuración del informe": socios y porcentajes compartidos.
export const FinanceSettingsPanel = ({ settings, onSave }) => {
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);

  const toggle = () => {
    if (!open) {
      setDraft({
        socio1: settings.socio1,
        socio2: settings.socio2,
        pctInversion: String(settings.pctInversion).replace(".", ","),
        pctIVA: String(settings.pctIVA).replace(".", ","),
      });
    }
    setOpen(!open);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave({
        socio1: draft.socio1.trim() || "Socio 1",
        socio2: draft.socio2.trim() || "Socio 2",
        pctInversion: toPct(draft.pctInversion, settings.pctInversion),
        pctIVA: toPct(draft.pctIVA, settings.pctIVA),
      });
      showToast("Configuración guardada");
      setOpen(false);
    } catch (e) {
      console.error("Error guardando configuración:", e);
      showToast("No se pudo guardar la configuración", "error");
    } finally {
      setSaving(false);
    }
  };

  const set = (k) => (e) => setDraft((d) => ({ ...d, [k]: e.target.value }));

  return (
    <div className="border rounded-xl bg-gray-50 no-print">
      <button
        type="button"
        onClick={toggle}
        className="w-full text-left px-4 py-3 text-sm font-medium text-gray-700 touch-target"
      >
        ⚙ Configuración del informe {open ? "▲" : "▼"}
      </button>
      {open && draft && (
        <div className="px-4 pb-4 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Socio 1">
              <input value={draft.socio1} onChange={set("socio1")} className={inputCls} />
            </Field>
            <Field label="Socio 2">
              <input value={draft.socio2} onChange={set("socio2")} className={inputCls} />
            </Field>
            <Field label="% inversión">
              <input inputMode="decimal" value={draft.pctInversion} onChange={set("pctInversion")} className={inputCls} />
            </Field>
            <Field label="% IVA máquinas">
              <input inputMode="decimal" value={draft.pctIVA} onChange={set("pctIVA")} className={inputCls} />
            </Field>
          </div>
          <p className="text-xs text-gray-500">15,9 % ≈ 19/119 (IVA incluido en el cobro de las máquinas).</p>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="w-full px-4 py-3 text-base font-bold text-white bg-pink-600 rounded-xl active:bg-pink-700 disabled:bg-pink-300 touch-target"
          >
            {saving ? "Guardando..." : "Guardar configuración"}
          </button>
        </div>
      )}
    </div>
  );
};
