import React, { useState, useEffect, useRef } from "react";
import { Modal } from "../UI";
import { quickCashAmounts } from "../../lib/cashMath";
import { CoinsIcon } from "../Icons";

// Modal de Calculadora de Vuelto para pago en efectivo
export const CashPaymentModal = ({ isOpen, onClose, total, onConfirm }) => {
  const [cashReceived, setCashReceived] = useState("");
  
  const quickAmounts = quickCashAmounts(total);
  const change = cashReceived ? parseInt(cashReceived) - total : 0;
  const isValid = cashReceived && parseInt(cashReceived) >= total;
  
  const handleConfirm = () => {
    if (isValid) {
      onConfirm({
        cashReceived: parseInt(cashReceived),
        change: change,
      });
    }
  };

  // Enter confirma (aunque el foco esté en un botón de monto rápido)
  const confirmRef = useRef(handleConfirm);
  useEffect(() => {
    confirmRef.current = handleConfirm;
  });
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        confirmRef.current();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [isOpen]);

  // Reset cuando se abre el modal
  useEffect(() => {
    if (isOpen) {
      setCashReceived("");
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="💵 Pago en Efectivo" fullScreenMobile>
      <div className="space-y-5 p-2 sm:p-4">
        {/* Total a pagar */}
        <div className="bg-gradient-to-r from-pink-500 to-rose-500 rounded-2xl p-5 text-center text-white shadow-lg">
          <p className="text-sm opacity-90 mb-1">Total a pagar</p>
          <p className="text-4xl font-bold">${total.toLocaleString("es-CL")}</p>
        </div>

        {/* Input de efectivo recibido */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Efectivo recibido
          </label>
          <div className="relative">
            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-2xl font-bold text-gray-400">$</span>
            <input
              type="number"
              value={cashReceived}
              onChange={(e) => setCashReceived(e.target.value)}
              placeholder="0"
              inputMode="numeric"
              className="w-full pl-10 pr-4 py-4 text-3xl font-bold text-center border-2 border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-green-500 touch-target"
              autoFocus
            />
          </div>
        </div>

        {/* Montos rápidos: exacto y billetes que cubren el total */}
        <div>
          <p className="text-sm font-medium text-gray-600 mb-2">Monto rápido</p>
          <div className="grid grid-cols-3 gap-2">
            {quickAmounts.map(({ amount, exact }) => (
              <button
                key={exact ? "exact" : amount}
                type="button"
                onClick={() => setCashReceived(amount.toString())}
                className={`py-3 px-2 rounded-xl font-semibold text-base transition-all touch-target ${
                  exact ? "col-span-3 " : ""
                }${
                  parseInt(cashReceived) === amount
                    ? "bg-green-500 text-white shadow-md"
                    : exact
                      ? "bg-blue-100 text-blue-700 active:bg-blue-200"
                      : "bg-gray-100 text-gray-700 active:bg-gray-200"
                }`}
              >
                {exact ? `💯 Exacto ($${amount.toLocaleString("es-CL")})` : `$${amount.toLocaleString("es-CL")}`}
              </button>
            ))}
          </div>
        </div>

        {/* Vuelto calculado */}
        <div className={`rounded-2xl p-4 text-center transition-all ${
          !cashReceived 
            ? "bg-gray-100" 
            : change >= 0 
              ? "bg-green-100 border-2 border-green-400" 
              : "bg-red-100 border-2 border-red-400"
        }`}>
          <p className="text-sm font-medium text-gray-600 mb-1">
            {change >= 0 ? "🪙 Vuelto a entregar" : "⚠️ Falta dinero"}
          </p>
          <p className={`text-3xl font-bold ${
            !cashReceived 
              ? "text-gray-400" 
              : change >= 0 
                ? "text-green-600" 
                : "text-red-600"
          }`}>
            ${Math.abs(change).toLocaleString("es-CL")}
          </p>
        </div>

        {/* Botones de acción */}
        <div className="flex gap-3 pt-2 pb-safe">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 px-4 py-3 text-base font-medium text-gray-700 bg-gray-100 border border-gray-300 rounded-xl active:bg-gray-200 touch-target"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!isValid}
            className="flex-1 px-4 py-3 text-base font-medium text-white bg-green-600 rounded-xl shadow-sm active:bg-green-700 disabled:bg-gray-300 disabled:text-gray-500 touch-target flex items-center justify-center gap-2"
          >
            <CoinsIcon className="w-5 h-5" />
            Confirmar (Enter)
          </button>
        </div>
      </div>
    </Modal>
  );
};
