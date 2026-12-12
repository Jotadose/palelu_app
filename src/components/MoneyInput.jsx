import React from "react";
import { moneyInputValue, parseMoney } from "../lib/finance";

// Campo de dinero (CLP entero): teclado numérico, miles con punto mientras se escribe
// y selecciona todo al enfocar. `value` es un número; `onChange` recibe un número.
export const MoneyInput = ({ label, value, onChange, hint, className = "" }) => (
  <label className={`block ${className}`}>
    {label && <span className="block text-sm font-medium text-gray-700 mb-1">{label}</span>}
    <div className="relative">
      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 font-medium">$</span>
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder="0"
        value={moneyInputValue(value)}
        onChange={(e) => onChange(parseMoney(e.target.value))}
        onFocus={(e) => e.target.select()}
        className="w-full pl-7 pr-3 py-3 border-2 border-gray-300 rounded-xl text-base font-bold text-right focus:outline-none focus:ring-2 focus:ring-pink-500 touch-target"
      />
    </div>
    {hint && <span className="block text-xs text-gray-400 mt-0.5 text-right">{hint}</span>}
  </label>
);
