import React, { useState, useEffect, useMemo, useRef } from "react";
import { getFirestore, collection, doc, writeBatch, increment, Timestamp } from "firebase/firestore";
import { Modal } from "./UI";
import { useToast } from "../contexts/ToastContext";
import { useAuth } from "../contexts/AuthContext";
import { CameraIcon, MinusIcon, PlusIcon, SearchIcon, Trash2Icon, XIcon } from "./Icons";
import { compressReceipt } from "../lib/images";
import { formatCLP, purchaseCheck, weightedAverageCost } from "../lib/inventoryMath";
import { addMovement, productsPath, purchasesPath } from "../lib/stockOps";
import { DRAFT_KEY } from "../lib/purchaseDraft";

const CATEGORIES = ["Hamburguesas", "Pizzas", "Bebidas", "Complementos", "Postres", "Otros"];
const DOC_TYPES = [
  { id: "boleta", label: "Boleta" },
  { id: "factura", label: "Factura" },
  { id: "otro", label: "Otro" },
];

const today = () => new Date().toISOString().split("T")[0];
const emptyDraft = () => ({
  supplier: "",
  date: today(),
  docType: "boleta",
  docNumber: "",
  total: "",
  photo: "",
  notes: "",
  lines: [],
});

const loadDraft = () => {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
    return d ? { ...emptyDraft(), ...d } : emptyDraft();
  } catch {
    return emptyDraft();
  }
};

const saveDraft = (draft) => {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Cuota llena (foto grande): se guarda el borrador sin la foto.
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...draft, photo: "" }));
    } catch {
      /* sin borrador */
    }
  }
};

// Valores calculados de una línea (soporta "total de la línea" o "costo unitario").
const lineValues = (line) => {
  const qty = Math.max(0, Number(line.quantity) || 0);
  if (line.byTotal) {
    const subtotal = Math.max(0, Number(line.lineTotal) || 0);
    return { qty, unit: qty > 0 ? Math.round((subtotal / qty) * 100) / 100 : 0, subtotal };
  }
  const unit = Math.max(0, Number(line.unitCost) || 0);
  return { qty, unit, subtotal: qty * unit };
};

const inputCls =
  "w-full px-3 py-2.5 text-base border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-pink-500 touch-target";

export const PurchaseModal = ({ isOpen, onClose, app, appId, products, suppliers }) => {
  const { showToast } = useToast();
  const { user } = useAuth();
  const db = getFirestore(app);
  const [draft, setDraft] = useState(loadDraft);
  const [search, setSearch] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [newProduct, setNewProduct] = useState({ name: "", category: "Otros", price: "" });
  const [isSaving, setIsSaving] = useState(false);
  const [isPhotoLoading, setIsPhotoLoading] = useState(false);
  const photoRef = useRef(null);

  // Borrador en localStorage mientras se llena
  useEffect(() => {
    saveDraft(draft);
  }, [draft]);

  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const setLine = (idx, patch) =>
    setDraft((d) => ({ ...d, lines: d.lines.map((l, i) => (i === idx ? { ...l, ...patch } : l)) }));

  const computed = useMemo(
    () =>
      draft.lines.map((l) => ({ ...l, ...lineValues(l) })),
    [draft.lines]
  );
  const check = useMemo(
    () => purchaseCheck(computed.map((l) => ({ subtotal: l.subtotal })), draft.total),
    [computed, draft.total]
  );

  const matches = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return [];
    return products
      .filter((p) => p.active !== false && p.name.toLowerCase().includes(term))
      .slice(0, 6);
  }, [products, search]);

  const addProductLine = (p) => {
    setDraft((d) => {
      const idx = d.lines.findIndex((l) => l.productId === p.id);
      if (idx >= 0) {
        return { ...d, lines: d.lines.map((l, i) => (i === idx ? { ...l, quantity: Number(l.quantity) + 1 } : l)) };
      }
      return {
        ...d,
        lines: [
          ...d.lines,
          {
            productId: p.id,
            name: p.name,
            quantity: 1,
            unitCost: p.lastCost || p.cost || "",
            byTotal: false,
            lineTotal: "",
          },
        ],
      };
    });
    setSearch("");
  };

  const addNewProductLine = () => {
    const name = newProduct.name.trim();
    if (!name || !(parseFloat(newProduct.price) >= 0) || newProduct.price === "") {
      showToast("Nombre y precio de venta son obligatorios", "error");
      return;
    }
    // Id generado en el cliente; el documento se crea al guardar la compra.
    const productId = doc(collection(db, productsPath(appId))).id;
    setDraft((d) => ({
      ...d,
      lines: [
        ...d.lines,
        {
          productId,
          name,
          quantity: 1,
          unitCost: "",
          byTotal: false,
          lineTotal: "",
          isNew: true,
          category: newProduct.category,
          price: parseFloat(newProduct.price),
        },
      ],
    }));
    setNewProduct({ name: "", category: "Otros", price: "" });
    setShowNew(false);
    setSearch("");
  };

  const handlePhoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsPhotoLoading(true);
    try {
      set({ photo: await compressReceipt(file) });
    } catch (error) {
      console.error("Error procesando foto:", error);
      showToast(error.message || "No se pudo procesar la foto", "error");
    } finally {
      setIsPhotoLoading(false);
      if (photoRef.current) photoRef.current.value = "";
    }
  };

  const discardDraft = () => {
    if (!window.confirm("¿Descartar esta compra y empezar de nuevo?")) return;
    setDraft(emptyDraft());
  };

  const handleSave = async () => {
    if (isSaving) return;
    if (computed.length === 0) {
      showToast("Agrega al menos un producto", "error");
      return;
    }
    if (computed.some((l) => l.qty < 1)) {
      showToast("Todas las cantidades deben ser al menos 1", "error");
      return;
    }
    if (!check.ok && !window.confirm(`El total del documento no cuadra (diferencia ${formatCLP(Math.abs(check.diff))}). ¿Guardar igual?`)) {
      return;
    }

    setIsSaving(true);
    try {
      const batch = writeBatch(db);
      const purchaseRef = doc(collection(db, purchasesPath(appId)));
      const items = computed.map((l) => ({
        productId: l.productId,
        name: l.name,
        quantity: l.qty,
        unitCost: l.unit,
        subtotal: l.subtotal,
      }));

      batch.set(purchaseRef, {
        supplier: draft.supplier.trim(),
        date: draft.date,
        docType: draft.docType,
        docNumber: draft.docNumber.trim(),
        total: Number(draft.total) || 0,
        itemsTotal: check.itemsTotal,
        photo: draft.photo || "",
        items,
        notes: draft.notes.trim(),
        status: "active",
        createdBy: user?.uid || null,
        createdAt: Timestamp.now(),
      });

      computed.forEach((l) => {
        const unit = Math.round(l.unit);
        const productRef = doc(db, productsPath(appId), l.productId);
        if (l.isNew) {
          batch.set(productRef, {
            name: l.name,
            price: l.price,
            category: l.category,
            imageUrl: "",
            active: true,
            stock: l.qty,
            cost: unit,
            lastCost: unit,
            lastPurchaseAt: Timestamp.now(),
            createdAt: new Date(),
          });
        } else {
          // Costo promedio con el stock/costo leídos justo antes (si no tenía costo, manda el nuevo)
          const p = products.find((x) => x.id === l.productId);
          const hasCost = Boolean(p?.cost);
          const newCost = weightedAverageCost(hasCost ? p?.stock || 0 : 0, p?.cost || 0, l.qty, l.unit);
          batch.update(productRef, {
            stock: increment(l.qty),
            cost: newCost,
            lastCost: unit,
            lastPurchaseAt: Timestamp.now(),
          });
        }
        addMovement(batch, db, appId, user?.uid, {
          productId: l.productId,
          productName: l.name,
          type: "compra",
          quantity: l.qty,
          location: "bodega",
          purchaseId: purchaseRef.id,
          unitCost: unit,
        });
      });

      await batch.commit();
      localStorage.removeItem(DRAFT_KEY);
      showToast("Compra guardada, stock actualizado");
      onClose(true);
    } catch (error) {
      console.error("Error guardando compra:", error);
      showToast("No se pudo guardar la compra", "error");
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <Modal isOpen={isOpen} onClose={() => onClose(false)} title="🧾 Nueva compra" size="lg" fullScreenMobile>
      <div className="space-y-5 pb-2">
        {/* 1. Datos del documento */}
        <section className="space-y-3">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Proveedor</label>
            <input
              list="purchase-suppliers"
              value={draft.supplier}
              onChange={(e) => set({ supplier: e.target.value })}
              placeholder="Ej: Distribuidora Sur"
              className={inputCls}
              autoComplete="off"
            />
            <datalist id="purchase-suppliers">
              {suppliers.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </div>

          <div className="flex gap-2">
            {DOC_TYPES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => set({ docType: t.id })}
                className={`flex-1 py-2.5 rounded-xl text-sm font-medium border-2 touch-target ${
                  draft.docType === t.id ? "border-pink-500 bg-pink-50 text-pink-700" : "border-gray-200 text-gray-600"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Fecha</label>
              <input type="date" value={draft.date} onChange={(e) => set({ date: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">N° documento</label>
              <input
                value={draft.docNumber}
                onChange={(e) => set({ docNumber: e.target.value })}
                inputMode="numeric"
                className={inputCls}
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Total del documento ($)</label>
            <input
              type="number"
              value={draft.total}
              onChange={(e) => set({ total: e.target.value })}
              min="0"
              inputMode="numeric"
              className={inputCls}
            />
          </div>
        </section>

        {/* 2. Foto */}
        <section>
          <label className="block text-sm font-medium text-gray-700 mb-1">📷 Foto de la boleta</label>
          {draft.photo ? (
            <div className="relative inline-block">
              <img src={draft.photo} alt="Boleta" className="h-32 rounded-xl border object-cover" />
              <button
                type="button"
                onClick={() => set({ photo: "" })}
                className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full p-1"
                aria-label="Quitar foto"
              >
                <XIcon className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => photoRef.current?.click()}
              disabled={isPhotoLoading}
              className="flex items-center gap-2 px-4 py-3 bg-green-100 text-green-700 rounded-xl font-medium active:bg-green-200 disabled:opacity-50 touch-target"
            >
              <CameraIcon className="w-5 h-5" />
              {isPhotoLoading ? "Procesando..." : "Tomar o subir foto"}
            </button>
          )}
          <input ref={photoRef} type="file" accept="image/*" capture="environment" onChange={handlePhoto} className="hidden" />
        </section>

        {/* 3. Líneas */}
        <section className="space-y-3">
          <h4 className="font-bold text-gray-800">Productos comprados</h4>
          <div className="relative">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar producto..."
              className={`${inputCls} pl-10`}
              autoComplete="off"
            />
            <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          </div>
          {search.trim() && (
            <div className="border rounded-xl divide-y bg-white shadow-sm">
              {matches.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => addProductLine(p)}
                  className="w-full text-left px-3 py-3 active:bg-gray-50 flex justify-between items-center"
                >
                  <span className="font-medium text-sm">{p.name}</span>
                  <span className="text-xs text-gray-500">en bodega: {p.stock || 0}</span>
                </button>
              ))}
              {matches.length === 0 && <p className="px-3 py-3 text-sm text-gray-500">Sin resultados</p>}
            </div>
          )}

          {showNew ? (
            <div className="border-2 border-dashed border-pink-300 rounded-xl p-3 space-y-2 bg-pink-50/40">
              <input
                value={newProduct.name}
                onChange={(e) => setNewProduct({ ...newProduct, name: e.target.value })}
                placeholder="Nombre del producto nuevo"
                className={inputCls}
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={newProduct.category}
                  onChange={(e) => setNewProduct({ ...newProduct, category: e.target.value })}
                  className={inputCls}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
                <input
                  type="number"
                  value={newProduct.price}
                  onChange={(e) => setNewProduct({ ...newProduct, price: e.target.value })}
                  placeholder="Precio de venta"
                  inputMode="numeric"
                  className={inputCls}
                />
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => setShowNew(false)} className="flex-1 py-2.5 rounded-xl bg-gray-100 text-gray-700 font-medium touch-target">
                  Cancelar
                </button>
                <button type="button" onClick={addNewProductLine} className="flex-1 py-2.5 rounded-xl bg-pink-600 text-white font-medium touch-target">
                  Agregar a la compra
                </button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setShowNew(true)} className="text-sm font-medium text-pink-600 py-2">
              ＋ Producto nuevo
            </button>
          )}

          {computed.length === 0 && <p className="text-sm text-gray-500 text-center py-4">Busca y agrega los productos de la boleta.</p>}

          <ul className="space-y-2">
            {computed.map((l, idx) => (
              <li key={l.productId} className="bg-gray-50 rounded-xl p-3 space-y-2">
                <div className="flex justify-between items-start gap-2">
                  <p className="font-medium text-sm">
                    {l.name} {l.isNew && <span className="text-[10px] bg-pink-100 text-pink-700 px-1.5 py-0.5 rounded-full">nuevo</span>}
                  </p>
                  <button
                    type="button"
                    onClick={() => setDraft((d) => ({ ...d, lines: d.lines.filter((_, i) => i !== idx) }))}
                    className="text-red-500 p-1"
                    aria-label="Quitar"
                  >
                    <Trash2Icon className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex items-end gap-3">
                  <div>
                    <p className="text-xs text-gray-500 mb-1">Cantidad</p>
                    <div className="flex items-center">
                      <button
                        type="button"
                        onClick={() => setLine(idx, { quantity: Math.max(1, (Number(l.quantity) || 1) - 1) })}
                        className="p-2.5 bg-white border rounded-l-xl touch-target"
                      >
                        <MinusIcon className="w-4 h-4" />
                      </button>
                      <input
                        type="number"
                        value={l.quantity}
                        onChange={(e) => setLine(idx, { quantity: e.target.value })}
                        min="1"
                        inputMode="numeric"
                        className="w-16 text-center py-2.5 border-y text-base font-bold focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setLine(idx, { quantity: (Number(l.quantity) || 0) + 1 })}
                        className="p-2.5 bg-white border rounded-r-xl touch-target"
                      >
                        <PlusIcon className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="flex-1">
                    <p className="text-xs text-gray-500 mb-1">{l.byTotal ? "Total de la línea ($)" : "Costo unitario ($)"}</p>
                    <input
                      type="number"
                      value={l.byTotal ? l.lineTotal : l.unitCost}
                      onChange={(e) => setLine(idx, l.byTotal ? { lineTotal: e.target.value } : { unitCost: e.target.value })}
                      min="0"
                      inputMode="numeric"
                      className="w-full px-3 py-2.5 text-base border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-pink-500 touch-target"
                    />
                  </div>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      setLine(
                        idx,
                        l.byTotal
                          ? { byTotal: false, unitCost: l.unitCost || (l.qty > 0 ? Math.round(l.subtotal / l.qty) : "") }
                          : { byTotal: true, lineTotal: l.subtotal || "" }
                      )
                    }
                    className="text-pink-600 font-medium"
                  >
                    {l.byTotal ? "Ingresar costo unitario" : "Ingresar total de la línea"}
                  </button>
                  <span className="text-gray-600">
                    {l.byTotal && l.qty > 0 ? `${formatCLP(l.unit)} c/u · ` : ""}
                    Subtotal <b>{formatCLP(l.subtotal)}</b>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <label className="block text-sm font-medium text-gray-700 mb-1">Notas (opcional)</label>
          <textarea value={draft.notes} onChange={(e) => set({ notes: e.target.value })} rows={2} className={inputCls} />
        </section>

        <button type="button" onClick={discardDraft} className="text-sm text-gray-500 underline">
          Descartar y empezar de nuevo
        </button>
      </div>

      {/* 4. Barra fija: suma de líneas vs total */}
      <div className="sticky bottom-0 -mx-3 -mb-3 sm:-mx-4 sm:-mb-4 bg-white border-t shadow-[0_-4px_12px_rgba(0,0,0,0.06)] p-3 space-y-2 safe-area-bottom">
        <div
          className={`flex justify-between items-center rounded-lg px-3 py-2 text-sm font-medium ${
            computed.length === 0
              ? "bg-gray-100 text-gray-600"
              : check.ok
              ? "bg-green-100 text-green-700"
              : "bg-amber-100 text-amber-800"
          }`}
        >
          <span>Líneas: {formatCLP(check.itemsTotal)}</span>
          <span>
            Documento: {formatCLP(draft.total)}
            {computed.length > 0 && !check.ok && ` · dif. ${check.diff > 0 ? "+" : "-"}${formatCLP(Math.abs(check.diff))}`}
            {computed.length > 0 && check.ok && " ✓"}
          </span>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={isSaving || computed.length === 0}
          className="w-full py-3 text-base font-bold text-white bg-pink-600 rounded-xl shadow active:bg-pink-700 disabled:bg-gray-300 touch-target"
        >
          {isSaving ? "Guardando..." : "Guardar compra"}
        </button>
      </div>
    </Modal>
  );
};
