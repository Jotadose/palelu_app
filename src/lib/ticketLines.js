// Formato de líneas de la comanda (puro, para tests y para impresión monoespaciada).
// Columnas: 58 mm = 32, 80 mm = 48.

export const COLS = { 58: 32, 80: 48 };
export const colsFor = (paperWidth) => (String(paperWidth) === "58" ? COLS[58] : COLS[80]);

export const money = (n) => `$${Math.round(Number(n) || 0).toLocaleString("es-CL")}`;

const PAYMENT_LABELS = { efectivo: "Efectivo", tarjeta: "Tarjeta", transferencia: "Transferencia" };
export const paymentLabel = (method) => PAYMENT_LABELS[method] || method || "";

// "texto ..... $3.000": izquierda recortada con "…" si no cabe, monto pegado a la derecha.
export const padBetween = (left, right, width, filler = false) => {
  const maxLeft = Math.max(1, width - right.length - 1);
  const l = left.length > maxLeft ? `${left.slice(0, Math.max(0, maxLeft - 1))}…` : left;
  const gap = Math.max(1, width - l.length - right.length);
  const fill = filler && gap >= 3 ? ` ${".".repeat(gap - 2)} ` : " ".repeat(gap);
  return `${l}${fill}${right}`;
};

export const itemLine = (item, width) => {
  const qty = Number(item.quantity) || 0;
  const amount = item.subtotal ?? (Number(item.price) || 0) * qty;
  return padBetween(`${qty} x ${item.name}`, money(amount), width, true);
};

// Copia CLIENTE: { items, total, payment } (arreglos de líneas de texto).
export const ticketLines = (order, width) => {
  const items = (order.items || []).map((it) => itemLine(it, width));
  const total = padBetween("TOTAL", money(order.total), width);
  const payment = [padBetween("Pago", paymentLabel(order.paymentMethod), width)];
  if (order.paymentMethod === "efectivo" && order.cashReceived) {
    payment.push(padBetween("Recibido", money(order.cashReceived), width));
    payment.push(padBetween("Vuelto", money(order.changeGiven || 0), width));
  }
  return { items, total, payment };
};

// Copia ENTREGA: cantidad y nombre, sin precios. `width` = columnas con letra grande.
export const deliveryLines = (order, width) =>
  (order.items || []).map((it) => {
    const line = `${Number(it.quantity) || 0} x ${it.name}`;
    return line.length > width ? `${line.slice(0, Math.max(0, width - 1))}…` : line;
  });
