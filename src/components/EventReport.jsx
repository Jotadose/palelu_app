import React, { useState, useEffect } from "react";
import { useEvent } from "../contexts/EventContext";
import { useToast } from "../contexts/ToastContext";
import { ArrowLeftIcon, PrinterIcon, CopyIcon } from "./Icons";
import { FinanceSection } from "./FinanceSection";
import { useFinanceSettings } from "../hooks/useFinanceSettings";
import { buildFinanceInput, fromSalesOf, fromCajaOf } from "../lib/finance";
import { eventCashSummary } from "../lib/cashMath";
import { buildEventSummary, formatCLP, summaryToText } from "../lib/inventoryMath";

const paymentLabels = {
  efectivo: { label: "💵 Efectivo", bar: "bg-green-500" },
  transferencia: { label: "📱 Transferencia", bar: "bg-blue-500" },
  tarjeta: { label: "💳 Tarjeta", bar: "bg-purple-500" },
};

const formatDuration = (event) => {
  const start = event.createdAt?.toDate?.();
  const end = event.closedAt?.toDate?.();
  if (!start || !end) return "";
  const mins = Math.max(0, Math.round((end - start) / 60000));
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  return h >= 24 ? `${Math.floor(h / 24)} d ${h % 24} h` : `${h} h ${mins % 60} min`;
};

const Kpi = ({ title, value, hint, tone = "text-gray-800" }) => (
  <div className="bg-white rounded-xl shadow-sm border p-3">
    <p className="text-xs text-gray-500">{title}</p>
    <p className={`text-lg sm:text-xl font-bold ${tone}`}>{value}</p>
    {hint && <p className="text-[11px] text-gray-400">{hint}</p>}
  </div>
);

// Informe de cierre. Lee event.summary; si el evento es viejo, lo calcula al vuelo.
export const EventReport = ({ event, onBack, app, appId }) => {
  const { showToast } = useToast();
  const { fetchEventInventory, fetchEventOrders, fetchEventSessions, saveEventFinance } = useEvent();
  const { settings: financeSettings, save: saveFinanceSettings } = useFinanceSettings(app, appId);
  const [computed, setComputed] = useState(null);
  const [error, setError] = useState(false);
  // Arqueo de las cajas del evento (solo si el informe aún no se guardó): undefined = cargando
  const [cajaState, setCajaState] = useState(undefined);

  const stored = event.summary || null;

  useEffect(() => {
    if (stored) return;
    let cancelled = false;
    setComputed(null);
    setError(false);
    Promise.all([fetchEventInventory(event.id), fetchEventOrders(event.id)])
      .then(([inventory, orders]) => {
        if (!cancelled) setComputed(buildEventSummary({ inventory, orders }));
      })
      .catch((e) => {
        console.error("Error calculando informe:", e);
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
    // fetch* cambian de identidad en cada render del provider; basta con el id del evento
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event.id, stored]);

  const s = stored || computed;
  const savedFinance = event.finance;

  useEffect(() => {
    if (savedFinance) return;
    let cancelled = false;
    setCajaState(undefined);
    fetchEventSessions(event.id)
      .then((sessions) => {
        if (cancelled) return;
        const open = sessions.some((x) => x.status === "open");
        setCajaState(open ? null : fromCajaOf(eventCashSummary(sessions.filter((x) => x.status === "closed"))));
      })
      .catch(() => {
        if (!cancelled) setCajaState(null);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event.id, savedFinance]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(summaryToText(event, s));
      showToast("Resumen copiado");
    } catch {
      showToast("No se pudo copiar", "error");
    }
  };

  const header = (
    <div className="flex items-center justify-between gap-2 no-print">
      {onBack ? (
        <button onClick={onBack} className="flex items-center gap-1 text-pink-600 font-medium py-2 touch-target">
          <ArrowLeftIcon className="w-5 h-5" /> Volver
        </button>
      ) : (
        <span />
      )}
      {s && (
        <div className="flex gap-2">
          <button onClick={handleCopy} className="flex items-center gap-1.5 px-3 py-2 bg-gray-100 rounded-xl text-sm font-medium active:bg-gray-200 touch-target">
            <CopyIcon className="w-4 h-4" /> Copiar resumen
          </button>
          <button onClick={() => window.print()} className="flex items-center gap-1.5 px-3 py-2 bg-pink-600 text-white rounded-xl text-sm font-medium active:bg-pink-700 touch-target">
            <PrinterIcon className="w-4 h-4" /> Imprimir / PDF
          </button>
        </div>
      )}
    </div>
  );

  if (!s) {
    return (
      <div className="space-y-4">
        {header}
        <p className="text-center text-gray-500 py-10">{error ? "No se pudo calcular el informe." : "Calculando informe..."}</p>
      </div>
    );
  }

  const payTotal = s.sales.gross || 0;
  const productName = (id) => s.items.find((i) => i.productId === id)?.name || id;
  const totals = s.items.reduce(
    (t, i) => ({
      taken: t.taken + i.taken,
      sold: t.sold + i.sold,
      returned: t.returned + i.returned,
      waste: t.waste + i.waste,
      revenue: t.revenue + i.revenue,
      soldCost: t.soldCost + i.soldCost,
      margin: t.margin + i.margin,
    }),
    { taken: 0, sold: 0, returned: 0, waste: 0, revenue: 0, soldCost: 0, margin: 0 }
  );

  return (
    <div className="space-y-4 report-print">
      {header}

      {(() => {
        const saved = event.finance;
        if (!saved && cajaState === undefined) {
          return <p className="text-center text-gray-500 py-6">Calculando informe financiero...</p>;
        }
        const fromSales = saved?.fromSales || fromSalesOf(s.sales.byPayment);
        const fromCaja = saved ? saved.fromCaja : cajaState;
        const initialInput = saved?.input || buildFinanceInput(fromCaja || fromSales, {}, financeSettings);
        return (
          <FinanceSection
            key={`${event.id}-${saved?.updatedAt?.toMillis?.() || "nuevo"}`}
            partido={event.name}
            fecha={event.date}
            initialInput={initialInput}
            fromSales={fromSales}
            fromCaja={fromCaja || undefined}
            settings={financeSettings}
            onSaveSettings={saveFinanceSettings}
            followSettings={!saved}
            unsaved={!saved}
            pending={!!saved?.pending}
            onSave={(input) => saveEventFinance(event.id, input, fromSales, fromCaja || undefined)}
          />
        );
      })()}

      <h3 className="text-lg font-bold text-gray-800 pt-2">Detalle de productos</h3>

      <div className="bg-gradient-to-r from-pink-500 to-rose-500 rounded-xl p-4 text-white print:bg-none print:text-black">
        <h2 className="text-xl font-bold">{event.name}</h2>
        <p className="text-sm opacity-90">
          📅 {event.date}
          {formatDuration(event) && ` · duración ${formatDuration(event)}`}
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <Kpi title="Ventas brutas" value={formatCLP(s.sales.gross)} tone="text-green-600" />
        <Kpi title="Neto" value={formatCLP(s.sales.net)} />
        <Kpi title="IVA 19%" value={formatCLP(s.sales.iva)} />
        <Kpi title="Costo de lo vendido" value={formatCLP(s.cost.soldCost)} />
        <Kpi title="Margen" value={formatCLP(s.margin.gross)} hint={`${s.margin.pct}% sobre neto`} tone={s.margin.gross >= 0 ? "text-green-600" : "text-red-600"} />
        <Kpi title="Merma" value={formatCLP(s.cost.wasteCost)} hint={`${s.units.waste} unidades`} tone={s.cost.wasteCost ? "text-red-600" : "text-gray-800"} />
        <Kpi title="Ganancia" value={formatCLP(s.profit)} tone={s.profit >= 0 ? "text-green-600" : "text-red-600"} />
        <Kpi title="Nº ventas" value={s.sales.orders} />
        <Kpi title="Ticket promedio" value={formatCLP(s.sales.avgTicket)} />
      </div>

      <div className="bg-white rounded-xl shadow-sm border p-4 space-y-3">
        <h3 className="font-bold text-gray-800">Medios de pago</h3>
        {Object.entries(paymentLabels).map(([key, { label, bar }]) => {
          const amount = s.sales.byPayment[key] || 0;
          const pct = payTotal > 0 ? Math.round((amount / payTotal) * 100) : 0;
          return (
            <div key={key}>
              <div className="flex justify-between text-sm">
                <span>{label}</span>
                <span className="font-medium">{formatCLP(amount)} · {pct}%</span>
              </div>
              <div className="h-2.5 bg-gray-100 rounded-full overflow-hidden">
                <div className={`h-full ${bar}`} style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })}
      </div>

      <div className="bg-white rounded-xl shadow-sm border overflow-hidden">
        <h3 className="font-bold text-gray-800 p-4 pb-2">Por producto</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm whitespace-nowrap">
            <thead className="bg-gray-50 text-gray-500 text-right">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Producto</th>
                <th className="px-3 py-2 font-medium">Llevé</th>
                <th className="px-3 py-2 font-medium">Vendí</th>
                <th className="px-3 py-2 font-medium">Volvió</th>
                <th className="px-3 py-2 font-medium">Merma</th>
                <th className="px-3 py-2 font-medium">Ventas $</th>
                <th className="px-3 py-2 font-medium">Costo $</th>
                <th className="px-3 py-2 font-medium">Margen $</th>
                <th className="px-3 py-2 font-medium">% total</th>
              </tr>
            </thead>
            <tbody className="text-right">
              {s.items.map((i) => (
                <tr key={i.productId} className="border-t">
                  <td className="px-3 py-2 text-left font-medium">{i.name}</td>
                  <td className="px-3 py-2">{i.taken}</td>
                  <td className="px-3 py-2">{i.sold}</td>
                  <td className="px-3 py-2">{i.returned}</td>
                  <td className={`px-3 py-2 ${i.waste ? "text-red-600 font-medium" : ""}`}>{i.waste}</td>
                  <td className="px-3 py-2">{formatCLP(i.revenue)}</td>
                  <td className="px-3 py-2">{formatCLP(i.soldCost)}</td>
                  <td className="px-3 py-2">{formatCLP(i.margin)}</td>
                  <td className="px-3 py-2">{i.share}%</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="text-right font-bold bg-gray-50 border-t-2">
              <tr>
                <td className="px-3 py-2 text-left">Total</td>
                <td className="px-3 py-2">{totals.taken}</td>
                <td className="px-3 py-2">{totals.sold}</td>
                <td className="px-3 py-2">{totals.returned}</td>
                <td className="px-3 py-2">{totals.waste}</td>
                <td className="px-3 py-2">{formatCLP(totals.revenue)}</td>
                <td className="px-3 py-2">{formatCLP(totals.soldCost)}</td>
                <td className="px-3 py-2">{formatCLP(totals.margin)}</td>
                <td className="px-3 py-2">100%</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {(s.missingCost.length > 0 || s.units.surplus > 0 || s.units.waste > 0) && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-800 space-y-1">
          <h3 className="font-bold">Avisos</h3>
          {s.missingCost.length > 0 && (
            <p>Sin costo (el margen no es real): {s.missingCost.map(productName).join(", ")}.</p>
          )}
          {s.units.surplus > 0 && <p>Sobraron {s.units.surplus} unidades respecto a lo esperado.</p>}
          {s.units.waste > 0 && <p>Merma total: {s.units.waste} unidades ({formatCLP(s.cost.wasteCost)}).</p>}
        </div>
      )}
    </div>
  );
};
