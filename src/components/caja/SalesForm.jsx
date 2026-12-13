import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  getFirestore,
  collection,
  doc,
  updateDoc,
  writeBatch,
  increment,
  Timestamp,
} from "firebase/firestore";
import { useToast } from "../../contexts/ToastContext";
import { useBarcodeScanner } from "../../hooks/useBarcodeScanner";
import { useDeviceSettings } from "../../hooks/useDeviceSettings";
import { takeNextTicket } from "../../lib/ticket";
import { rankProducts } from "../../lib/cashMath";
import { printTicket } from "../../lib/printTicket";
import { addMovement, eventInventoryPath, ordersPath, productsPath } from "../../lib/stockOps";
import { CashPaymentModal } from "./CashPaymentModal";
import { AssignBarcodeModal } from "./AssignBarcodeModal";
import {
  Trash2Icon,
  BanknoteIcon,
  CreditCardIcon,
  SmartphoneIcon,
  CheckCircleIcon,
  MinusIcon,
  PlusIcon,
  SearchIcon,
  PrinterIcon,
} from "../Icons";

// Formulario de Venta
export const SalesForm = ({ userId, products, masterProducts = [], rankOrders = [], onSaleComplete, app, appId, sessionId, eventId, eventName }) => {
  const { showToast } = useToast();
  const { settings } = useDeviceSettings();
  const db = getFirestore(app);
  const [cart, setCart] = useState({});
  const [isLoading, setIsLoading] = useState(false);
  const [notes, setNotes] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [isCartExpanded, setIsCartExpanded] = useState(false); // Para móvil
  const [showCashModal, setShowCashModal] = useState(false);
  const [flashId, setFlashId] = useState(null);
  const [unknownCode, setUnknownCode] = useState(null);
  const [showAssign, setShowAssign] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [lastSale, setLastSale] = useState(null);
  const lastSaleTimer = useRef(null);
  const quickMode = settings.printEnabled && settings.autoPrint;
  const flashTimer = useRef(null);
  const unknownTimer = useRef(null);

  useEffect(
    () => () => {
      clearTimeout(flashTimer.current);
      clearTimeout(unknownTimer.current);
      clearTimeout(lastSaleTimer.current);
    },
    []
  );

  const addToCart = (product) => {
    setCart((prevCart) => {
      const currentQty = prevCart[product.id]?.quantity || 0;
      const availableStock = product.stock; // Ya viene con el stock correcto (evento o maestro)
      if (currentQty >= availableStock) {
        showToast(`No hay más stock de ${product.name}`, "error");
        return prevCart;
      }
      return {
        ...prevCart,
        [product.id]: { ...product, quantity: currentQty + 1 },
      };
    });
  };

  const flashCard = (id) => {
    setFlashId(id);
    clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlashId(null), 450);
  };

  // Lector de código de barras (o código tecleado + Enter): suma 1 al carrito.
  const handleScan = (rawCode) => {
    const code = String(rawCode).trim();
    if (!code) return;
    setSearchTerm("");
    const product = products.find((p) => p.barcode && p.barcode === code);
    if (product) {
      addToCart(product);
      flashCard(product.id);
      try {
        navigator.vibrate?.(30);
      } catch {
        // vibración no disponible
      }
      setUnknownCode(null);
      return;
    }
    const known = masterProducts.find((p) => p.barcode && p.barcode === code);
    if (known) {
      showToast(`${known.name} no está disponible (sin stock o fuera del evento)`, "error");
      return;
    }
    setUnknownCode(code);
    clearTimeout(unknownTimer.current);
    unknownTimer.current = setTimeout(() => setUnknownCode(null), 10000);
  };

  useBarcodeScanner(handleScan, !showCashModal && !showAssign);

  // Guarda el código escaneado en un producto de bodega (offline-safe: un solo update).
  const assignBarcode = (product) => {
    const code = unknownCode;
    if (!code) return;
    const other = masterProducts.find((p) => p.barcode === code && p.id !== product.id && p.active !== false);
    updateDoc(doc(db, productsPath(appId), product.id), { barcode: code }).catch((error) => {
      console.error("Error asignando código:", error);
      showToast("No se pudo guardar el código", "error");
    });
    showToast(other ? `Código asignado a ${product.name} (ya estaba en ${other.name})` : `Código asignado a ${product.name}`);
    setShowAssign(false);
    setUnknownCode(null);
    const available = products.find((p) => p.productId === product.id || p.id === product.id);
    if (available) addToCart(available);
  };

  const updateQuantity = (productId, delta) => {
    setCart((prevCart) => {
      const item = prevCart[productId];
      if (!item) return prevCart;

      const newQty = item.quantity + delta;
      if (newQty <= 0) {
        const newCart = { ...prevCart };
        delete newCart[productId];
        return newCart;
      }
      if (newQty > item.stock) {
        showToast(`Stock máximo: ${item.stock}`, "error");
        return prevCart;
      }
      return {
        ...prevCart,
        [productId]: { ...item, quantity: newQty },
      };
    });
  };

  const removeFromCart = (productId) => {
    setCart((prevCart) => {
      const newCart = { ...prevCart };
      delete newCart[productId];
      return newCart;
    });
  };

  const total = useMemo(
    () =>
      Object.values(cart).reduce(
        (sum, item) => sum + item.price * item.quantity,
        0
      ),
    [cart]
  );

  // Cobro en un toque: cada medio de pago cobra directo. Efectivo abre el vuelto.
  const charge = (method) => {
    if (Object.keys(cart).length === 0 || isLoading) return;
    if (method === "efectivo") {
      setShowCashModal(true);
    } else {
      handleSubmitSale(method, null);
    }
  };

  const handleCashPaymentConfirm = (data) => {
    setShowCashModal(false);
    handleSubmitSale("efectivo", data);
  };

  const clearCart = () => {
    setCart({});
    setNotes("");
    setConfirmClear(false);
  };

  // Atajos de teclado (PC): F1 efectivo, F2 tarjeta, F3 transferencia, Esc vacía el pedido.
  const keyRef = useRef(null);
  useEffect(() => {
    keyRef.current = (e) => {
      if (showCashModal || showAssign) return;
      const hasItems = Object.keys(cart).length > 0;
      if (e.key === "F1" || e.key === "F2" || e.key === "F3") {
        e.preventDefault();
        charge(e.key === "F1" ? "efectivo" : e.key === "F2" ? "tarjeta" : "transferencia");
      } else if (e.key === "Escape") {
        if (confirmClear) setConfirmClear(false);
        else if (hasItems) setConfirmClear(true);
      } else if (e.key === "Enter" && confirmClear) {
        e.preventDefault();
        clearCart();
      }
    };
  });
  useEffect(() => {
    const onKey = (e) => keyRef.current?.(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const handleSubmitSale = async (paymentMethod, cashData = null) => {
    if (Object.keys(cart).length === 0 || isLoading) return;
    setIsLoading(true);

    try {
      const batch = writeBatch(db);
      const cartItems = Object.values(cart);

      // Generar número de orden
      const orderNumber = `P${Date.now().toString().slice(-6)}`;

      // Items de la orden: productId = id real de bodega; inventoryDocId = doc del evento (si aplica)
      const orderItems = cartItems.map((item) => ({
        productId: item.productId,
        inventoryDocId: item.inventoryDocId || null,
        name: item.name,
        quantity: item.quantity,
        price: item.price,
        unitCost: item.cost || 0,
        subtotal: item.price * item.quantity,
      }));

      // Número de comanda (A-017): correlativo local, funciona sin conexión
      const { ticket } = takeNextTicket(settings.cajaLetter, eventId);

      const orderData = {
        orderNumber,
        ticket,
        items: orderItems,
        total,
        paymentMethod,
        notes: notes.trim(),
        sellerId: userId,
        sessionId: sessionId || null,
        eventId: eventId || null,
        eventName: eventName || null,
        ...(settings.showDeliveryQueue && { deliveryStatus: "pendiente" }),
        status: "completed",
        createdAt: Timestamp.now(),
        ...(paymentMethod === "efectivo" && cashData && {
          cashReceived: cashData.cashReceived,
          changeGiven: cashData.change,
        }),
      };

      const orderRef = doc(collection(db, ordersPath(appId)));
      batch.set(orderRef, orderData);

      // Stock con increment() en el mismo batch (sin leer-y-escribir)
      cartItems.forEach((item) => {
        if (eventId && item.inventoryDocId) {
          // Producto del inventario del evento
          batch.update(doc(db, eventInventoryPath(appId, eventId), item.inventoryDocId), {
            stock: increment(-item.quantity),
            sold: increment(item.quantity),
          });
        } else {
          // Venta desde bodega
          batch.update(doc(db, productsPath(appId), item.productId), {
            stock: increment(-item.quantity),
          });
          addMovement(batch, db, appId, userId, {
            productId: item.productId,
            productName: item.name,
            type: "venta_bodega",
            quantity: -item.quantity,
            location: "bodega",
            eventId: eventId || undefined,
            unitCost: item.cost || 0,
          });
        }
      });

      // Sin conexión, commit() no resuelve hasta que el servidor confirma. La escritura
      // ya quedó en la caché local (y en la cola), así que no se espera: la caja sigue
      // y el indicador del header muestra las ventas por subir.
      batch.commit().catch((error) => {
        console.error("El servidor rechazó la venta:", error);
        showToast("Una venta no se pudo sincronizar. Revisa tus permisos o conexión.", "error");
      });

      const order = { id: orderRef.id, ...orderData };
      if (quickMode) {
        printTicket(order, settings);
        // Caja lista para la siguiente venta: aviso compacto, sin pantalla intermedia
        clearCart();
        setLastSale(order);
        clearTimeout(lastSaleTimer.current);
        lastSaleTimer.current = setTimeout(() => setLastSale(null), 4000);
      } else {
        showToast("¡Venta registrada con éxito!");
        onSaleComplete(order);
      }
    } catch (error) {
      console.error("Error al registrar la venta:", error);
      showToast("Hubo un error al registrar la venta", "error");
    } finally {
      setIsLoading(false);
    }
  };

  // Más vendidos primero (del evento o del día), luego alfabético
  const rankedProducts = useMemo(() => rankProducts(products, rankOrders), [products, rankOrders]);

  const filteredProducts = useMemo(() => {
    if (!searchTerm) return rankedProducts;
    return rankedProducts.filter((p) => p.name.toLowerCase().includes(searchTerm.toLowerCase()));
  }, [rankedProducts, searchTerm]);

  return (
    <div className="flex flex-col lg:flex-row h-[calc(100dvh-270px)] sm:h-[calc(100dvh-310px)] min-h-[420px] overflow-hidden">
      {/* Catálogo de productos */}
      <div className="w-full lg:w-3/5 p-2 space-y-2 overflow-y-auto border-b lg:border-b-0 lg:border-r flex-1 min-h-0">
        {/* Búsqueda */}
        <div className="sticky top-0 bg-white pb-2 z-10">
          <div className="relative">
            <input
              type="text"
              placeholder="Buscar producto..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyDown={(e) => {
                // Código pegado o tecleado + Enter
                if (e.key === "Enter" && searchTerm.trim()) {
                  e.preventDefault();
                  const code = searchTerm.trim();
                  if (products.some((p) => p.barcode === code) || masterProducts.some((p) => p.barcode === code)) {
                    handleScan(code);
                  }
                }
              }}
              data-scan-input
              className="w-full pl-10 pr-4 py-2 text-base border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-pink-400 touch-target"
              autoComplete="off"
              autoCorrect="off"
              spellCheck="false"
            />
            <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          </div>
        </div>

        {unknownCode && (
          <div className="bg-amber-50 border border-amber-300 rounded-lg p-2 flex items-center gap-2 text-sm" role="alert">
            <span className="flex-1 min-w-0 text-amber-900">
              Código <span className="font-mono font-bold">{unknownCode}</span> no asignado
            </span>
            <button
              type="button"
              onClick={() => { setIsCartExpanded(false); setShowAssign(true); }}
              className="px-3 py-2 rounded-lg bg-amber-500 text-white font-medium touch-target"
            >
              Asignar a un producto
            </button>
            <button
              type="button"
              onClick={() => setUnknownCode(null)}
              className="px-3 py-2 rounded-lg bg-white text-gray-600 border border-gray-300 touch-target"
              aria-label="Cerrar aviso"
            >
              ✕
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
          {filteredProducts.map((product) => (
            <button
              key={product.id}
              onClick={() => addToCart(product)}
              disabled={product.stock === 0}
              className={`relative p-2 text-center bg-white rounded-xl shadow-sm border-2 min-h-[88px] focus:outline-none focus:border-secondary active:scale-95 active:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all flex flex-col justify-center items-center touch-manipulation ${flashId === product.id ? "ring-4 ring-green-400 border-green-400" : "border-gray-200"}`}
            >
              <span className="font-semibold text-sm text-text-primary leading-tight line-clamp-2 w-full">
                {product.name}
              </span>
              <span className="block text-base text-secondary font-bold mt-0.5">
                ${product.price.toLocaleString("es-CL")}
              </span>
              <span
                className={`absolute top-1 right-1 text-[10px] font-bold px-1.5 rounded-full ${
                  product.stock <= 5 ? "bg-red-100 text-red-600" : "bg-green-100 text-green-600"
                }`}
              >
                {product.stock}
              </span>
              {cart[product.id] && (
                <span className="absolute top-1 left-1 bg-secondary text-white text-xs font-bold min-w-[22px] h-[22px] px-1 rounded-full flex items-center justify-center">
                  {cart[product.id].quantity}
                </span>
              )}
            </button>
          ))}
          {filteredProducts.length === 0 && (
            <p className="col-span-full text-center text-sm text-gray-500 py-6">Sin resultados</p>
          )}
        </div>
      </div>

      {/* Carrito - Sidebar en desktop, expandible en móvil */}
      <div className={`lg:w-2/5 bg-gray-50 flex flex-col ${isCartExpanded ? 'fixed inset-0 z-[60] lg:relative' : 'lg:relative'}`}>
        {/* Header del carrito */}
        <div 
          className={`p-2 sm:p-3 bg-gray-100 lg:bg-transparent cursor-pointer flex items-center justify-between ${isCartExpanded ? 'border-b' : ''}`}
          onClick={() => setIsCartExpanded(!isCartExpanded)}
        >
          <h3 className="text-sm sm:text-base font-bold text-text-primary flex items-center gap-1">
            🛒 <span className="hidden sm:inline">Pedido</span>
            {Object.keys(cart).length > 0 && (
              <span className="bg-secondary text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                {Object.values(cart).reduce((sum, item) => sum + item.quantity, 0)}
              </span>
            )}
          </h3>
          
          {/* En móvil: mostrar total inline */}
          <div className="flex items-center gap-2 lg:hidden">
            {Object.keys(cart).length > 0 && !isCartExpanded && (
              <span className="font-bold text-green-600 text-sm">${total.toLocaleString("es-CL")}</span>
            )}
            <span className={`text-gray-400 text-xs ${isCartExpanded ? 'rotate-180' : ''}`}>▲</span>
          </div>
        </div>

        {/* Contenido del carrito */}
        <div className={`flex-1 flex flex-col overflow-hidden ${isCartExpanded ? 'opacity-100' : 'hidden lg:flex'}`}>
          <div className="flex-1 p-2 sm:p-3 flex flex-col min-h-0 overflow-y-auto">
            {Object.keys(cart).length === 0 ? (
              <p className="text-text-secondary text-center mt-4 text-xs sm:text-sm">
                Toca productos para agregarlos
              </p>
            ) : (
              <ul className="space-y-1.5">
                {Object.values(cart).map((item) => (
                  <li
                    key={item.id}
                    className="flex justify-between items-center bg-white p-2 rounded-lg shadow-sm"
                  >
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-xs sm:text-sm truncate">{item.name}</p>
                      <p className="text-[10px] sm:text-xs text-text-secondary">
                        ${item.price.toLocaleString("es-CL")}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={(e) => { e.stopPropagation(); updateQuantity(item.id, -1); }}
                        className="p-1.5 sm:p-2 active:bg-gray-200 rounded-lg touch-target"
                      >
                        <MinusIcon className="w-3 h-3 sm:w-4 sm:h-4" />
                      </button>
                      <span className="px-2 font-bold text-xs min-w-[24px] text-center">{item.quantity}</span>
                      <button
                        onClick={(e) => { e.stopPropagation(); updateQuantity(item.id, 1); }}
                        className="p-1.5 sm:p-2 active:bg-gray-200 rounded-lg touch-target"
                      >
                        <PlusIcon className="w-3 h-3 sm:w-4 sm:h-4" />
                      </button>
                      <span className="font-bold text-xs sm:text-sm text-primary min-w-[40px] sm:min-w-[50px] text-right">
                        ${(item.price * item.quantity).toLocaleString("es-CL")}
                      </span>
                      <button
                        onClick={(e) => { e.stopPropagation(); removeFromCart(item.id); }}
                        className="p-1.5 sm:p-2 text-red-500 active:bg-red-100 rounded-lg touch-target"
                      >
                        <Trash2Icon className="w-3 h-3 sm:w-4 sm:h-4" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Notas */}
          <div className="border-t p-2 sm:p-3">
            <input
              type="text"
              placeholder="Notas..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              onClick={(e) => e.stopPropagation()}
              className="w-full px-3 py-2 text-xs sm:text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-pink-400 touch-target"
              autoComplete="off"
            />
          </div>
        </div>

        {/* Total y cobro en un toque (siempre visible) */}
        <div className="border-t p-2 sm:p-3 space-y-2 bg-gray-50">
          <div className="flex justify-between items-center">
            <span className="font-bold text-lg sm:text-xl text-text-primary">Total:</span>
            <span className="font-bold text-2xl text-green-600">${total.toLocaleString("es-CL")}</span>
          </div>
          {Object.keys(cart).length > 0 &&
            (confirmClear ? (
              <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-lg p-2 text-sm" role="alert">
                <span className="flex-1 text-red-800">¿Vaciar el pedido?</span>
                <button type="button" onClick={clearCart} className="px-3 py-2 rounded-lg bg-red-600 text-white font-medium touch-target">
                  Sí, vaciar
                </button>
                <button type="button" onClick={() => setConfirmClear(false)} className="px-3 py-2 rounded-lg bg-white border border-gray-300 text-gray-700 touch-target">
                  No
                </button>
              </div>
            ) : (
              <button type="button" onClick={() => setConfirmClear(true)} className="text-xs text-red-600 underline min-h-[44px] sm:min-h-0">
                Vaciar pedido (Esc)
              </button>
            ))}
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: "efectivo", label: "Efectivo", key: "F1", icon: BanknoteIcon, cls: "bg-green-600 active:bg-green-700" },
              { id: "tarjeta", label: "Tarjeta", key: "F2", icon: CreditCardIcon, cls: "bg-purple-600 active:bg-purple-700" },
              { id: "transferencia", label: "Transfer.", key: "F3", icon: SmartphoneIcon, cls: "bg-blue-600 active:bg-blue-700" },
            ].map(({ id, label, key, icon: Icon, cls }) => (
              <button
                key={id}
                type="button"
                onClick={(e) => { e.stopPropagation(); charge(id); }}
                disabled={isLoading || Object.keys(cart).length === 0}
                className={`min-h-[56px] rounded-xl text-white font-bold shadow flex flex-col items-center justify-center gap-0.5 disabled:bg-gray-300 disabled:cursor-not-allowed transition-all active:scale-[0.98] touch-manipulation ${cls}`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-sm">{label}</span>
                <span className="hidden lg:block text-[10px] opacity-70 -mt-0.5">{key}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {lastSale && (
        <div
          className="fixed top-16 left-1/2 -translate-x-1/2 z-[70] bg-green-600 text-white rounded-2xl shadow-xl px-4 py-3 flex items-center gap-3 max-w-[95vw]"
          role="status"
          aria-live="polite"
        >
          <CheckCircleIcon className="w-6 h-6 flex-shrink-0" />
          <span className="font-bold text-base sm:text-lg">
            {lastSale.ticket} · ${lastSale.total.toLocaleString("es-CL")}
            {lastSale.paymentMethod === "efectivo" && lastSale.changeGiven > 0 && (
              <> · vuelto ${lastSale.changeGiven.toLocaleString("es-CL")}</>
            )}
          </span>
          <button
            type="button"
            onClick={() => {
              printTicket(lastSale, settings);
              clearTimeout(lastSaleTimer.current);
              lastSaleTimer.current = setTimeout(() => setLastSale(null), 4000);
            }}
            className="flex items-center gap-1 px-3 py-2 rounded-xl bg-white/20 active:bg-white/30 font-medium text-sm touch-target"
          >
            <PrinterIcon className="w-4 h-4" />
            Reimprimir
          </button>
        </div>
      )}

      <AssignBarcodeModal
        isOpen={showAssign}
        code={unknownCode}
        products={masterProducts}
        onClose={() => setShowAssign(false)}
        onPick={assignBarcode}
      />

      {/* Modal de pago en efectivo */}
      <CashPaymentModal
        isOpen={showCashModal}
        onClose={() => setShowCashModal(false)}
        total={total}
        onConfirm={handleCashPaymentConfirm}
      />
    </div>
  );
};
