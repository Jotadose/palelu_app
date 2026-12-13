import React, { useState } from "react";
import { useCashSession } from "../contexts/CashSessionContext";
import { useToast } from "../contexts/ToastContext";
import { OpenCajaView } from "../components/caja/OpenCajaView";
import { CajaTerminal } from "../components/caja/CajaTerminal";
import { CloseCajaModal } from "../components/caja/CloseCajaModal";

// Módulo único de Caja: abrir -> vender -> gastos -> cerrar y cuadrar.
export const CajaPage = ({ app, appId }) => {
  const { currentSession, legacyOpenSession, isLoading, fetchSessionData, closeSession } = useCashSession();
  const { showToast } = useToast();
  // Caja que se está cerrando: vive aquí (no en la terminal) porque al cerrar la
  // sesión la terminal se desmonta.
  const [closeTarget, setCloseTarget] = useState(null);

  const closeLegacy = async () => {
    try {
      const data = await fetchSessionData(legacyOpenSession);
      setCloseTarget({ session: legacyOpenSession, ...data });
    } catch (error) {
      console.error("Error cargando la caja antigua:", error);
      showToast("No se pudo cargar la caja antigua. Revisa tu conexión.", "error");
    }
  };

  const confirmClose = (payload, target) => {
    const closed = closeSession(payload, target);
    showToast(closed.cajaLetter ? `Caja ${closed.cajaLetter} cerrada` : "Caja cerrada");
    return closed;
  };

  if (isLoading) {
    return <p className="text-center text-gray-500 py-16">Cargando estado de caja...</p>;
  }

  return (
    <>
      {currentSession ? (
        <CajaTerminal app={app} appId={appId} onRequestClose={setCloseTarget} />
      ) : (
        <OpenCajaView app={app} appId={appId} onCloseLegacy={closeLegacy} />
      )}
      <CloseCajaModal target={closeTarget} onClose={() => setCloseTarget(null)} onConfirm={confirmClose} />
    </>
  );
};
