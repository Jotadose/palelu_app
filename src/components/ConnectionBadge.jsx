import React from "react";
import { useConnectionStatus } from "../hooks/useConnectionStatus";

// Indicador de conexión para el header: verde / ámbar sin conexión / sincronizando.
export const ConnectionBadge = ({ app, appId, enabled = true }) => {
  const { online, pending, syncing } = useConnectionStatus(app, appId, enabled);

  let dot = "bg-green-400";
  let label = "En línea";
  if (!online) {
    dot = "bg-amber-400 animate-pulse";
    label =
      pending > 0
        ? `Sin conexión · ${pending} ${pending === 1 ? "venta" : "ventas"} por subir`
        : "Sin conexión";
  } else if (syncing) {
    dot = "bg-amber-300 animate-pulse";
    label = "Sincronizando…";
  }

  return (
    <div
      className="flex items-center gap-1.5 bg-white/20 px-2.5 py-1 rounded-full text-xs font-medium"
      role="status"
      aria-live="polite"
    >
      <span className={`w-2.5 h-2.5 rounded-full ${dot}`}></span>
      <span className={online && !syncing ? "hidden sm:inline" : ""}>{label}</span>
    </div>
  );
};
