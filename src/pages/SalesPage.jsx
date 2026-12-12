import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  getFirestore,
  collection,
  query,
  onSnapshot,
  doc,
  updateDoc,
  writeBatch,
  increment,
  Timestamp,
} from "firebase/firestore";
import { useToast } from "../contexts/ToastContext";
import { useAuth } from "../contexts/AuthContext";
import { useCashSession } from "../contexts/CashSessionContext";
import { useEvent } from "../contexts/EventContext";
import { Modal, StatCard, Button } from "../components/UI";
import { useBarcodeScanner } from "../hooks/useBarcodeScanner";
import { useDeviceSettings } from "../hooks/useDeviceSettings";
import { takeNextTicket } from "../lib/ticket";
import { addMovement, eventInventoryPath, ordersPath, productsPath } from "../lib/stockOps";
import {
  PlusCircleIcon,
  Trash2Icon,
  ImageIcon,
  DollarSignIcon,
  ShoppingCartIcon,
  StarIcon,
  BanknoteIcon,
  CreditCardIcon,
  SmartphoneIcon,
  CheckCircleIcon,
  PrinterIcon,
  MinusIcon,
  PlusIcon,
  SearchIcon,
  CoinsIcon,
} from "../components/Icons";

// Componente de Ticket/Confirmación de Venta
const SaleConfirmation = ({ order, onClose, onNewSale }) => {
  const formatDate = (timestamp) => {
    if (!timestamp) return "";
    const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
    return date.toLocaleString("es-CL", {
      dateStyle: "short",
      timeStyle: "short",
    });
  };

  const paymentMethodLabels = {
    efectivo: "💵 Efectivo",
    transferencia: "📱 Transferencia",
    tarjeta: "💳 Tarjeta",
  };

  return (
    <div className="text-center space-y-6 p-4">
      <div className="bg-green-100 w-20 h-20 rounded-full flex items-center justify-center mx-auto">
        <CheckCircleIcon className="w-12 h-12 text-green-600" />
      </div>

      <div>
        <h2 className="text-2xl font-bold text-gray-800">¡Venta Exitosa!</h2>
        <p className="text-gray-500 mt-1">
          Pedido {order.ticket || `#${order.orderNumber || order.id?.slice(-6).toUpperCase()}`}
        </p>
      </div>

      {/* Ticket */}
      <div className="bg-gray-50 rounded-lg p-4 text-left border-2 border-dashed border-gray-300">
        <div className="text-center border-b border-gray-300 pb-3 mb-3">
          <h3 className="font-bold text-lg">Palelu Spa</h3>
          <p className="text-xs text-gray-500">{formatDate(order.createdAt)}</p>
        </div>

        <div className="space-y-2 text-sm">
          {order.items?.map((item, idx) => (
            <div key={idx} className="flex justify-between">
              <span>
                {item.quantity}x {item.name}
              </span>
              <span>${(item.price * item.quantity).toLocaleString("es-CL")}</span>
            </div>
          ))}
        </div>

        <div className="border-t border-gray-300 mt-3 pt-3">
          <div className="flex justify-between font-bold text-lg">
            <span>TOTAL</span>
            <span>${order.total?.toLocaleString("es-CL")}</span>
          </div>
          <div className="flex justify-between text-sm text-gray-600 mt-1">
            <span>Método de pago</span>
            <span>{paymentMethodLabels[order.paymentMethod] || order.paymentMethod}</span>
          </div>
          {/* Mostrar info de efectivo si aplica */}
          {order.paymentMethod === "efectivo" && order.cashReceived && (
            <>
              <div className="flex justify-between text-sm text-gray-600 mt-1">
                <span>Efectivo recibido</span>
                <span>${order.cashReceived?.toLocaleString("es-CL")}</span>
              </div>
              <div className="flex justify-between text-sm font-semibold text-green-600 mt-1">
                <span>🪙 Vuelto</span>
                <span>${order.changeGiven?.toLocaleString("es-CL")}</span>
              </div>
            </>
          )}
        </div>

        {order.notes && (
          <div className="border-t border-gray-300 mt-3 pt-3 text-sm">
            <span className="font-medium">Notas: </span>
            <span className="text-gray-600">{order.notes}</span>
          </div>
        )}
      </div>

      <div className="flex gap-3 pt-2">
        <Button variant="outline" onClick={onClose} className="flex-1 py-3 touch-target">
          Cerrar
        </Button>
        <Button
          variant="primary"
          onClick={onNewSale}
          icon={PlusCircleIcon}
          className="flex-1 py-3 touch-target"
        >
          Nueva Venta
        </Button>
      </div>
    </div>
  );
};

// Modal de Calculadora de Vuelto para pago en efectivo
const CashPaymentModal = ({ isOpen, onClose, total, onConfirm }) => {
  const [cashReceived, setCashReceived] = useState("");
  
  const denominations = [1000, 2000, 5000, 10000, 20000, 50000];
  const change = cashReceived ? parseInt(cashReceived) - total : 0;
  const isValid = cashReceived && parseInt(cashReceived) >= total;
  
  const handleDenomination = (amount) => {
    setCashReceived(amount.toString());
  };
  
  const handleExact = () => {
    setCashReceived(total.toString());
  };
  
  const handleConfirm = () => {
    if (isValid) {
      onConfirm({
        cashReceived: parseInt(cashReceived),
        change: change,
      });
    }
  };

  // Reset cuando se abre el modal
  useEffect(() => {
    if (isOpen) {
      setCashReceived("");
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="💵 Pago en Efectivo" fullScreenMobile>
      <div className="space-y-5 p-2 sm:p-4">
        {/* Total a pagar */}
        <div className="bg-gradient-to-r from-pink-500 to-rose-500 rounded-2xl p-5 text-center text-white shadow-lg">
          <p className="text-sm opacity-90 mb-1">Total a pagar</p>
          <p className="text-4xl font-bold">${total.toLocaleString("es-CL")}</p>
        </div>

        {/* Input de efectivo recibido */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Efectivo recibido
          </label>
          <div className="relative">
            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-2xl font-bold text-gray-400">$</span>
            <input
              type="number"
              value={cashReceived}
              onChange={(e) => setCashReceived(e.target.value)}
              placeholder="0"
              inputMode="numeric"
              className="w-full pl-10 pr-4 py-4 text-3xl font-bold text-center border-2 border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-green-500 touch-target"
              autoFocus
            />
          </div>
        </div>

        {/* Botones de denominaciones rápidas */}
        <div>
          <p className="text-sm font-medium text-gray-600 mb-2">Billetes rápidos</p>
          <div className="grid grid-cols-3 gap-2">
            {denominations.map((amount) => (
              <button
                key={amount}
                type="button"
                onClick={() => handleDenomination(amount)}
                className={`py-3 px-2 rounded-xl font-semibold text-sm transition-all touch-target ${
                  parseInt(cashReceived) === amount
                    ? "bg-green-500 text-white shadow-md"
                    : "bg-gray-100 text-gray-700 active:bg-gray-200"
                }`}
              >
                ${amount.toLocaleString("es-CL")}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={handleExact}
            className={`w-full mt-2 py-3 rounded-xl font-semibold text-sm transition-all touch-target ${
              parseInt(cashReceived) === total
                ? "bg-blue-500 text-white shadow-md"
                : "bg-blue-100 text-blue-700 active:bg-blue-200"
            }`}
          >
            💯 Monto Exacto (${total.toLocaleString("es-CL")})
          </button>
        </div>

        {/* Vuelto calculado */}
        <div className={`rounded-2xl p-4 text-center transition-all ${
          !cashReceived 
            ? "bg-gray-100" 
            : change >= 0 
              ? "bg-green-100 border-2 border-green-400" 
              : "bg-red-100 border-2 border-red-400"
        }`}>
          <p className="text-sm font-medium text-gray-600 mb-1">
            {change >= 0 ? "🪙 Vuelto a entregar" : "⚠️ Falta dinero"}
          </p>
          <p className={`text-3xl font-bold ${
            !cashReceived 
              ? "text-gray-400" 
              : change >= 0 
                ? "text-green-600" 
                : "text-red-600"
          }`}>
            ${Math.abs(change).toLocaleString("es-CL")}
          </p>
        </div>

        {/* Botones de acción */}
        <div className="flex gap-3 pt-2 pb-safe">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 px-4 py-3 text-base font-medium text-gray-700 bg-gray-100 border border-gray-300 rounded-xl active:bg-gray-200 touch-target"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!isValid}
            className="flex-1 px-4 py-3 text-base font-medium text-white bg-green-600 rounded-xl shadow-sm active:bg-green-700 disabled:bg-gray-300 disabled:text-gray-500 touch-target flex items-center justify-center gap-2"
          >
            <CoinsIcon className="w-5 h-5" />
            Confirmar
          </button>
        </div>
      </div>
    </Modal>
  );
};

// Selector de Medio de Pago - Compacto
const PaymentMethodSelector = ({ selected, onChange }) => {
  const methods = [
    { id: "efectivo", label: "Efectivo", icon: BanknoteIcon, color: "green" },
    { id: "transferencia", label: "Transfer", icon: SmartphoneIcon, color: "blue" },
    { id: "tarjeta", label: "Tarjeta", icon: CreditCardIcon, color: "purple" },
  ];

  return (
    <div className="grid grid-cols-3 gap-1.5">
      {methods.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          onClick={() => onChange(id)}
          className={`p-1.5 sm:p-2 rounded-lg border transition-all flex flex-col items-center gap-0.5 touch-target active:scale-95 ${
            selected === id
              ? "border-green-500 bg-green-50 text-green-700"
              : "border-gray-200 text-gray-600 active:bg-gray-100"
          }`}
          style={{ minHeight: '40px' }}
        >
          <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
          <span className="text-[10px] sm:text-xs font-medium">{label}</span>
        </button>
      ))}
    </div>
  );
};

// Selector de producto para asignarle un código de barras escaneado
const AssignBarcodeModal = ({ isOpen, code, products, onClose, onPick }) => {
  const [term, setTerm] = useState("");
  useEffect(() => {
    if (isOpen) setTerm("");
  }, [isOpen]);
  if (!isOpen) return null;
  const list = products
    .filter((p) => p.active !== false && p.name?.toLowerCase().includes(term.toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Asignar código ${code || ""}`} size="md">
      <div className="space-y-3">
        <input
          type="text"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder="Buscar producto..."
          autoFocus
          autoComplete="off"
          className="w-full px-4 py-3 text-base border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-pink-400 touch-target"
        />
        <ul className="divide-y max-h-[50vh] overflow-y-auto">
          {list.length === 0 && <li className="py-4 text-center text-gray-500 text-sm">Sin resultados</li>}
          {list.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => onPick(p)}
                className="w-full flex justify-between items-center gap-2 px-2 py-3 text-left active:bg-pink-50 touch-target"
              >
                <span className="font-medium text-gray-800">{p.name}</span>
                {p.barcode && <span className="text-xs font-mono text-gray-400">🔖 {p.barcode}</span>}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  );
};

// Formulario de Venta
const SalesForm = ({ userId, products, masterProducts = [], onSaleComplete, app, appId, sessionId, eventId }) => {
  const { showToast } = useToast();
  const { settings } = useDeviceSettings();
  const db = getFirestore(app);
  const [cart, setCart] = useState({});
  const [isLoading, setIsLoading] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState("efectivo");
  const [notes, setNotes] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [isCartExpanded, setIsCartExpanded] = useState(false); // Para móvil
  const [showCashModal, setShowCashModal] = useState(false);
  const [flashId, setFlashId] = useState(null);
  const [unknownCode, setUnknownCode] = useState(null);
  const [showAssign, setShowAssign] = useState(false);
  const flashTimer = useRef(null);
  const unknownTimer = useRef(null);

  useEffect(
    () => () => {
      clearTimeout(flashTimer.current);
      clearTimeout(unknownTimer.current);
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

  // Función para iniciar el proceso de venta
  const initiateSubmitSale = () => {
    if (Object.keys(cart).length === 0) return;
    
    // Si es efectivo, mostrar modal de calculadora de vuelto
    if (paymentMethod === "efectivo") {
      setShowCashModal(true);
    } else {
      // Para otros métodos, procesar directamente
      handleSubmitSale(null);
    }
  };

  // Callback cuando se confirma pago en efectivo
  const handleCashPaymentConfirm = (data) => {
    setShowCashModal(false);
    handleSubmitSale(data);
  };

  const handleSubmitSale = async (cashData = null) => {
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

      showToast("¡Venta registrada con éxito!");
      onSaleComplete({ id: orderRef.id, ...orderData });
    } catch (error) {
      console.error("Error al registrar la venta:", error);
      showToast("Hubo un error al registrar la venta", "error");
    } finally {
      setIsLoading(false);
    }
  };

  const filteredProducts = useMemo(() => {
    if (!searchTerm) return products;
    return products.filter((p) =>
      p.name.toLowerCase().includes(searchTerm.toLowerCase())
    );
  }, [products, searchTerm]);

  const groupedProducts = useMemo(() => {
    if (filteredProducts.length === 0) return {};
    return filteredProducts.reduce((acc, product) => {
      const category = product.category || "Sin Categoría";
      if (!acc[category]) acc[category] = [];
      acc[category].push(product);
      return acc;
    }, {});
  }, [filteredProducts]);

  return (
    <div className="flex flex-col lg:flex-row h-[calc(100vh-180px)] sm:h-[75vh] overflow-hidden">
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

        {Object.keys(groupedProducts).sort().map((category) => (
          <div key={category}>
            <h3 className="font-bold text-primary-dark text-xs sm:text-sm sticky top-10 bg-white/95 backdrop-blur-sm py-1 z-[5]">
              {category}
            </h3>
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-1.5 sm:gap-2">
              {groupedProducts[category].map((product) => (
                <button
                  key={product.id}
                  onClick={() => addToCart(product)}
                  disabled={product.stock === 0}
                  className={`relative p-1.5 sm:p-2 text-center bg-white rounded-lg shadow-sm border focus:outline-none focus:border-secondary active:scale-95 active:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all flex flex-col justify-center items-center touch-manipulation ${flashId === product.id ? "ring-4 ring-green-400 border-green-400" : "border-gray-200"}`}
                >
                  {product.imageUrl ? (
                    <img
                      src={product.imageUrl}
                      alt={product.name}
                      className="w-10 h-10 sm:w-12 sm:h-12 object-contain mb-0.5"
                      onError={(e) => {
                        e.target.onerror = null;
                        e.target.src = "";
                        e.target.style.display = "none";
                      }}
                    />
                  ) : (
                    <div className="w-10 h-10 sm:w-12 sm:h-12 mb-0.5 flex items-center justify-center">
                      <ImageIcon className="w-5 h-5 sm:w-6 sm:h-6 text-gray-300" />
                    </div>
                  )}
                  <span className="font-medium text-[9px] sm:text-[10px] text-text-primary leading-tight line-clamp-2 w-full">
                    {product.name}
                  </span>
                  <span className="block text-[10px] sm:text-xs text-secondary font-bold">
                    ${product.price.toLocaleString("es-CL")}
                  </span>
                  <span
                    className={`absolute top-0.5 right-0.5 text-[8px] font-bold px-1 rounded-full ${
                      product.stock <= 5
                        ? "bg-red-100 text-red-600"
                        : "bg-green-100 text-green-600"
                    }`}
                  >
                    {product.stock}
                  </span>
                  {cart[product.id] && (
                    <span className="absolute top-0.5 left-0.5 bg-secondary text-white text-[8px] sm:text-[10px] font-bold w-4 h-4 sm:w-5 sm:h-5 rounded-full flex items-center justify-center">
                      {cart[product.id].quantity}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        ))}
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

          {/* Notas, método de pago y total */}
          <div className="border-t p-2 sm:p-3 space-y-2">
            {/* Notas */}
            <input
              type="text"
              placeholder="Notas..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              onClick={(e) => e.stopPropagation()}
              className="w-full px-3 py-2 text-xs sm:text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-pink-400 touch-target"
              autoComplete="off"
            />

            {/* Método de pago */}
            <div>
              <p className="text-[10px] sm:text-xs font-medium text-gray-600 mb-1">Método:</p>
              <PaymentMethodSelector
                selected={paymentMethod}
                onChange={setPaymentMethod}
              />
            </div>

            {/* Total y botón */}
            <div className="flex justify-between items-center">
              <span className="font-bold text-lg sm:text-xl text-text-primary">Total:</span>
              <span className="font-bold text-xl sm:text-2xl text-green-600">${total.toLocaleString("es-CL")}</span>
            </div>
            <button
              onClick={(e) => { e.stopPropagation(); initiateSubmitSale(); }}
              disabled={isLoading || Object.keys(cart).length === 0}
              className="w-full py-2.5 sm:py-3 text-white text-sm sm:text-base font-bold bg-green-600 rounded-lg shadow active:bg-green-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2 touch-target"
            >
              {isLoading ? "Procesando..." : <>Cobrar ${total.toLocaleString("es-CL")}</>}
            </button>
          </div>
        </div>
      </div>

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

// Página principal de ventas
export const SalesPage = ({ app, appId }) => {
  const { user } = useAuth();
  const { currentSession } = useCashSession();
  const { currentEvent, eventInventory, isEventActive } = useEvent();
  const db = getFirestore(app);

  const [masterProducts, setMasterProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaleModalOpen, setIsSaleModalOpen] = useState(false);
  const [completedOrder, setCompletedOrder] = useState(null);

  // Cargar productos - maestro o evento según corresponda
  useEffect(() => {
    // Cargar maestro siempre
    const productsQuery = query(
      collection(db, `artifacts/${appId}/public/data/products`)
    );
    const unsubscribeProducts = onSnapshot(productsQuery, (snapshot) => {
      setMasterProducts(snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() })));
    });

    const ordersQuery = query(
      collection(db, `artifacts/${appId}/public/data/orders`)
    );
    const unsubscribeOrders = onSnapshot(ordersQuery, (snapshot) => {
      const ordersData = snapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      }));
      ordersData.sort((a, b) => {
        const dateA = a.createdAt?.toDate?.() || new Date(0);
        const dateB = b.createdAt?.toDate?.() || new Date(0);
        return dateB - dateA;
      });
      setOrders(ordersData);
      setIsLoading(false);
    });

    return () => {
      unsubscribeProducts();
      unsubscribeOrders();
    };
  }, [db, appId]);

  // Determinar productos disponibles (evento o maestro)
  const availableProducts = useMemo(() => {
    // Si hay evento activo y tiene inventario, usar inventario del evento
    if (isEventActive && eventInventory.length > 0) {
      return eventInventory
        .filter((p) => p.stock > 0)
        .map((p) => (p.barcode ? p : { ...p, barcode: masterProducts.find((m) => m.id === p.productId)?.barcode }));
    }
    // De lo contrario, usar bodega
    return masterProducts
      .filter((p) => p.stock > 0)
      .map((p) => ({ ...p, productId: p.id, inventoryDocId: null }));
  }, [isEventActive, eventInventory, masterProducts]);

  // Filtrar órdenes de hoy
  const todayOrders = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return orders.filter((order) => {
      const orderDate = order.createdAt?.toDate?.() || new Date(0);
      return orderDate >= today;
    });
  }, [orders]);

  const dashboardStats = useMemo(() => {
    const totalRevenue = todayOrders.reduce((sum, order) => sum + (order.total || 0), 0);
    const totalOrders = todayOrders.length;

    // Top producto
    const productCounts = {};
    todayOrders.forEach((order) => {
      order.items?.forEach((item) => {
        productCounts[item.name] = (productCounts[item.name] || 0) + item.quantity;
      });
    });

    let bestSellingProduct = "N/A";
    let maxQuantity = 0;
    for (const [name, qty] of Object.entries(productCounts)) {
      if (qty > maxQuantity) {
        maxQuantity = qty;
        bestSellingProduct = name;
      }
    }

    // Por método de pago
    const byPayment = todayOrders.reduce(
      (acc, order) => {
        const method = order.paymentMethod || "efectivo";
        acc[method] = (acc[method] || 0) + (order.total || 0);
        return acc;
      },
      { efectivo: 0, transferencia: 0, tarjeta: 0 }
    );

    return { totalRevenue, totalOrders, bestSellingProduct, byPayment };
  }, [todayOrders]);

  const handleSaleComplete = (order) => {
    setCompletedOrder(order);
  };

  const handleNewSale = () => {
    setCompletedOrder(null);
  };

  const handleCloseSaleModal = () => {
    setIsSaleModalOpen(false);
    setCompletedOrder(null);
  };

  const paymentMethodLabels = {
    efectivo: "💵 Efectivo",
    transferencia: "📱 Transferencia",
    tarjeta: "💳 Tarjeta",
  };

  return (
    <div className="space-y-4 sm:space-y-6 pb-safe">
      {/* Modal de Venta - fullscreen en móvil */}
      <Modal
        isOpen={isSaleModalOpen}
        onClose={handleCloseSaleModal}
        title={completedOrder ? "Venta Completada" : "Terminal de Venta"}
        size={completedOrder ? "md" : "full"}
        fullScreenMobile={!completedOrder}
      >
        {completedOrder ? (
          <SaleConfirmation
            order={completedOrder}
            onClose={handleCloseSaleModal}
            onNewSale={handleNewSale}
          />
        ) : (
          <SalesForm
            userId={user?.uid}
            products={availableProducts}
            masterProducts={masterProducts}
            onSaleComplete={handleSaleComplete}
            app={app}
            appId={appId}
            sessionId={currentSession?.id}
            eventId={currentEvent?.id || null}
          />
        )}
      </Modal>

      {/* Header - Compacto en móvil */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 sm:gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-text-primary">
            Punto de Venta
          </h1>
          <p className="text-text-secondary text-sm sm:text-base hidden sm:block">
            {new Date().toLocaleDateString("es-CL", {
              weekday: "long",
              year: "numeric",
              month: "long",
              day: "numeric",
            })}
          </p>
          <p className="text-text-secondary text-sm sm:hidden">
            {new Date().toLocaleDateString("es-CL", {
              weekday: "short",
              day: "numeric",
              month: "short",
            })}
          </p>
        </div>
        <button
          onClick={() => setIsSaleModalOpen(true)}
          disabled={availableProducts.length === 0}
          className="w-full sm:w-auto flex items-center justify-center gap-2 px-4 py-3 sm:py-2.5 text-sm sm:text-base bg-green-600 rounded-lg sm:rounded-full shadow active:bg-green-700 active:scale-[0.98] transition-all font-bold disabled:opacity-50 disabled:cursor-not-allowed touch-target"
        >
          <PlusCircleIcon className="w-5 h-5 sm:w-6 sm:h-6" />
          <span>Nueva Venta</span>
        </button>
      </div>

      {/* Stats del día - Grid optimizado para móvil */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          title="Ventas Hoy"
          value={`$${dashboardStats.totalRevenue.toLocaleString("es-CL")}`}
          icon={DollarSignIcon}
          color="green"
        />
        <StatCard
          title="# Pedidos"
          value={dashboardStats.totalOrders}
          icon={ShoppingCartIcon}
          color="blue"
        />
        <StatCard
          title="Top Producto"
          value={dashboardStats.bestSellingProduct}
          icon={StarIcon}
          color="orange"
        />
        <div className="bg-white p-4 rounded-lg shadow-md">
          <p className="text-sm font-medium text-gray-500 mb-2">Por Método</p>
          <div className="space-y-1 text-sm">
            <div className="flex justify-between">
              <span>💵 Efectivo</span>
              <span className="font-bold">
                ${dashboardStats.byPayment.efectivo.toLocaleString("es-CL")}
              </span>
            </div>
            <div className="flex justify-between">
              <span>📱 Transferencia</span>
              <span className="font-bold">
                ${dashboardStats.byPayment.transferencia.toLocaleString("es-CL")}
              </span>
            </div>
            <div className="flex justify-between">
              <span>💳 Tarjeta</span>
              <span className="font-bold">
                ${dashboardStats.byPayment.tarjeta.toLocaleString("es-CL")}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Historial de ventas del día */}
      <div className="bg-white rounded-lg shadow-md overflow-hidden">
        <div className="px-6 py-4 bg-gray-50 border-b flex justify-between items-center">
          <h2 className="font-bold text-lg text-gray-800">
            Ventas de Hoy ({todayOrders.length})
          </h2>
        </div>
        
        {/* Contenido - Cards en móvil, Tabla en desktop */}
        {isLoading ? (
          <div className="p-6 text-center text-text-secondary">
            <svg className="animate-spin h-8 w-8 mx-auto mb-2 text-primary" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none"/>
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"/>
            </svg>
            Cargando ventas...
          </div>
        ) : todayOrders.length === 0 ? (
          <div className="p-8 text-center text-text-secondary">
            <ShoppingCartIcon className="w-12 h-12 mx-auto text-gray-300 mb-3" />
            <h3 className="text-lg font-medium">No hay ventas hoy</h3>
            <p className="mt-1">¡Realiza tu primera venta del día!</p>
          </div>
        ) : (
          <>
            {/* Vista móvil - Cards */}
            <div className="sm:hidden divide-y">
              {todayOrders.map((order) => (
                <div key={order.id} className="p-4 active:bg-gray-50">
                  <div className="flex justify-between items-start mb-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-primary text-sm">
                        #{order.orderNumber || order.id?.slice(-6).toUpperCase()}
                      </span>
                      <span className="text-xs text-gray-500">
                        {order.createdAt?.toDate?.().toLocaleTimeString("es-CL", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                    <span className="font-bold text-green-600">
                      ${order.total?.toLocaleString("es-CL")}
                    </span>
                  </div>
                  <div className="text-sm text-gray-600 mb-2">
                    {order.items?.map((item, idx) => (
                      <span key={idx}>
                        {idx > 0 && ", "}
                        {item.quantity}x {item.name}
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-gray-100">
                      {paymentMethodLabels[order.paymentMethod] || order.paymentMethod}
                    </span>
                    {order.notes && (
                      <span className="text-xs text-orange-600">📝 {order.notes}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Vista desktop - Tabla */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-left">
                  <tr>
                    <th className="px-4 lg:px-6 py-3 font-medium text-gray-500"># Pedido</th>
                    <th className="px-4 lg:px-6 py-3 font-medium text-gray-500">Productos</th>
                    <th className="px-4 lg:px-6 py-3 font-medium text-gray-500">Método</th>
                    <th className="px-4 lg:px-6 py-3 font-medium text-gray-500">Hora</th>
                    <th className="px-4 lg:px-6 py-3 font-medium text-gray-500 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {todayOrders.map((order, index) => (
                    <tr
                      key={order.id}
                      className={`border-t ${
                        index % 2 === 0 ? "bg-white" : "bg-gray-50/50"
                      }`}
                    >
                      <td className="px-4 lg:px-6 py-3 font-mono font-medium text-primary">
                        {order.orderNumber || order.id?.slice(-6).toUpperCase()}
                      </td>
                      <td className="px-4 lg:px-6 py-3">
                        <div className="max-w-xs">
                          {order.items?.map((item, idx) => (
                            <span key={idx} className="text-gray-600">
                              {idx > 0 && ", "}
                              {item.quantity}x {item.name}
                            </span>
                          ))}
                          {order.notes && (
                            <p className="text-xs text-orange-600 mt-1">
                              📝 {order.notes}
                            </p>
                          )}
                        </div>
                      </td>
                      <td className="px-4 lg:px-6 py-3">
                        <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-gray-100">
                          {paymentMethodLabels[order.paymentMethod] || order.paymentMethod}
                        </span>
                      </td>
                      <td className="px-4 lg:px-6 py-3 text-gray-500">
                        {order.createdAt?.toDate?.().toLocaleTimeString("es-CL", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td className="px-4 lg:px-6 py-3 font-bold text-right text-green-600">
                        ${order.total?.toLocaleString("es-CL")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
