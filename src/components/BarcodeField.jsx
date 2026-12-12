import React, { useRef } from "react";

// Campo de código de barras. "Escanear" enfoca el input para que el lector (que
// funciona como teclado) escriba ahí. Enter no envía el formulario.
export const BarcodeField = ({ value, onChange, products = [], excludeId = null }) => {
  const inputRef = useRef(null);
  const code = value.trim();
  const duplicate = code
    ? products.find((p) => p.id !== excludeId && p.active !== false && p.barcode && p.barcode === code)
    : null;

  const focusScan = () => {
    inputRef.current?.focus();
    inputRef.current?.select();
  };

  return (
    <div>
      <label className="block text-sm font-medium text-gray-700">🔖 Código de barras (opcional)</label>
      <div className="mt-1 flex gap-2">
        <input
          ref={inputRef}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.preventDefault();
          }}
          placeholder="Escanea o escribe el código"
          inputMode="numeric"
          autoComplete="off"
          className="flex-1 min-w-0 block px-4 py-3 text-base border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-pink-500 touch-target"
        />
        <button
          type="button"
          onClick={focusScan}
          className="px-4 py-3 text-sm font-medium text-pink-700 bg-pink-100 rounded-xl active:bg-pink-200 touch-target"
        >
          Escanear
        </button>
      </div>
      {duplicate && (
        <p className="mt-1 text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2">
          Ojo: este código ya está asignado a "{duplicate.name}". Puedes guardar igual, pero el lector sumará el primero que encuentre.
        </p>
      )}
    </div>
  );
};
