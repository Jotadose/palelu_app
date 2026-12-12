import React, { useState, useEffect, useMemo } from "react";
import {
  getFirestore,
  collection,
  query,
  onSnapshot,
  doc,
  writeBatch,
  increment,
  Timestamp,
} from "firebase/firestore";
import { Modal } from "../components/UI";
import { PurchaseModal } from "../components/PurchaseModal";
import { hasPurchaseDraft } from "../lib/purchaseDraft";
import { useToast } from "../contexts/ToastContext";
import { useAuth } from "../contexts/AuthContext";
import { ReceiptIcon, PlusCircleIcon } from "../components/Icons";
import { formatCLP } from "../lib/inventoryMath";
import { addMovement, productsPath, purchasesPath } from "../lib/stockOps";

const docLabels = { boleta: "Boleta", factura: "Factura", otro: "Documento" };

const PurchaseDetailModal = ({ purchase, onClose, app, appId }) => {
  const { showToast } = useToast();
  const { user } = useAuth();
  const db = getFirestore(app);
  const [isVoiding, setIsVoiding] = useState(false);

  if (!purchase) return null;
  const voided = purchase.status === "voided";

  // Anula la compra: resta el stock ingresado. No recalcula el costo promedio.
  const handleVoid = async () => {
    if (!window.confirm("¿Anular esta compra? Se descontará el stock que ingresó (el costo promedio no se recalcula).")) return;
    setIsVoiding(true);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, purchasesPath(appId), purchase.id), {
        status: "voided",
        voidedAt: Timestamp.now(),
        voidedBy: user?.uid || null,
      });
      (purchase.items || []).forEach((it) => {
        batch.update(doc(db, productsPath(appId), it.productId), { stock: increment(-it.quantity) });
        addMovement(batch, db, appId, user?.uid, {
          productId: it.productId,
          productName: it.name,
          type: "ajuste",
          quantity: -it.quantity,
          location: "bodega",
          purchaseId: purchase.id,
          unitCost: it.unitCost,
          reason: "anulación de compra",
        });
      });
      await batch.commit();
      showToast("Compra anulada");
      onClose();
    } catch (error) {
      console.error("Error anulando compra:", error);
      showToast("No se pudo anular la compra", "error");
    } finally {
      setIsVoiding(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={`${docLabels[purchase.docType] || "Compra"} ${purchase.docNumber || ""}`} fullScreenMobile>
      <div className="space-y-4">
        {voided && <p className="bg-red-100 text-red-700 rounded-lg px-3 py-2 text-sm font-medium">Compra anulada</p>}
        <div className="text-sm text-gray-600 space-y-1">
          <p><b>Proveedor:</b> {purchase.supplier || "—"}</p>
          <p><b>Fecha:</b> {purchase.date}</p>
          <p><b>Total documento:</b> {formatCLP(purchase.total)} · <b>Líneas:</b> {formatCLP(purchase.itemsTotal)}</p>
          {purchase.notes && <p><b>Notas:</b> {purchase.notes}</p>}
        </div>
        {purchase.photo && <img src={purchase.photo} alt="Boleta" className="w-full rounded-xl border" />}
        <ul className="divide-y border rounded-xl">
          {(purchase.items || []).map((it) => (
            <li key={it.productId} className="p-3 flex justify-between text-sm">
              <span>{it.quantity} × {it.name}</span>
              <span className="font-medium">{formatCLP(it.subtotal)}</span>
            </li>
          ))}
        </ul>
        {!voided && (
          <button
            onClick={handleVoid}
            disabled={isVoiding}
            className="w-full py-3 rounded-xl bg-red-600 text-white font-medium active:bg-red-700 disabled:bg-red-300 touch-target"
          >
            {isVoiding ? "Anulando..." : "Anular compra"}
          </button>
        )}
      </div>
    </Modal>
  );
};

export const PurchasesPage = ({ app, appId }) => {
  const db = getFirestore(app);
  const [purchases, setPurchases] = useState([]);
  const [products, setProducts] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [detailId, setDetailId] = useState(null);

  useEffect(() => {
    const unsubPurchases = onSnapshot(
      query(collection(db, purchasesPath(appId))),
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
        list.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
        setPurchases(list);
        setIsLoading(false);
      },
      (error) => {
        console.error("Error cargando compras:", error);
        setIsLoading(false);
      }
    );
    const unsubProducts = onSnapshot(query(collection(db, productsPath(appId))), (snapshot) => {
      setProducts(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    return () => {
      unsubPurchases();
      unsubProducts();
    };
  }, [db, appId]);

  const suppliers = useMemo(
    () => [...new Set(purchases.map((p) => p.supplier).filter(Boolean))].sort(),
    [purchases]
  );
  const detail = purchases.find((p) => p.id === detailId) || null;

  return (
    <div className="space-y-4 sm:space-y-6 pb-safe">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-800">🧾 Compras</h1>
          <p className="text-gray-500 text-sm">Boletas y facturas que suman stock a bodega</p>
        </div>
        <div className="w-full sm:w-auto">
          <button
            onClick={() => setShowModal(true)}
            className="w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-4 sm:py-3 text-white text-lg sm:text-base bg-pink-600 rounded-xl shadow-lg active:bg-pink-700 font-bold touch-target"
          >
            <PlusCircleIcon className="w-6 h-6" />
            Nueva compra
          </button>
          {hasPurchaseDraft() && !showModal && (
            <p className="text-xs text-amber-600 mt-1 text-center">Tienes una compra sin terminar</p>
          )}
        </div>
      </div>

      {showModal && (
        <PurchaseModal
          isOpen
          onClose={() => setShowModal(false)}
          app={app}
          appId={appId}
          products={products}
          suppliers={suppliers}
        />
      )}
      <PurchaseDetailModal purchase={detail} onClose={() => setDetailId(null)} app={app} appId={appId} />

      {isLoading ? (
        <p className="text-center text-gray-500 py-10">Cargando compras...</p>
      ) : purchases.length === 0 ? (
        <div className="text-center py-16 px-4 bg-white rounded-xl shadow-md">
          <ReceiptIcon className="w-12 h-12 mx-auto text-gray-300 mb-3" />
          <h3 className="text-lg font-medium text-gray-700">Aún no hay compras</h3>
          <p className="mt-1 text-gray-500">Registra tu primera boleta para actualizar bodega y costos.</p>
        </div>
      ) : (
        <div className="bg-white rounded-xl shadow-md divide-y overflow-hidden">
          {purchases.map((p) => (
            <button
              key={p.id}
              onClick={() => setDetailId(p.id)}
              className="w-full text-left p-4 flex items-center gap-3 active:bg-gray-50"
            >
              {p.photo ? (
                <img src={p.photo} alt="" className="w-12 h-12 rounded-lg object-cover border" />
              ) : (
                <div className="w-12 h-12 rounded-lg bg-gray-100 flex items-center justify-center">
                  <ReceiptIcon className="w-6 h-6 text-gray-300" />
                </div>
              )}
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-gray-800 truncate">{p.supplier || "Sin proveedor"}</p>
                <p className="text-xs text-gray-500">
                  {p.date} · {docLabels[p.docType] || "Documento"} {p.docNumber}
                </p>
              </div>
              <div className="text-right">
                <p className={`font-bold ${p.status === "voided" ? "text-gray-400 line-through" : "text-gray-800"}`}>
                  {formatCLP(p.total || p.itemsTotal)}
                </p>
                {p.status === "voided" && <span className="text-[10px] text-red-600">anulada</span>}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
