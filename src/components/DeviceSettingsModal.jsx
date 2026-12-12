import React, { useState } from "react";
import { Modal } from "./UI";
import { useDeviceSettings } from "../hooks/useDeviceSettings";
import { printTicket, sampleOrder } from "../lib/printTicket";

const Toggle = ({ label, hint, checked, onChange }) => (
  <button
    type="button"
    onClick={() => onChange(!checked)}
    className="w-full flex items-center justify-between gap-3 p-3 rounded-xl bg-gray-50 active:bg-gray-100 text-left touch-target"
    role="switch"
    aria-checked={checked}
  >
    <span>
      <span className="block text-sm font-medium text-gray-800">{label}</span>
      {hint && <span className="block text-xs text-gray-500">{hint}</span>}
    </span>
    <span className={`w-12 h-7 rounded-full p-0.5 flex-shrink-0 transition-colors ${checked ? "bg-pink-500" : "bg-gray-300"}`}>
      <span className={`block w-6 h-6 bg-white rounded-full shadow transition-transform ${checked ? "translate-x-5" : ""}`} />
    </span>
  </button>
);

const Choice = ({ options, value, onChange }) => (
  <div className="grid grid-cols-2 gap-2">
    {options.map((o) => (
      <button
        key={o.value}
        type="button"
        onClick={() => onChange(o.value)}
        className={`py-3 rounded-xl text-sm font-medium touch-target ${
          value === o.value ? "bg-pink-500 text-white shadow" : "bg-gray-100 text-gray-700 active:bg-gray-200"
        }`}
      >
        {o.label}
      </button>
    ))}
  </div>
);

// Campo con borrador propio: permite borrar y escribir otra letra sin que vuelva a "A".
const LetterInput = ({ value, onValid }) => {
  const [draft, setDraft] = useState(value);
  return (
    <input
      type="text"
      value={draft}
      maxLength={1}
      onChange={(e) => {
        const l = e.target.value.toUpperCase().replace(/[^A-Z]/g, "");
        setDraft(l);
        if (l) onValid(l);
      }}
      onFocus={(e) => e.target.select()}
      onBlur={() => setDraft(value)}
      className="w-20 px-4 py-3 text-2xl font-bold text-center uppercase border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-pink-500 touch-target"
      autoComplete="off"
    />
  );
};

export const DeviceSettingsModal = ({ isOpen, onClose }) => {
  const { settings, update } = useDeviceSettings();

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="⚙️ Este dispositivo" size="md">
      <div className="space-y-4 p-1 sm:p-2">
        <p className="text-xs text-gray-500">
          Estos ajustes se guardan solo en este celular, tablet o PC (cada caja tiene los suyos).
        </p>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Letra de esta caja</label>
          <LetterInput value={settings.cajaLetter} onValid={(l) => update({ cajaLetter: l })} />
          <p className="text-xs text-gray-500 mt-1">
            Las comandas salen como {settings.cajaLetter}-001, {settings.cajaLetter}-002… Cada caja debe tener una letra distinta.
          </p>
          {settings.cajaLetter === "A" && (
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2 mt-2">
              Todavía usas la letra "A". Si tienes más de una caja, cambia la letra de esta para que los números no se repitan.
            </p>
          )}
        </div>

        <Toggle
          label="Imprimir comanda"
          hint="Activa si esta caja tiene impresora"
          checked={settings.printEnabled}
          onChange={(v) => update({ printEnabled: v })}
        />
        {settings.printEnabled && (
          <>
            <Toggle
              label="Imprimir al cobrar"
              hint="Sin preguntar, apenas se confirma la venta"
              checked={settings.autoPrint}
              onChange={(v) => update({ autoPrint: v })}
            />
            <div>
              <p className="text-sm font-medium text-gray-700 mb-1">Copias</p>
              <Choice
                value={settings.copies}
                onChange={(v) => update({ copies: v })}
                options={[
                  { value: 1, label: "1 (cliente)" },
                  { value: 2, label: "2 (cliente + entrega)" },
                ]}
              />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-700 mb-1">Ancho del papel</p>
              <Choice
                value={settings.paperWidth}
                onChange={(v) => update({ paperWidth: v })}
                options={[
                  { value: "80", label: "80 mm" },
                  { value: "58", label: "58 mm" },
                ]}
              />
            </div>
            <button
              type="button"
              onClick={() => printTicket({ ...sampleOrder(), ticket: `${settings.cajaLetter}-000` }, settings)}
              className="w-full py-3 text-sm font-medium text-pink-700 bg-pink-100 rounded-xl active:bg-pink-200 touch-target"
            >
              🖨️ Imprimir comanda de prueba
            </button>
          </>
        )}
        <Toggle
          label="Cola de entregas"
          hint="Una persona cobra y otra entrega: ver pedidos pendientes"
          checked={settings.showDeliveryQueue}
          onChange={(v) => update({ showDeliveryQueue: v })}
        />

        <button
          type="button"
          onClick={onClose}
          className="w-full py-3 text-base font-medium text-white bg-pink-600 rounded-xl active:bg-pink-700 touch-target"
        >
          Listo
        </button>
      </div>
    </Modal>
  );
};
