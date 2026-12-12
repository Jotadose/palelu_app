import React, { useState, useEffect, useMemo } from "react";
import { Modal } from "./UI";
import { useToast } from "../contexts/ToastContext";
import { useEvent } from "../contexts/EventContext";
import { MinusIcon, PlusIcon, SearchIcon } from "./Icons";

const inputCls =
  "w-full px-3 py-2.5 text-base border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-pink-500 touch-target";

// Carga rápida de bodega a un evento. mode: "create" (evento nuevo) | "add" (evento abierto).
export const EventLoadModal = ({ isOpen, onClose, mode = "create" }) => {
  const { showToast } = useToast();
  const { events, getMasterProducts, fetchEventInventory, createEvent, addToEvent, currentEvent } = useEvent();
  const isCreate = mode === "create";

  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [products, setProducts] = useState([]);
  const [qty, setQty] = useState({});
  const [search, setSearch] = useState("");
  const [onlySelected, setOnlySelected] = useState(false);
  const [copyFromId, setCopyFromId] = useState("");
  const [copiedFrom, setCopiedFrom] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const closedEvents = useMemo(() => events.filter((e) => e.status === "closed"), [events]);

  useEffect(() => {
    if (!isOpen) return;
    setName("");
    setDate(new Date().toISOString().split("T")[0]);
    setQty({});
    setSearch("");
    setOnlySelected(false);
    setCopyFromId("");
    setCopiedFrom(null);
    setIsLoading(true);
    getMasterProducts()
      .then((list) => setProducts(list.filter((p) => p.active !== false)))
      .catch((error) => {
        console.error("Error cargando bodega:", error);
        showToast("Error al cargar productos", "error");
      })
      .finally(() => setIsLoading(false));
    // Solo al abrir
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const setQuantity = (p, value) => {
    const max = p.stock || 0;
    const n = Math.max(0, Math.min(max, Math.floor(Number(value) || 0)));
    setQty((prev) => {
      const next = { ...prev };
      if (n === 0) delete next[p.id];
      else next[p.id] = n;
      return next;
    });
  };

  const handleCopy = async (eventId) => {
    setCopyFromId(eventId);
    setCopiedFrom(null);
    if (!eventId) return;
    try {
      const items = await fetchEventInventory(eventId);
      const next = {};
      let trimmed = 0;
      items.forEach((it) => {
        const p = products.find((x) => x.id === it.productId);
        if (!p || it.taken <= 0) return;
        const q = Math.min(it.taken, p.stock || 0);
        if (q < it.taken) trimmed += 1;
        if (q > 0) next[p.id] = q;
      });
      setQty(next);
      setCopiedFrom(eventId);
      if (trimmed > 0) showToast(`${trimmed} producto(s) se recortaron al stock disponible`, "error");
    } catch (error) {
      console.error("Error copiando evento:", error);
      showToast("No se pudo copiar el evento", "error");
    }
  };

  const totals = useMemo(() => {
    const ids = Object.keys(qty);
    return { products: ids.length, units: ids.reduce((s, id) => s + qty[id], 0) };
  }, [qty]);

  const grouped = useMemo(() => {
    const term = search.trim().toLowerCase();
    const acc = {};
    products
      .filter((p) => (!term || p.name.toLowerCase().includes(term)) && (!onlySelected || qty[p.id]))
      .forEach((p) => {
        const cat = p.category || "Sin Categoría";
        (acc[cat] = acc[cat] || []).push(p);
      });
    Object.values(acc).forEach((list) => list.sort((a, b) => a.name.localeCompare(b.name)));
    return acc;
  }, [products, search, onlySelected, qty]);

  const handleConfirm = async () => {
    if (isSaving) return;
    if (isCreate && !name.trim()) {
      showToast("Ingresa un nombre para el evento", "error");
      return;
    }
    if (isCreate && !date) {
      showToast("Selecciona una fecha", "error");
      return;
    }
    if (totals.units === 0 && !isCreate) {
      showToast("Selecciona al menos un producto", "error");
      return;
    }
    const lines = Object.entries(qty).map(([id, quantity]) => {
      const p = products.find((x) => x.id === id);
      return {
        productId: id,
        name: p.name,
        price: p.price,
        cost: p.cost || 0,
        category: p.category,
        imageUrl: p.imageUrl,
        barcode: p.barcode,
        quantity,
      };
    });
    setIsSaving(true);
    try {
      if (isCreate) {
        await createEvent(name.trim(), date, lines, copiedFrom ? { copiedFromEventId: copiedFrom } : {});
        showToast("Evento creado, bodega descontada");
      } else {
        await addToEvent(lines);
        showToast("Productos cargados al evento");
      }
      onClose();
    } catch (error) {
      console.error("Error cargando evento:", error);
      showToast("No se pudo guardar la carga", "error");
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isCreate ? "🎉 Nuevo evento" : `➕ Cargar más a ${currentEvent?.name || "evento"}`}
      size="lg"
      fullScreenMobile
    >
      <div className="space-y-3">
        {isCreate && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nombre (Ej: Chile vs Perú)"
              className={inputCls}
              autoComplete="off"
            />
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
          </div>
        )}

        <div className="flex gap-2">
          <div className="relative flex-1">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar producto..."
              className={`${inputCls} pl-10`}
              autoComplete="off"
            />
            <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          </div>
          <button
            type="button"
            onClick={() => setOnlySelected((v) => !v)}
            className={`px-3 rounded-xl text-sm font-medium border-2 touch-target ${
              onlySelected ? "border-pink-500 bg-pink-50 text-pink-700" : "border-gray-200 text-gray-600"
            }`}
          >
            Solo seleccionados
          </button>
        </div>

        {isCreate && closedEvents.length > 0 && (
          <div>
            <select value={copyFromId} onChange={(e) => handleCopy(e.target.value)} className={inputCls}>
              <option value="">📋 Copiar de evento anterior...</option>
              {closedEvents.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} ({e.date})
                </option>
              ))}
            </select>
          </div>
        )}

        {isLoading ? (
          <p className="text-center text-gray-500 py-8">Cargando bodega...</p>
        ) : Object.keys(grouped).length === 0 ? (
          <p className="text-center text-gray-500 py-8">No hay productos para mostrar.</p>
        ) : (
          Object.keys(grouped)
            .sort()
            .map((cat) => (
              <div key={cat}>
                <h4 className="font-bold text-pink-800 text-sm bg-pink-50 px-3 py-1.5 rounded-lg sticky top-0 z-[5]">{cat}</h4>
                <ul className="divide-y">
                  {grouped[cat].map((p) => {
                    const q = qty[p.id] || 0;
                    const empty = (p.stock || 0) <= 0;
                    return (
                      <li key={p.id} className={`flex items-center justify-between gap-2 py-2 px-1 ${empty ? "opacity-40" : ""}`}>
                        <div className="min-w-0">
                          <p className="font-medium text-sm truncate">{p.name}</p>
                          <p className="text-xs text-gray-500">en bodega: {p.stock || 0}</p>
                        </div>
                        <div className="flex items-center flex-shrink-0">
                          <button
                            type="button"
                            disabled={empty || q === 0}
                            onClick={() => setQuantity(p, q - 1)}
                            className="p-2.5 bg-gray-100 rounded-l-xl disabled:opacity-40 touch-target"
                            aria-label="Menos"
                          >
                            <MinusIcon className="w-4 h-4" />
                          </button>
                          <input
                            type="number"
                            value={q || ""}
                            placeholder="0"
                            disabled={empty}
                            onChange={(e) => setQuantity(p, e.target.value)}
                            inputMode="numeric"
                            className={`w-14 text-center py-2.5 border-y text-base font-bold focus:outline-none ${q ? "bg-pink-50 text-pink-700" : ""}`}
                          />
                          <button
                            type="button"
                            disabled={empty || q >= (p.stock || 0)}
                            onClick={() => setQuantity(p, q + 1)}
                            className="p-2.5 bg-gray-100 rounded-r-xl disabled:opacity-40 touch-target"
                            aria-label="Más"
                          >
                            <PlusIcon className="w-4 h-4" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))
        )}
      </div>

      <div className="sticky bottom-0 -mx-3 -mb-3 sm:-mx-4 sm:-mb-4 mt-3 bg-white border-t shadow-[0_-4px_12px_rgba(0,0,0,0.06)] p-3 space-y-2 safe-area-bottom">
        <p className="text-center text-sm font-medium text-gray-700">
          {totals.products} productos · {totals.units} unidades
        </p>
        <button
          type="button"
          onClick={handleConfirm}
          disabled={isSaving || (isCreate ? false : totals.units === 0)}
          className="w-full py-3 text-base font-bold text-white bg-pink-600 rounded-xl shadow active:bg-pink-700 disabled:bg-gray-300 touch-target"
        >
          {isSaving ? "Guardando..." : isCreate ? "Crear evento y cargar" : "Cargar al evento"}
        </button>
      </div>
    </Modal>
  );
};
