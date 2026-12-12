const BILLS = [1000, 2000, 5000, 10000, 20000, 50000];

// Montos rápidos para el modal de efectivo: "Exacto" + los billetes que cubren el total.
export const quickCashAmounts = (total) => {
  const t = Math.max(0, Math.floor(Number(total) || 0));
  const bills = BILLS.filter((b) => b >= t && b !== t);
  return [{ label: "Exacto", amount: t, exact: true }, ...bills.map((b) => ({ label: null, amount: b, exact: false }))];
};

// Productos ordenados: primero los más vendidos (según las órdenes dadas), luego alfabético.
export const rankProducts = (products, orders) => {
  const counts = new Map();
  (orders || []).forEach((o) =>
    (o.items || []).forEach((it) => {
      const key = it.productId || it.name;
      counts.set(key, (counts.get(key) || 0) + (Number(it.quantity) || 0));
    })
  );
  const score = (p) => counts.get(p.productId || p.id) || counts.get(p.name) || 0;
  return [...products].sort(
    (a, b) => score(b) - score(a) || String(a.name).localeCompare(String(b.name), "es")
  );
};
