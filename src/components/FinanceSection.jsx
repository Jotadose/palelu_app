import React, { useMemo, useState } from "react";
import { Modal } from "./UI";
import { FinanceFields, FinanceResult } from "./FinanceForm";
import { FinanceSettingsPanel } from "./FinanceSettingsPanel";
import { useToast } from "../contexts/ToastContext";
import { financeReport, financeText, longDate } from "../lib/finance";

const copyText = async (text) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fallback para navegadores sin Clipboard API (o sin https)
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
};

// Sección "Informe financiero". Se usa en el informe del evento y en el informe manual.
// - initialInput / fromSales: valores de partida (todo editable).
// - followSettings: socios y % salen de la configuración compartida (informe sin guardar / manual).
// - onSave(input): si existe, aparece "Guardar cambios" cuando hay cambios.
// - onChange(input, partido, fecha): aviso al padre (p. ej. para guardar borrador local).
export const FinanceSection = ({
  partido: initialPartido,
  fecha: initialFecha,
  editableHeader = false,
  initialInput,
  fromSales,
  settings,
  onSaveSettings,
  followSettings = false,
  onSave,
  onChange,
  pending = false,
  unsaved = false,
}) => {
  const { showToast } = useToast();
  const [input, setInput] = useState(initialInput);
  const [partido, setPartido] = useState(initialPartido || "");
  const [fecha, setFecha] = useState(initialFecha || "");
  const [savedSnapshot, setSavedSnapshot] = useState(JSON.stringify(initialInput));
  const [showText, setShowText] = useState(false);
  const [saving, setSaving] = useState(false);

  const effective = useMemo(
    () =>
      followSettings
        ? {
            ...input,
            pctIVA: settings.pctIVA,
            pctInversion: settings.pctInversion,
            socio1: settings.socio1,
            socio2: settings.socio2,
          }
        : input,
    [input, followSettings, settings]
  );
  const calc = useMemo(() => financeReport(effective), [effective]);
  const text = useMemo(() => financeText({ partido, fecha, ...effective }, calc), [partido, fecha, effective, calc]);
  const dirty = JSON.stringify(input) !== savedSnapshot;

  const patch = (p) => {
    const next = { ...input, ...p };
    setInput(next);
    onChange?.(next, partido, fecha);
  };

  const handleCopy = async () => {
    if (await copyText(text)) showToast("Texto copiado");
    else showToast("No se pudo copiar, usa Ver texto", "error");
  };

  const handleWhatsApp = () => {
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank");
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(effective);
      setInput(effective);
      setSavedSnapshot(JSON.stringify(effective));
      showToast("Informe financiero guardado");
    } catch (e) {
      console.error("Error guardando informe financiero:", e);
      showToast("No se pudo guardar el informe", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <h3 className="text-lg font-bold text-gray-800">📊 Informe financiero</h3>

      {pending && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-sm text-amber-800">
          Faltan los gastos del partido. Complétalos y guarda para dejar el informe listo.
        </div>
      )}
      {unsaved && !pending && onSave && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-sm text-amber-800">
          Informe sin guardar: se armó con las ventas registradas. Revisa los valores y guarda.
        </div>
      )}

      <div className="bg-white rounded-xl shadow-sm border p-4 space-y-3">
        {editableHeader ? (
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-sm font-medium text-gray-700 mb-1">Partido</span>
              <input
                value={partido}
                onChange={(e) => {
                  setPartido(e.target.value);
                  onChange?.(input, e.target.value, fecha);
                }}
                className="w-full px-3 py-3 border-2 border-gray-300 rounded-xl text-base focus:outline-none focus:ring-2 focus:ring-pink-500 touch-target"
              />
            </label>
            <label className="block">
              <span className="block text-sm font-medium text-gray-700 mb-1">Fecha</span>
              <input
                type="date"
                value={fecha}
                onChange={(e) => {
                  setFecha(e.target.value);
                  onChange?.(input, partido, e.target.value);
                }}
                className="w-full px-3 py-3 border-2 border-gray-300 rounded-xl text-base focus:outline-none focus:ring-2 focus:ring-pink-500 touch-target"
              />
            </label>
          </div>
        ) : (
          <div>
            <p className="font-bold text-gray-800">{partido}</p>
            <p className="text-sm text-gray-500">📅 {longDate(fecha)}</p>
          </div>
        )}

        <FinanceFields input={effective} onChange={patch} fromSales={fromSales} ivaMaquinas={calc.ivaMaquinas} />
      </div>

      <FinanceResult input={effective} calc={calc} />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 no-print">
        <button
          onClick={handleWhatsApp}
          style={{ backgroundColor: "#25D366" }}
          className="px-4 py-3 text-base font-bold text-white rounded-xl active:opacity-80 touch-target"
        >
          Enviar por WhatsApp
        </button>
        <button
          onClick={handleCopy}
          className="px-4 py-3 text-base font-medium text-gray-700 bg-gray-100 border border-gray-300 rounded-xl active:bg-gray-200 touch-target"
        >
          Copiar texto
        </button>
        <button
          onClick={() => setShowText(true)}
          className="px-4 py-3 text-base font-medium text-gray-700 bg-gray-100 border border-gray-300 rounded-xl active:bg-gray-200 touch-target"
        >
          Ver texto
        </button>
      </div>

      {onSave && (dirty || unsaved || pending) && (
        <button
          onClick={handleSave}
          disabled={saving}
          className="w-full px-4 py-3 text-base font-bold text-white bg-pink-600 rounded-xl active:bg-pink-700 disabled:bg-pink-300 no-print touch-target"
        >
          {saving ? "Guardando..." : "Guardar cambios"}
        </button>
      )}

      <FinanceSettingsPanel settings={settings} onSave={onSaveSettings} />
      {!followSettings && (
        <p className="text-xs text-gray-400 no-print">
          Los porcentajes y socios de este informe quedaron fijos al guardarlo; la configuración nueva aplica a informes futuros.
        </p>
      )}

      <Modal isOpen={showText} onClose={() => setShowText(false)} title="Texto del informe" size="lg">
        <textarea
          readOnly
          value={text}
          onFocus={(e) => e.target.select()}
          rows={18}
          className="w-full p-3 border-2 border-gray-300 rounded-xl font-mono text-sm"
        />
        <button
          onClick={handleCopy}
          className="mt-3 w-full px-4 py-3 text-base font-bold text-white bg-pink-600 rounded-xl active:bg-pink-700 touch-target"
        >
          Copiar texto
        </button>
      </Modal>
    </div>
  );
};
