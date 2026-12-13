import React, { createContext, useContext, useState, useEffect, useMemo } from "react";
import {
  getFirestore,
  collection,
  query,
  where,
  limit,
  onSnapshot,
  doc,
  getDocs,
  increment,
  updateDoc,
  Timestamp,
} from "firebase/firestore";
import {
  addMovement,
  clean,
  dataPath,
  commitOps,
  eventInventoryPath,
  eventsPath as eventsPathOf,
  ordersPath as ordersPathOf,
  productsPath as productsPathOf,
} from "../lib/stockOps";
import {
  buildEventSummary,
  closingLine,
  expectedRemaining,
  normalizeInventoryItem,
} from "../lib/inventoryMath";
import { financeReport, fromSalesOf } from "../lib/finance";

const EventContext = createContext();

export const useEvent = () => {
  const context = useContext(EventContext);
  if (!context) {
    throw new Error("useEvent debe usarse dentro de EventProvider");
  }
  return context;
};

const toMillis = (ts) => ts?.toDate?.().getTime() || 0;

export const EventProvider = ({ children, app, appId, userId }) => {
  const [currentEvent, setCurrentEvent] = useState(null);
  const [events, setEvents] = useState([]);
  const [eventInventory, setEventInventory] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  const db = useMemo(() => getFirestore(app), [app]);
  const eventsPath = eventsPathOf(appId);
  const productsPath = productsPathOf(appId);
  const currentEventId = currentEvent?.id || null;

  // 1) Evento abierto (status = "open")
  useEffect(() => {
    if (!userId) return;
    const q = query(collection(db, eventsPath), where("status", "==", "open"), limit(1));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        setCurrentEvent(snapshot.empty ? null : { id: snapshot.docs[0].id, ...snapshot.docs[0].data() });
        setIsLoading(false);
      },
      (error) => {
        console.error("Error escuchando evento activo:", error);
        setCurrentEvent(null);
        setIsLoading(false);
      }
    );
    return () => unsubscribe();
  }, [db, eventsPath, userId]);

  // 2) Inventario del evento abierto (se cierra al cambiar/cerrar el evento)
  useEffect(() => {
    if (!userId || !currentEventId) {
      setEventInventory([]);
      return;
    }
    const q = query(collection(db, eventInventoryPath(appId, currentEventId)));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        setEventInventory(snapshot.docs.map((d) => normalizeInventoryItem({ id: d.id, ...d.data() })));
      },
      (error) => console.error("Error escuchando inventario del evento:", error)
    );
    return () => unsubscribe();
  }, [db, appId, userId, currentEventId]);

  // 3) Todos los eventos (lista)
  useEffect(() => {
    if (!userId) return;
    const unsubscribe = onSnapshot(
      query(collection(db, eventsPath)),
      (snapshot) => {
        setEvents(
          snapshot.docs
            .map((d) => ({ id: d.id, ...d.data() }))
            .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt))
        );
      },
      (error) => console.error("Error escuchando eventos:", error)
    );
    return () => unsubscribe();
  }, [db, eventsPath, userId]);

  // --- Lecturas puntuales ---
  const getMasterProducts = async () => {
    const snapshot = await getDocs(query(collection(db, productsPath)));
    return snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
  };

  const fetchEventInventory = async (eventId) => {
    const snapshot = await getDocs(query(collection(db, eventInventoryPath(appId, eventId))));
    return snapshot.docs.map((d) => normalizeInventoryItem({ id: d.id, ...d.data() }));
  };

  const fetchEventOrders = async (eventId) => {
    const q = query(collection(db, ordersPathOf(appId)), where("eventId", "==", eventId));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
  };

  // Gastos de caja del evento: movimientos "expense" con su eventId (retiros e ingresos
  // no son gastos). Los movimientos viejos no guardan eventId ni cajaLetter: solo esos se
  // enlazan por fecha (creados desde que se abrió el evento).
  const fetchEventExpenses = async (event) => {
    const movements = collection(db, `${dataPath(appId)}/cash_movements`);
    const [byEvent, legacy] = await Promise.all([
      getDocs(query(movements, where("eventId", "==", event.id))),
      getDocs(query(movements, where("type", "==", "expense"))),
    ]);
    const start = toMillis(event?.createdAt);
    const own = byEvent.docs.map((d) => ({ id: d.id, ...d.data() })).filter((m) => m.type === "expense");
    const old = legacy.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((m) => !m.eventId && !m.cajaLetter && toMillis(m.createdAt) >= start);
    return [...own, ...old].sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt));
  };

  // Sesiones de caja (abiertas y cerradas) del evento, para el arqueo del informe.
  const fetchEventSessions = async (eventId) => {
    const snapshot = await getDocs(
      query(collection(db, `${dataPath(appId)}/cash_sessions`), where("eventId", "==", eventId))
    );
    return snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
  };

  // --- Operaciones de stock (todas con increment() y en batch) ---

  // lines: [{ productId, name, price, cost, category, imageUrl, quantity }]
  // Descuenta de bodega y suma al inventario del evento.
  const buildLoadOps = (eventId, lines, existingItems) => {
    const ops = [];
    lines
      .filter((l) => l.quantity > 0)
      .forEach((line) => {
        const q = Math.floor(line.quantity);
        const existing = existingItems.find((i) => i.productId === line.productId);
        const invRef = doc(db, eventInventoryPath(appId, eventId), existing ? existing.id : line.productId);
        const cost = Number(line.cost) || 0;

        if (existing?.legacy) {
          // Doc viejo (sin `taken`): se migra a la forma nueva al tocarlo.
          ops.push((b) =>
            b.update(invRef, {
              taken: existing.taken + q,
              sold: existing.sold,
              waste: existing.waste,
              stock: increment(q),
            })
          );
        } else {
          ops.push((b) =>
            b.set(
              invRef,
              clean({
                productId: line.productId,
                name: line.name,
                price: Number(line.price) || 0,
                cost,
                category: line.category || "Otros",
                imageUrl: line.imageUrl || "",
                barcode: line.barcode || undefined,
                taken: increment(q),
                sold: increment(0),
                waste: increment(0),
                stock: increment(q),
              }),
              { merge: true }
            )
          );
        }
        ops.push((b) => b.update(doc(db, productsPath, line.productId), { stock: increment(-q) }));
        ops.push((b) =>
          addMovement(b, db, appId, userId, {
            productId: line.productId,
            productName: line.name,
            type: "salida_evento",
            quantity: -q,
            location: "bodega",
            eventId,
            unitCost: cost,
          })
        );
      });
    return ops;
  };

  const createEvent = async (name, date, lines = [], { copiedFromEventId } = {}) => {
    if (currentEvent) throw new Error("Ya hay un evento abierto");
    const eventRef = doc(collection(db, eventsPath));
    const eventData = clean({
      name,
      date,
      status: "open",
      createdAt: Timestamp.now(),
      createdBy: userId,
      copiedFromEventId,
    });
    const ops = [(b) => b.set(eventRef, eventData), ...buildLoadOps(eventRef.id, lines, [])];
    await commitOps(db, ops);
    return { id: eventRef.id, ...eventData };
  };

  const addToEvent = async (lines) => {
    if (!currentEvent) throw new Error("No hay evento abierto");
    await commitOps(db, buildLoadOps(currentEvent.id, lines, eventInventory));
  };

  // Devuelve a bodega unidades que aún están en el evento.
  const returnToWarehouse = async (productId, quantity) => {
    if (!currentEvent) throw new Error("No hay evento abierto");
    const item = eventInventory.find((i) => i.productId === productId);
    const q = Math.floor(quantity);
    if (!item || q < 1 || q > item.stock) throw new Error("Cantidad inválida");
    const invRef = doc(db, eventInventoryPath(appId, currentEvent.id), item.id);
    const ops = [
      (b) =>
        b.update(
          invRef,
          item.legacy
            ? { taken: item.taken - q, sold: item.sold, waste: item.waste, stock: increment(-q) }
            : { taken: increment(-q), stock: increment(-q) }
        ),
      (b) => b.update(doc(db, productsPath, productId), { stock: increment(q) }),
      (b) =>
        addMovement(b, db, appId, userId, {
          productId,
          productName: item.name,
          type: "retorno_evento",
          quantity: q,
          location: "bodega",
          eventId: currentEvent.id,
          unitCost: item.cost || 0,
        }),
    ];
    await commitOps(db, ops);
  };

  // Crea un producto nuevo en bodega y lo carga de inmediato al evento abierto.
  // Bodega queda en 0 (alta + salida se anulan) y el evento recibe `quantity`.
  const createProductForEvent = async ({ name, price, cost = 0, category, imageUrl = "", barcode, quantity }) => {
    if (!currentEvent) throw new Error("No hay evento abierto");
    const q = Math.floor(quantity);
    const productRef = doc(collection(db, productsPath));
    const invRef = doc(db, eventInventoryPath(appId, currentEvent.id), productRef.id);
    const base = { productId: productRef.id, productName: name, unitCost: cost, eventId: currentEvent.id };
    const ops = [
      (b) =>
        b.set(
          productRef,
          clean({ name, price, cost, category, imageUrl, barcode, active: true, stock: 0, createdAt: Timestamp.now() })
        ),
      (b) =>
        b.set(
          invRef,
          clean({
            productId: productRef.id,
            name,
            price,
            cost,
            category,
            imageUrl,
            barcode,
            taken: q,
            sold: 0,
            waste: 0,
            stock: q,
          })
        ),
      (b) =>
        addMovement(b, db, appId, userId, {
          ...base,
          type: "ajuste",
          quantity: q,
          location: "bodega",
          reason: "alta de producto durante el evento",
        }),
      (b) => addMovement(b, db, appId, userId, { ...base, type: "salida_evento", quantity: -q, location: "bodega" }),
    ];
    await commitOps(db, ops);
    return productRef.id;
  };

  // Cierra el evento: devuelve lo contado a bodega, registra merma/sobrante y guarda el summary.
  // countedByProductId: { [productId]: unidades contadas } (por defecto, lo esperado).
  // finance (opcional): { input, pending } -> se guarda en event.finance dentro del mismo batch.
  const closeEvent = async (eventId, countedByProductId = {}, orders, finance) => {
    const items = await fetchEventInventory(eventId);
    const ordersList = orders ?? (await fetchEventOrders(eventId));
    const closingLines = {};
    const ops = [];

    items.forEach((item) => {
      const counted = countedByProductId[item.productId];
      const line = closingLine(item, counted ?? expectedRemaining(item));
      closingLines[item.productId] = line;
      const base = { productId: item.productId, productName: item.name, eventId, unitCost: item.cost || 0 };
      const toWarehouse = line.returned - line.surplus; // lo que volvió "según lo esperado"

      if (line.returned > 0) {
        if (item.hasProduct) {
          ops.push((b) => b.update(doc(db, productsPath, item.productId), { stock: increment(line.returned) }));
        } else if (item.isEventExclusive) {
          // Evento viejo con producto exclusivo: se crea en bodega con lo que volvió.
          ops.push((b) =>
            b.set(
              doc(collection(db, productsPath)),
              clean({
                name: item.name,
                price: item.price,
                cost: item.cost || 0,
                category: item.category || "Otros",
                imageUrl: item.imageUrl || "",
                stock: line.returned,
                active: true,
                createdAt: Timestamp.now(),
                createdFromEvent: eventId,
              })
            )
          );
        }
      }
      if (toWarehouse > 0) {
        ops.push((b) =>
          addMovement(b, db, appId, userId, { ...base, type: "retorno_evento", quantity: toWarehouse, location: "bodega" })
        );
      }
      if (line.surplus > 0) {
        ops.push((b) =>
          addMovement(b, db, appId, userId, {
            ...base,
            type: "ajuste",
            quantity: line.surplus,
            location: "bodega",
            reason: "sobrante al cierre del evento",
          })
        );
      }
      if (line.missing > 0) {
        ops.push((b) =>
          addMovement(b, db, appId, userId, {
            ...base,
            type: "merma_evento",
            quantity: -line.missing,
            location: "evento",
            reason: "faltante al cierre del evento",
          })
        );
      }
      ops.push((b) =>
        b.update(doc(db, eventInventoryPath(appId, eventId), item.id), {
          taken: line.taken,
          sold: line.sold,
          returned: line.returned,
          waste: line.waste,
          surplus: line.surplus,
        })
      );
    });

    const summary = buildEventSummary({ inventory: items, orders: ordersList, closingLines });
    let financeDoc = null;
    if (finance?.input) {
      financeDoc = {
        input: finance.input,
        fromSales: fromSalesOf(summary.sales.byPayment),
        ...(finance.fromCaja ? { fromCaja: finance.fromCaja } : {}),
        calc: financeReport(finance.input),
        pending: !!finance.pending,
        updatedAt: Timestamp.now(),
        updatedBy: userId || null,
      };
    }
    // El evento se actualiza al final: si algo falla antes, sigue abierto.
    ops.push((b) =>
      b.update(doc(db, eventsPath, eventId), {
        status: "closed",
        closedAt: Timestamp.now(),
        closedBy: userId,
        summary,
        ...(financeDoc ? { finance: financeDoc } : {}),
      })
    );
    await commitOps(db, ops);
    return summary;
  };

  // Guarda/actualiza event.finance (informe financiero editado o armado al vuelo).
  const saveEventFinance = async (eventId, input, fromSales, fromCaja) => {
    await updateDoc(doc(db, eventsPath, eventId), {
      finance: {
        input,
        fromSales,
        ...(fromCaja ? { fromCaja } : {}),
        calc: financeReport(input),
        pending: false,
        updatedAt: Timestamp.now(),
        updatedBy: userId || null,
      },
    });
  };

  const value = {
    currentEvent,
    events,
    eventInventory,
    isLoading,
    isEventActive: !!currentEvent,
    getMasterProducts,
    fetchEventInventory,
    fetchEventOrders,
    fetchEventExpenses,
    fetchEventSessions,
    createEvent,
    addToEvent,
    returnToWarehouse,
    createProductForEvent,
    closeEvent,
    saveEventFinance,
  };

  return <EventContext.Provider value={value}>{children}</EventContext.Provider>;
};
