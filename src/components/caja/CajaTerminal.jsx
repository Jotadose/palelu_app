import React, { useState, useEffect, useMemo } from "react";
import { getFirestore, collection, query, where, onSnapshot } from "firebase/firestore";
import { useAuth } from "../../contexts/AuthContext";
import { useToast } from "../../contexts/ToastContext";
import { useCashSession } from "../../contexts/CashSessionContext";
import { useEvent } from "../../contexts/EventContext";
import { Modal } from "../UI";
import { SalesForm } from "./SalesForm";
import { SaleConfirmation } from "./SaleConfirmation";
import { MovementModal } from "./MovementModal";
import { ShiftPanel } from "./ShiftPanel";
import { formatMoney } from "../../lib/finance";
import { MinusCircleIcon, ReceiptIcon, LockIcon } from "../Icons";

const BarButton = ({ icon: Icon, children, onClick, tone = "bg-gray-100 text-gray-800 active:bg-gray-200" }) => (
  <button
    type="button"
    onClick={onClick}
    className={`flex items-center justify-center gap-1.5 px-3 min-h-[44px] rounded-xl text-sm font-bold touch-target ${tone}`}
  >
    <Icon className="w-5 h-5" />
    {children}
  </button>
);

// Terminal de venta + barra de caja. Se monta solo con la caja de este dispositivo abierta.
export const CajaTerminal = ({ app, appId, onRequestClose }) => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { currentSession, sessionOrders, sessionMovements, totals, expectedCash, addMovement } = useCashSession();
  const { currentEvent, eventInventory, isEventActive } = useEvent();
  const db = getFirestore(app);

  const [masterProducts, setMasterProducts] = useState([]);
  const [eventOrders, setEventOrders] = useState([]);
  const [completedOrder, setCompletedOrder] = useState(null);
  const [showMovement, setShowMovement] = useState(false);
  const [showShift, setShowShift] = useState(false);

  const eventId = currentEvent?.id || null;

  useEffect(() => {
    const unsubscribe = onSnapshot(query(collection(db, `artifacts/${appId}/public/data/products`)), (snapshot) => {
      setMasterProducts(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    return () => unsubscribe();
  }, [db, appId]);

  // Ventas del evento (solo para ordenar la grilla por más vendidos)
  useEffect(() => {
    if (!eventId) {
      setEventOrders([]);
      return;
    }
    const q = query(collection(db, `artifacts/${appId}/public/data/orders`), where("eventId", "==", eventId));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => setEventOrders(snapshot.docs.map((d) => ({ id: d.id, ...d.data() }))),
      (error) => console.error("Error escuchando ventas del evento:", error)
    );
    return () => unsubscribe();
  }, [db, appId, eventId]);

  // Productos disponibles: inventario del evento si hay evento con inventario; si no, bodega
  const availableProducts = useMemo(() => {
    if (isEventActive && eventInventory.length > 0) {
      return eventInventory
        .filter((p) => p.stock > 0)
        .map((p) => (p.barcode ? p : { ...p, barcode: masterProducts.find((m) => m.id === p.productId)?.barcode }));
    }
    return masterProducts.filter((p) => p.stock > 0).map((p) => ({ ...p, productId: p.id, inventoryDocId: null }));
  }, [isEventActive, eventInventory, masterProducts]);

  const rankOrders = eventId ? eventOrders : sessionOrders;
  const eventChanged = (currentSession.eventId || null) !== eventId;

  const handleMovement = (type, amount, description, category) => {
    addMovement(type, amount, description, category);
    showToast(type === "expense" ? "Gasto registrado" : type === "retiro" ? "Retiro registrado" : "Ingreso registrado");
  };

  return (
    <div className="space-y-2">
      <div className="bg-white rounded-xl shadow-sm p-2 sm:p-3 flex flex-wrap items-center gap-2">
        <div className="flex-1 min-w-[180px]">
          <p className="font-bold text-gray-800 truncate">
            Caja {currentSession.cajaLetter || ""} · {currentSession.eventName || "Sin evento"}
          </p>
          <p className="text-sm text-gray-500">
            Efectivo en caja <b className="text-green-600">{formatMoney(expectedCash)}</b>
          </p>
        </div>
        <div className="flex gap-2">
          <BarButton icon={MinusCircleIcon} onClick={() => setShowMovement(true)}>Gasto</BarButton>
          <BarButton icon={ReceiptIcon} onClick={() => setShowShift(true)}>Turno</BarButton>
          <BarButton
            icon={LockIcon}
            onClick={() => onRequestClose({ session: currentSession, orders: sessionOrders, movements: sessionMovements })}
            tone="bg-red-50 text-red-700 border border-red-200 active:bg-red-100"
          >
            Cerrar caja
          </BarButton>
        </div>
        {eventChanged && (
          <p className="w-full text-xs text-amber-700 bg-amber-50 rounded-lg px-2 py-1">
            El evento abierto cambió desde que abriste esta caja ({currentSession.eventName || "sin evento"}). Las ventas usan el evento abierto ahora.
          </p>
        )}
      </div>

      <div className="bg-white rounded-xl shadow-sm overflow-hidden">
        <SalesForm
          userId={user?.uid}
          products={availableProducts}
          masterProducts={masterProducts}
          rankOrders={rankOrders}
          onSaleComplete={setCompletedOrder}
          app={app}
          appId={appId}
          sessionId={currentSession.id}
          eventId={eventId}
          eventName={currentEvent?.name || null}
        />
      </div>

      <MovementModal isOpen={showMovement} onClose={() => setShowMovement(false)} onSave={handleMovement} />
      <ShiftPanel
        isOpen={showShift}
        onClose={() => setShowShift(false)}
        session={currentSession}
        orders={sessionOrders}
        movements={sessionMovements}
        totals={totals}
        expectedCash={expectedCash}
        eventName={currentEvent?.name}
      />
      <Modal isOpen={!!completedOrder} onClose={() => setCompletedOrder(null)} title="Venta Completada" size="md">
        {completedOrder && (
          <SaleConfirmation order={completedOrder} onClose={() => setCompletedOrder(null)} onNewSale={() => setCompletedOrder(null)} />
        )}
      </Modal>
    </div>
  );
};
