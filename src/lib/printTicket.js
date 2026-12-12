// Impresión de la comanda con window.print().
// printTicket() deja la orden en un pequeño store que <TicketPrint /> dibuja fuera de
// pantalla; mientras se imprime, body.printing-ticket oculta el resto de la app.

let state = { order: null, settings: null };
const listeners = new Set();

const emit = () => listeners.forEach((fn) => fn());

export const subscribeTicket = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const getTicketState = () => state;

const setState = (next) => {
  state = next;
  emit();
};

const BODY_CLASS = "printing-ticket";
let cleanupTimer = null;

const finish = () => {
  clearTimeout(cleanupTimer);
  window.removeEventListener("afterprint", finish);
  document.body.classList.remove(BODY_CLASS);
  setState({ order: null, settings: null });
};

// order: orden guardada (o de prueba). settings: { copies, paperWidth }. extra: { eventName }.
export const printTicket = (order, settings, extra = {}) => {
  if (typeof window === "undefined" || !order) return;
  clearTimeout(cleanupTimer);
  setState({
    order: { ...order, eventName: order.eventName ?? extra.eventName ?? null },
    settings: { copies: settings?.copies === 2 ? 2 : 1, paperWidth: settings?.paperWidth === "58" ? "58" : "80" },
  });
  // Dos cuadros para que React pinte el ticket (y su @page) antes de abrir la impresión.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      document.body.classList.add(BODY_CLASS);
      window.addEventListener("afterprint", finish);
      // Respaldo por si el navegador no dispara afterprint.
      cleanupTimer = setTimeout(finish, 60000);
      try {
        window.print();
      } catch (error) {
        console.error("No se pudo imprimir:", error);
        finish();
      }
    })
  );
};

export const sampleOrder = () => ({
  ticket: "A-000",
  orderNumber: "PRUEBA",
  eventName: "Prueba de impresión",
  items: [
    { name: "Bebida 350cc", quantity: 2, price: 1500, subtotal: 3000 },
    { name: "Completo italiano", quantity: 1, price: 4500, subtotal: 4500 },
  ],
  total: 7500,
  paymentMethod: "efectivo",
  cashReceived: 10000,
  changeGiven: 2500,
  createdAt: new Date(),
});
