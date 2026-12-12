// Cálculos puros de bodega, eventos y compras (sin Firebase).

export const IVA_RATE = 0.19;

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export const formatCLP = (n) => `$${Math.round(num(n)).toLocaleString("es-CL")}`;

// Costo promedio ponderado (entero CLP). Sin stock previo, manda el costo nuevo.
export const weightedAverageCost = (currentStock, currentCost, qtyIn, unitCostIn) => {
  const stock = num(currentStock);
  const qty = num(qtyIn);
  if (qty <= 0) return Math.round(num(currentCost));
  if (stock <= 0) return Math.round(num(unitCostIn));
  return Math.round((stock * num(currentCost) + qty * num(unitCostIn)) / (stock + qty));
};

// Normaliza un doc de eventInventories (nuevo o viejo con initialStock / id aleatorio).
export const normalizeInventoryItem = (raw) => {
  const legacy = raw.taken === undefined || raw.taken === null;
  const taken = legacy ? num(raw.initialStock ?? raw.stock) : num(raw.taken);
  const waste = num(raw.waste);
  const stock = num(raw.stock ?? raw.currentStock);
  // En docs viejos `sold` no se actualizaba bien: se deduce de lo que falta.
  const sold = legacy ? Math.max(num(raw.sold), taken - stock - waste) : num(raw.sold);
  return {
    ...raw,
    inventoryDocId: raw.id,
    productId: raw.productId || raw.id,
    hasProduct: Boolean(raw.productId),
    cost: num(raw.cost),
    taken,
    sold,
    waste,
    stock,
    legacy,
  };
};

// Lo que debería quedar físicamente: taken - sold - waste (mín 0).
export const expectedRemaining = (item) => {
  const taken = num(item.taken ?? item.initialStock);
  return Math.max(0, taken - num(item.sold) - num(item.waste));
};

// Línea de cierre dado lo contado. `waste` es el total del evento (previa + faltante).
export const closingLine = (item, countedReturned) => {
  const expected = expectedRemaining(item);
  const returned = Math.max(0, Math.floor(num(countedReturned)));
  const missing = Math.max(0, expected - returned);
  return {
    taken: num(item.taken ?? item.initialStock),
    sold: num(item.sold),
    returned,
    waste: missing + num(item.waste),
    missing,
    surplus: Math.max(0, returned - expected),
  };
};

export const netFromGross = (gross, rate = IVA_RATE) => {
  const g = num(gross);
  const net = Math.round(g / (1 + rate));
  return { net, iva: g - net };
};

export const purchaseCheck = (items, declaredTotal) => {
  const itemsTotal = (items || []).reduce(
    (sum, it) => sum + (it.subtotal ?? num(it.quantity) * num(it.unitCost)),
    0
  );
  const diff = num(declaredTotal) - itemsTotal;
  return { itemsTotal, diff, ok: Math.abs(diff) <= 1 };
};

// Resumen del evento (se guarda en events/{id}.summary al cerrar).
// - Dinero y costo vendido: desde las órdenes (fuente de verdad).
// - Unidades: desde el inventario del evento (o closingLines si se pasan).
export const buildEventSummary = ({
  inventory = [],
  orders = [],
  closingLines = {},
  now = new Date(),
}) => {
  const validOrders = orders.filter((o) => o.status !== "cancelled" && o.status !== "voided");
  const invByProduct = {};
  inventory.forEach((it) => {
    invByProduct[it.productId || it.id] = it;
  });

  const byPayment = { efectivo: 0, transferencia: 0, tarjeta: 0 };
  const sales = {};
  let gross = 0;
  validOrders.forEach((o) => {
    const total = num(o.total);
    gross += total;
    const m = o.paymentMethod || "efectivo";
    byPayment[m] = (byPayment[m] || 0) + total;
    (o.items || []).forEach((it) => {
      const pid = it.productId;
      const qty = num(it.quantity);
      const revenue = num(it.subtotal ?? num(it.price) * qty);
      const unitCost = it.unitCost ?? invByProduct[pid]?.cost ?? 0;
      const row = sales[pid] || (sales[pid] = { name: it.name, qty: 0, revenue: 0, soldCost: 0, noCost: false });
      row.qty += qty;
      row.revenue += revenue;
      row.soldCost += qty * num(unitCost);
      if (!num(unitCost)) row.noCost = true;
    });
  });

  const productIds = new Set([...Object.keys(invByProduct), ...Object.keys(sales)]);
  const items = [];
  const missingCost = [];
  let soldCost = 0;
  let wasteCost = 0;
  const units = { taken: 0, sold: 0, returned: 0, waste: 0, surplus: 0 };

  productIds.forEach((pid) => {
    const inv = invByProduct[pid];
    const s = sales[pid];
    const line = closingLines[pid] || (inv ? closingLine(inv, expectedRemaining(inv)) : null);
    const cost = num(inv?.cost ?? (s && s.qty ? s.soldCost / s.qty : 0));
    const soldUnits = line ? line.sold : s?.qty || 0;
    const waste = line ? line.waste : 0;
    const returned = line ? line.returned : 0;
    const surplus = line ? line.surplus : 0;
    const taken = line ? line.taken : 0;
    const revenue = s?.revenue || 0;
    const itemSoldCost = s?.soldCost || 0;
    soldCost += itemSoldCost;
    wasteCost += waste * cost;
    units.taken += taken;
    units.sold += soldUnits;
    units.returned += returned;
    units.waste += waste;
    units.surplus += surplus;
    if (!cost || s?.noCost) missingCost.push(pid);
    items.push({
      productId: pid,
      name: inv?.name || s?.name || pid,
      price: num(inv?.price),
      cost,
      taken,
      sold: soldUnits,
      returned,
      waste,
      revenue,
      soldCost: itemSoldCost,
      margin: revenue - itemSoldCost,
      share: gross > 0 ? Math.round((revenue / gross) * 1000) / 10 : 0,
    });
  });
  items.sort((a, b) => b.revenue - a.revenue);

  const { net, iva } = netFromGross(gross);
  const marginGross = net - soldCost;
  return {
    generatedAt: now.toISOString(),
    sales: {
      gross,
      net,
      iva,
      orders: validOrders.length,
      avgTicket: validOrders.length ? Math.round(gross / validOrders.length) : 0,
      byPayment,
    },
    cost: { soldCost, wasteCost },
    margin: { gross: marginGross, pct: net > 0 ? Math.round((marginGross / net) * 1000) / 10 : 0 },
    profit: gross - soldCost - wasteCost,
    units,
    items,
    missingCost,
  };
};

// Texto plano para compartir por WhatsApp.
export const summaryToText = (event, summary) => {
  const s = summary;
  const lines = [
    `*${event?.name || "Evento"}* (${event?.date || ""})`,
    `Ventas: ${formatCLP(s.sales.gross)} (${s.sales.orders} ventas, ticket ${formatCLP(s.sales.avgTicket)})`,
    `Neto: ${formatCLP(s.sales.net)} · IVA: ${formatCLP(s.sales.iva)}`,
    `Costo vendido: ${formatCLP(s.cost.soldCost)}`,
    `Margen: ${formatCLP(s.margin.gross)} (${s.margin.pct}%)`,
    `Merma: ${formatCLP(s.cost.wasteCost)} (${s.units.waste} un.)`,
    `Ganancia: ${formatCLP(s.profit)}`,
    "",
    `Efectivo ${formatCLP(s.sales.byPayment.efectivo)} · Transf. ${formatCLP(s.sales.byPayment.transferencia)} · Tarjeta ${formatCLP(s.sales.byPayment.tarjeta)}`,
    "",
    ...s.items
      .filter((i) => i.sold > 0 || i.taken > 0)
      .map((i) => `- ${i.name}: llevé ${i.taken}, vendí ${i.sold}, volvió ${i.returned}${i.waste ? `, merma ${i.waste}` : ""} → ${formatCLP(i.revenue)}`),
  ];
  return lines.join("\n");
};
