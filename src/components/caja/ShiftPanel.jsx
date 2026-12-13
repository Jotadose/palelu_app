import React, { useMemo } from "react";
import { Modal } from "../UI";
import { useDeviceSettings } from "../../hooks/useDeviceSettings";
import { printTicket } from "../../lib/printTicket";
import { formatMoney } from "../../lib/finance";
import { PrinterIcon } from "../Icons";

const PAY_LABELS = { efectivo: "💵 Efectivo", transferencia: "📱 Transferencia", tarjeta: "💳 Tarjeta" };
const MOVEMENT_LABELS = { expense: "Gasto", retiro: "Retiro", ingreso: "Ingreso" };

const timeOf = (ts) => ts?.toDate?.().toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" }) || "";

const Row = ({ label, value, tone = "text-gray-800", strong = false }) => (
  <div className={`flex justify-between gap-2 ${strong ? "font-bold" : ""}`}>
    <span className="text-gray-600">{label}</span>
    <span className={tone}>{value}</span>
  </div>
);

const Section = ({ title, children }) => (
  <section className="space-y-2">
    <h4 className="font-bold text-gray-800">{title}</h4>
    {children}
  </section>
);

// Hoja "Turno": ventas del turno (con reimpresión), movimientos, totales y top de productos.
export const ShiftPanel = ({ isOpen, onClose, session, orders, movements, totals, expectedCash, eventName }) => {
  const { settings } = useDeviceSettings();

  const topProducts = useMemo(() => {
    const counts = new Map();
    orders
      .filter((o) => o.status !== "voided")
      .forEach((o) =>
        (o.items || []).forEach((it) => counts.set(it.name, (counts.get(it.name) || 0) + (Number(it.quantity) || 0)))
      );
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [orders]);

  if (!isOpen || !session) return null;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Turno · Caja ${session.cajaLetter || ""}`.trim()} size="lg" fullScreenMobile>
      <div className="space-y-5">
        <Section title="Totales">
          <div className="bg-gray-50 rounded-xl p-3 space-y-1.5 text-sm">
            <Row label="💵 Efectivo" value={formatMoney(totals.efectivo)} />
            <Row label="💳 Tarjeta" value={formatMoney(totals.tarjeta)} />
            <Row label="📱 Transferencia" value={formatMoney(totals.transferencia)} />
            <div className="border-t pt-1.5">
              <Row label="Ventas del turno" value={formatMoney(totals.ventas)} tone="text-green-600" strong />
            </div>
          </div>
          <div className="bg-blue-50 rounded-xl p-3 space-y-1.5 text-sm">
            <Row label="Fondo inicial" value={formatMoney(session.initialCash)} />
            <Row label="+ Ventas en efectivo" value={formatMoney(totals.efectivo)} />
            {totals.ingresos > 0 && <Row label="+ Ingresos" value={formatMoney(totals.ingresos)} />}
            {totals.gastos > 0 && <Row label="− Gastos" value={formatMoney(totals.gastos)} tone="text-red-600" />}
            {totals.retiros > 0 && <Row label="− Retiros" value={formatMoney(totals.retiros)} tone="text-red-600" />}
            <div className="border-t border-blue-200 pt-1.5">
              <Row label="Efectivo en caja" value={formatMoney(expectedCash)} tone="text-blue-800" strong />
            </div>
          </div>
        </Section>

        <Section title={`Movimientos (${movements.length})`}>
          {movements.length === 0 ? (
            <p className="text-sm text-gray-500">Sin movimientos de efectivo.</p>
          ) : (
            <ul className="divide-y border rounded-xl">
              {movements.map((m) => (
                <li key={m.id} className="flex justify-between items-center gap-2 px-3 py-2 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-gray-800 truncate">{m.description || MOVEMENT_LABELS[m.type] || "Gasto"}</p>
                    <p className="text-xs text-gray-500">
                      {MOVEMENT_LABELS[m.type] || "Gasto"} · {timeOf(m.createdAt)}
                    </p>
                  </div>
                  <span className={`font-bold whitespace-nowrap ${m.type === "ingreso" ? "text-green-600" : "text-red-600"}`}>
                    {m.type === "ingreso" ? "+" : "−"}
                    {formatMoney(m.amount)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Más vendidos">
          {topProducts.length === 0 ? (
            <p className="text-sm text-gray-500">Aún no hay ventas.</p>
          ) : (
            <ol className="text-sm space-y-1">
              {topProducts.map(([name, qty], i) => (
                <li key={name} className="flex justify-between gap-2">
                  <span className="truncate">
                    {i + 1}. {name}
                  </span>
                  <span className="font-bold">{qty}</span>
                </li>
              ))}
            </ol>
          )}
        </Section>

        <Section title={`Ventas del turno (${orders.length})`}>
          {orders.length === 0 ? (
            <p className="text-sm text-gray-500">Aún no hay ventas.</p>
          ) : (
            <ul className="divide-y border rounded-xl">
              {orders.map((order) => (
                <li key={order.id} className="px-3 py-2 text-sm">
                  <div className="flex justify-between items-start gap-2">
                    <div className="min-w-0">
                      <p className="font-mono font-bold text-primary">
                        {order.ticket || `#${order.orderNumber || order.id?.slice(-6).toUpperCase()}`}{" "}
                        <span className="font-sans font-normal text-xs text-gray-500">{timeOf(order.createdAt)}</span>
                      </p>
                      <p className="text-gray-600">
                        {(order.items || []).map((i) => `${i.quantity}x ${i.name}`).join(", ")}
                      </p>
                      {order.notes && <p className="text-xs text-orange-600">📝 {order.notes}</p>}
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-bold text-green-600">{formatMoney(order.total)}</p>
                      <p className="text-xs text-gray-500">{PAY_LABELS[order.paymentMethod] || order.paymentMethod}</p>
                    </div>
                  </div>
                  {settings.printEnabled && (
                    <button
                      type="button"
                      onClick={() => printTicket(order, settings, { eventName })}
                      className="mt-1 flex items-center gap-1 px-3 py-2 text-xs font-medium text-pink-700 bg-pink-50 rounded-lg active:bg-pink-100 touch-target"
                    >
                      <PrinterIcon className="w-4 h-4" /> Reimprimir
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </Modal>
  );
};
