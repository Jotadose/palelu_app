import React, { useEffect, useMemo, useState } from "react";
import {
  getFirestore,
  collection,
  query,
  where,
  onSnapshot,
  doc,
  updateDoc,
  Timestamp,
} from "firebase/firestore";
import { useToast } from "../contexts/ToastContext";
import { useEvent } from "../contexts/EventContext";
import { ordersPath } from "../lib/stockOps";
import { SearchIcon, CheckCircleIcon } from "../components/Icons";

const toMillis = (ts) => ts?.toDate?.().getTime() || 0;

// Cola de entregas: pedidos pendientes, más antiguos primero.
export const DeliveryPage = ({ app, appId }) => {
  const { showToast } = useToast();
  const { currentEvent } = useEvent();
  const db = useMemo(() => getFirestore(app), [app]);
  const [orders, setOrders] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [term, setTerm] = useState("");
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const q = query(collection(db, ordersPath(appId)), where("deliveryStatus", "==", "pendiente"));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        setOrders(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
        setIsLoading(false);
      },
      (error) => {
        console.error("Error escuchando entregas:", error);
        setIsLoading(false);
      }
    );
    return () => unsubscribe();
  }, [db, appId]);

  // Refresca "hace X min" cada 30 s
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  const currentEventId = currentEvent?.id || null;
  const visible = useMemo(() => {
    const t = term.trim().toLowerCase();
    return orders
      .filter((o) => (o.eventId || null) === currentEventId)
      .filter((o) => !t || String(o.ticket || o.orderNumber || "").toLowerCase().includes(t))
      .sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt));
  }, [orders, currentEventId, term]);

  // Un solo updateDoc: funciona sin conexión (se encola).
  const markDelivered = (order) => {
    updateDoc(doc(db, ordersPath(appId), order.id), {
      deliveryStatus: "entregado",
      deliveredAt: Timestamp.now(),
    }).catch((error) => {
      console.error("Error marcando entrega:", error);
      showToast("No se pudo marcar como entregado", "error");
    });
  };

  const minutesAgo = (order) => Math.max(0, Math.floor((now - toMillis(order.createdAt)) / 60000));

  return (
    <div className="space-y-4 pb-safe">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-800">📦 Entregas</h1>
        <p className="text-gray-500 text-sm">
          {currentEvent ? currentEvent.name : "Sin evento"} · {orders.filter((o) => (o.eventId || null) === currentEventId).length} pendientes
        </p>
      </div>

      <div className="relative">
        <input
          type="text"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder="Buscar por número (ej. A-017)"
          autoComplete="off"
          className="w-full pl-12 pr-4 py-3 text-base border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-pink-400 touch-target"
        />
        <SearchIcon className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
      </div>

      {isLoading ? (
        <p className="text-center text-gray-500 py-10">Cargando entregas...</p>
      ) : visible.length === 0 ? (
        <div className="text-center py-16 px-4 bg-white rounded-xl shadow-md">
          <CheckCircleIcon className="w-12 h-12 mx-auto text-green-400 mb-3" />
          <h3 className="text-xl font-medium text-gray-700">
            {term ? "No hay pedidos con ese número" : "No hay pedidos pendientes"}
          </h3>
          <p className="mt-1 text-sm text-gray-500">
            Los pedidos aparecen aquí cuando la caja tiene activada la cola de entregas.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {visible.map((order) => (
            <div key={order.id} className="bg-white rounded-2xl shadow-md p-4 flex flex-col gap-3 border-2 border-pink-100">
              <div className="flex justify-between items-start">
                <span className="text-4xl font-black text-pink-600 leading-none">
                  {order.ticket || order.orderNumber}
                </span>
                <span className="text-xs text-gray-500">hace {minutesAgo(order)} min</span>
              </div>
              <ul className="space-y-1 flex-1">
                {order.items?.map((item, idx) => (
                  <li key={idx} className="text-lg text-gray-800">
                    <span className="font-bold">{item.quantity}x</span> {item.name}
                  </li>
                ))}
              </ul>
              {order.notes && <p className="text-sm text-orange-600">📝 {order.notes}</p>}
              <button
                type="button"
                onClick={() => markDelivered(order)}
                className="w-full min-h-[56px] rounded-xl bg-green-600 text-white text-lg font-bold active:bg-green-700 active:scale-[0.98] transition-all touch-manipulation"
              >
                Entregado
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
