import React from "react";
import { Button } from "../UI";
import { useDeviceSettings } from "../../hooks/useDeviceSettings";
import { printTicket } from "../../lib/printTicket";
import { CheckCircleIcon, PlusCircleIcon, PrinterIcon } from "../Icons";

// Componente de Ticket/Confirmación de Venta
export const SaleConfirmation = ({ order, onClose, onNewSale }) => {
  const { settings } = useDeviceSettings();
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

      {settings.printEnabled && (
        <Button
          variant="outline"
          onClick={() => printTicket(order, settings)}
          icon={PrinterIcon}
          className="w-full py-3 touch-target"
        >
          Imprimir comanda
        </Button>
      )}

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
