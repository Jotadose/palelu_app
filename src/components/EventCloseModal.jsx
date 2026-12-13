import React, { useState, useEffect, useMemo } from "react";
import { Modal } from "./UI";
import { useToast } from "../contexts/ToastContext";
import { PackageIcon } from "./Icons";
import { useEvent } from "../contexts/EventContext";
import { FinanceFields, FinanceResult } from "./FinanceForm";
import { FinanceSettingsPanel } from "./FinanceSettingsPanel";
import { buildEventSummary, closingLine, expectedRemaining, formatCLP } from "../lib/inventoryMath";
import { buildFinanceInput, financeReport, fromSalesOf, fromCajaOf, newExtra } from "../lib/finance";
import { eventCashSummary } from "../lib/cashMath";

// Cierre por conteo: una fila por producto con lo que volvió pre-rellenado.
export const EventCloseModal = ({ isOpen, onClose, event, eventInventory, onCloseEvent, financeSettings, onSaveFinanceSettings }) => {
  const { showToast } = useToast();
  const { fetchEventOrders, fetchEventExpenses, fetchEventSessions } = useEvent();
  const [step, setStep] = useState(1);
  const [orders, setOrders] = useState(null);
  const [fin, setFin] = useState(null); // expenses + incomes editables
  const [skipFinance, setSkipFinance] = useState(false);
  const [counted, setCounted] = useState({});
  const [isLoading, setIsLoading] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [openCajas, setOpenCajas] = useState([]); // letras de cajas del evento aún abiertas

  // Al abrir, el conteo parte en lo esperado (taken - sold - waste)
  useEffect(() => {
    if (!isOpen) return;
    const initial = {};
    (eventInventory || []).forEach((item) => {
      initial[item.productId] = String(expectedRemaining(item));
    });
    setCounted(initial);
    setShowConfirm(false);
    setStep(1);
    setSkipFinance(false);
    setOrders(null);
    setFin(null);
    setOpenCajas([]);
    // Ventas y gastos de caja del evento para pre-rellenar el paso de gastos
    let cancelled = false;
    Promise.all([
      fetchEventOrders(event.id),
      fetchEventExpenses(event).catch(() => []),
      fetchEventSessions(event.id).catch(() => []),
    ])
      .then(([ords, exps, sessions]) => {
        if (cancelled) return;
        const fromSales = fromSalesOf(buildEventSummary({ orders: ords }).sales.byPayment);
        // Con todas las cajas del evento cerradas, el informe parte del arqueo real
        const open = sessions.filter((s) => s.status === "open");
        const fromCaja = open.length === 0 ? fromCajaOf(eventCashSummary(sessions.filter((s) => s.status === "closed"))) : null;
        setOpenCajas(open.map((s) => s.cajaLetter || "?").sort());
        const st = financeSettings || {};
        setOrders(ords);
        setFin({
          ...buildFinanceInput(
            fromCaja || fromSales,
            {
              gastosFijos: st.defaultGastosFijos,
              bencina: st.defaultBencina,
              gastoProrrateado: st.defaultGastoProrrateado,
              otrosGastos: exps
                .filter((m) => Number(m.amount) > 0)
                .map((m) => newExtra(m.description || m.category || "Gasto de caja", Math.round(Number(m.amount)))),
            },
            st
          ),
          fromSales,
          fromCaja,
        });
      })
      .catch((e) => {
        console.error("Error preparando gastos del partido:", e);
        if (!cancelled) setOrders([]);
      });
    return () => {
      cancelled = true;
    };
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

  // Con config actualizada (socios/%), el input sigue las últimas opciones
  const finInput = useMemo(() => {
    if (!fin) return null;
    const st = financeSettings || {};
    return { ...fin, pctIVA: st.pctIVA ?? fin.pctIVA, pctInversion: st.pctInversion ?? fin.pctInversion, socio1: st.socio1 ?? fin.socio1, socio2: st.socio2 ?? fin.socio2 };
  }, [fin, financeSettings]);
  const finCalc = useMemo(() => (finInput ? financeReport(finInput) : null), [finInput]);

  const handleConfirm = async () => {
    if (isLoading) return;
    setIsLoading(true);
    try {
      const result = {};
      rows.forEach(({ item, line }) => {
        result[item.productId] = line.returned;
      });
      let finance;
      if (finInput) {
        const base = { ...finInput };
        delete base.fromSales;
        delete base.fromCaja;
        const fromCaja = fin.fromCaja || undefined;
        finance = skipFinance
          ? { input: { ...base, gastosFijos: 0, bencina: 0, gastoProrrateado: 0, otrosGastos: [] }, pending: true, fromCaja }
          : { input: base, pending: false, fromCaja };
      }
      await onCloseEvent(event.id, result, { orders, finance });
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

  const openCajasWarning = openCajas.length > 0 && (
    <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 text-sm text-amber-900" role="alert">
      Hay {openCajas.length} {openCajas.length === 1 ? "caja abierta" : "cajas abiertas"} ({openCajas.join(", ")}): ciérralas primero para usar el
      arqueo real. Si continúas, el informe usa las ventas registradas.
    </div>
  );

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="🔚 Cerrar evento" size="lg" fullScreenMobile>
      <div className="space-y-4">
        <div className="bg-gradient-to-r from-pink-500 to-rose-500 rounded-xl p-4 text-white">
          <h3 className="font-bold text-lg">{event?.name}</h3>
          <p className="text-sm opacity-90">📅 {event?.date}</p>
        </div>

        {step === 1 && (<>
        {openCajasWarning}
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
            onClick={() => setStep(2)}
            disabled={isLoading || rows.length === 0}
            className="flex-1 px-4 py-3 text-base font-bold text-white bg-pink-600 rounded-xl shadow-sm active:bg-pink-700 disabled:bg-gray-300 touch-target"
          >
            Siguiente: gastos del partido
          </button>
        </div>
        </>)}

        {step === 2 && (
          <div className="space-y-4">
            <h4 className="text-lg font-bold text-gray-800">Gastos del partido</h4>
            {openCajasWarning}
            {!finInput ? (
              <p className="text-center text-gray-500 py-6">
                {orders ? "No se pudieron cargar las ventas; puedes cerrar sin informe financiero." : "Cargando ventas y gastos..."}
              </p>
            ) : (
              <>
                <p className="text-sm text-gray-600">
                  Ya viene lleno con {fin?.fromCaja ? "el arqueo de caja" : "las ventas"}, tus últimos gastos y los gastos de caja del evento. Todo se puede corregir.
                </p>
                <FinanceFields
                  input={finInput}
                  fromSales={fin.fromSales}
                  fromCaja={fin.fromCaja || undefined}
                  ivaMaquinas={finCalc.ivaMaquinas}
                  onChange={(patch) => setFin((f) => ({ ...f, ...patch }))}
                />
                <FinanceResult input={finInput} calc={finCalc} />
                {financeSettings && onSaveFinanceSettings && (
                  <FinanceSettingsPanel settings={financeSettings} onSave={onSaveFinanceSettings} />
                )}
              </>
            )}
            <div className="flex flex-col gap-2 pt-2">
              <button
                onClick={() => {
                  setSkipFinance(false);
                  setShowConfirm(true);
                }}
                disabled={isLoading}
                className="w-full px-4 py-3 text-base font-bold text-white bg-pink-600 rounded-xl shadow-sm active:bg-pink-700 disabled:bg-gray-300 touch-target"
              >
                Cerrar evento
              </button>
              <div className="flex gap-2">
                <button
                  onClick={() => setStep(1)}
                  className="flex-1 px-4 py-3 text-base font-medium text-gray-700 bg-gray-100 border border-gray-300 rounded-xl active:bg-gray-200 touch-target"
                >
                  Volver al conteo
                </button>
                <button
                  onClick={() => {
                    setSkipFinance(true);
                    setShowConfirm(true);
                  }}
                  disabled={isLoading}
                  className="flex-1 px-4 py-3 text-base font-medium text-pink-700 bg-pink-50 border border-pink-200 rounded-xl active:bg-pink-100 touch-target"
                >
                  Completar después
                </button>
              </div>
            </div>
          </div>
        )}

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
