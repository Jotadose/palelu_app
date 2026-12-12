import React, { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { getTicketState, subscribeTicket } from "../lib/printTicket";
import { colsFor, deliveryLines, ticketLines } from "../lib/ticketLines";

const toDate = (ts) => {
  if (!ts) return new Date();
  return ts.toDate ? ts.toDate() : new Date(ts);
};

const CustomerCopy = ({ order, cols, big }) => {
  const lines = ticketLines(order, cols);
  const date = toDate(order.createdAt);
  return (
    <div className="ticket-copy">
      <div className="ticket-title">PALELU</div>
      {order.eventName && <div className="ticket-center">{order.eventName}</div>}
      <div className="ticket-number" style={{ fontSize: `${big}mm` }}>
        {order.ticket || order.orderNumber}
      </div>
      <div className="ticket-center">{date.toLocaleString("es-CL", { dateStyle: "short", timeStyle: "short" })}</div>
      <pre className="ticket-pre">{"-".repeat(cols)}</pre>
      <pre className="ticket-pre">{lines.items.join("\n")}</pre>
      <pre className="ticket-pre">{"-".repeat(cols)}</pre>
      <pre className="ticket-pre ticket-bold">{lines.total}</pre>
      <pre className="ticket-pre">{lines.payment.join("\n")}</pre>
      {order.notes && <pre className="ticket-pre">{`Nota: ${order.notes}`}</pre>}
      <div className="ticket-center ticket-bold" style={{ marginTop: "3mm" }}>
        Retira tu pedido con esta comanda
      </div>
      <div className="ticket-center">¡Gracias!</div>
    </div>
  );
};

const DeliveryCopy = ({ order, cols, big }) => {
  const date = toDate(order.createdAt);
  // Letra doble en los ítems: la mitad de columnas
  const lines = deliveryLines(order, Math.floor(cols / 2));
  return (
    <div className="ticket-copy">
      <div className="ticket-title">ENTREGA</div>
      <div className="ticket-number" style={{ fontSize: `${big + 4}mm` }}>
        {order.ticket || order.orderNumber}
      </div>
      <div className="ticket-center">{date.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" })}</div>
      <pre className="ticket-pre">{"-".repeat(cols)}</pre>
      <pre className="ticket-pre ticket-bold" style={{ fontSize: "5mm", lineHeight: 1.3 }}>
        {lines.join("\n")}
      </pre>
      {order.notes && <pre className="ticket-pre ticket-bold">{`Nota: ${order.notes}`}</pre>}
    </div>
  );
};

// Área de impresión: invisible en pantalla; solo se ve al imprimir una comanda.
export const TicketPrint = () => {
  const { order, settings } = useSyncExternalStore(subscribeTicket, getTicketState, getTicketState);
  if (!order || !settings) return null;

  const paper = settings.paperWidth;
  const cols = colsFor(paper);
  const big = paper === "58" ? 14 : 20;

  return createPortal(
    <div className="ticket-print-root" style={{ width: `${paper}mm` }}>
      <style>{`@page { size: ${paper}mm auto; margin: 0; }`}</style>
      <CustomerCopy order={order} cols={cols} big={big} />
      {settings.copies === 2 && (
        <>
          <div className="ticket-break" />
          <DeliveryCopy order={order} cols={cols} big={big} />
        </>
      )}
    </div>,
    document.body
  );
};
