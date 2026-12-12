import React, { useState, useEffect, useMemo } from "react";
import { Modal } from "./UI";
import { useToast } from "../contexts/ToastContext";
import { PackageIcon } from "./Icons";
import { closingLine, expectedRemaining, formatCLP } from "../lib/inventoryMath";

// Cierre por conteo: una fila por producto con lo que volvió pre-rellenado.
export const EventCloseModal = ({ isOpen, onClose, event, eventInventory, onCloseEvent }) => {
  const { showToast } = useToast();
  const [counted, setCounted] = useState({});
  const [isLoading, setIsLoading] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  // Al abrir, el conteo parte en lo esperado (taken - sold - waste)
  useEffect(() => {
    if (!isOpen) return;
    const initial = {};
    (eventInventory || []).forEach((item) => {
      initial[item.productId] = String(expectedRemaining(item));
    });
    setCounted(initial);
    setShowConfirm(false);
    // Solo al abrir: no pisar lo que el usuario escribe cuando entra una venta
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const rows = useMemo(
    () =>
      (eventInventory || []).map((item) => {
        const value = counted[item.productId] ?? String(expectedRemaining(item));
        const line = closingLine(item, value === "" ? 0 : value);
        return { item, value, line };
      }),
    [eventInventory, counted]
  );

  const totals = useMemo(
    () =>
      rows.reduce(
        (t, { item, line }) => ({
          returned: t.returned + line.returned,
          missing: t.missing + line.missing,
          surplus: t.surplus + line.surplus,
          sales: t.sales + line.sold * (item.price || 0),
        }),
        { returned: 0, missing: 0, surplus: 0, sales: 0 }
      ),
    [rows]
  );

  const handleConfirm = async () => {
    if (isLoading) return;
    setIsLoading(true);
    try {
      const result = {};
      rows.forEach(({ item, line }) => {
        result[item.productId] = line.returned;
      });
      await onCloseEvent(event.id, result);
      showToast("Evento cerrado, stock devuelto a bodega");
      onClose();
    } catch (error) {
      console.error("Error cerrando evento:", error);
      showToast("Error al cerrar el evento", "error");
    } finally {
      setIsLoading(false);
      setShowConfirm(false);
    }
  };

  if (!isOpen) return null;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="🔚 Cerrar evento" size="lg" fullScreenMobile>
      <div className="space-y-4">
        <div className="bg-gradient-to-r from-pink-500 to-rose-500 rounded-xl p-4 text-white">
          <h3 className="font-bold text-lg">{event?.name}</h3>
          <p className="text-sm opacity-90">📅 {event?.date}</p>
        </div>

        <p className="text-sm text-gray-600">
          Cuenta lo que vuelve a bodega. Ya viene lleno con lo que debería quedar; cámbialo solo si el conteo es distinto.
        </p>

        {rows.length === 0 ? (
          <div className="text-center py-8 text-gray-500">
            <PackageIcon className="w-12 h-12 mx-auto mb-2 text-gray-300" />
            <p>No hay productos en el inventario del evento</p>
          </div>
        ) : (
          <ul className="divide-y border rounded-xl">
            {rows.map(({ item, value, line }) => (
              <li key={item.productId} className="p-3 space-y-1">
                <p className="font-medium text-sm">{item.name}</p>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-gray-500">
                    llevaste {line.taken} · vendiste {line.sold}
                    {item.waste > 0 && ` · merma ${item.waste}`}
                  </p>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-gray-500">volvieron</span>
                    <input
                      type="number"
                      min="0"
                      inputMode="numeric"
                      value={value}
                      onChange={(e) => setCounted((c) => ({ ...c, [item.productId]: e.target.value }))}
                      className="w-16 text-center py-2 border-2 border-gray-300 rounded-lg text-base font-bold focus:outline-none focus:ring-2 focus:ring-pink-500"
                    />
                  </div>
                </div>
                {line.missing > 0 && <p className="text-xs font-medium text-red-600 text-right">merma {line.missing}</p>}
                {line.surplus > 0 && <p className="text-xs font-medium text-amber-600 text-right">sobran {line.surplus}</p>}
              </li>
            ))}
          </ul>
        )}

        <div className="flex gap-3 pt-2">
          <button
            onClick={onClose}
            className="flex-1 px-4 py-3 text-base font-medium text-gray-700 bg-gray-100 border border-gray-300 rounded-xl active:bg-gray-200 touch-target"
          >
            Cancelar
          </button>
          <button
            onClick={() => setShowConfirm(true)}
            disabled={isLoading || rows.length === 0}
            className="flex-1 px-4 py-3 text-base font-bold text-white bg-pink-600 rounded-xl shadow-sm active:bg-pink-700 disabled:bg-gray-300 touch-target"
          >
            Cerrar y devolver a bodega
          </button>
        </div>

        {showConfirm && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[100] p-4">
            <div className="bg-white rounded-2xl p-6 max-w-sm w-full shadow-2xl">
              <h3 className="font-bold text-lg text-center mb-3">¿Cerrar el evento?</h3>
              <ul className="text-sm text-gray-700 space-y-1 mb-4">
                <li>📦 Vuelven a bodega: <b>{totals.returned}</b> unidades</li>
                <li>🗑️ Merma: <b className={totals.missing ? "text-red-600" : ""}>{totals.missing}</b></li>
                {totals.surplus > 0 && <li>➕ Sobrantes: <b className="text-amber-600">{totals.surplus}</b></li>}
                <li>💰 Ventas (aprox.): <b>{formatCLP(totals.sales)}</b></li>
              </ul>
              <p className="text-xs text-gray-500 text-center mb-4">Esta acción no se puede deshacer.</p>
              <div className="flex gap-3">
                <button
                  onClick={() => setShowConfirm(false)}
                  className="flex-1 px-4 py-3 text-base font-medium text-gray-700 bg-gray-100 rounded-xl active:bg-gray-200"
                >
                  Volver
                </button>
                <button
                  onClick={handleConfirm}
                  disabled={isLoading}
                  className="flex-1 px-4 py-3 text-base font-medium text-white bg-pink-600 rounded-xl active:bg-pink-700 disabled:bg-pink-300"
                >
                  {isLoading ? "Cerrando..." : "Sí, cerrar"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
