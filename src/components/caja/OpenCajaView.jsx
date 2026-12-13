import React, { useState } from "react";
import { Button } from "../UI";
import { MoneyInput } from "../MoneyInput";
import { useCashSession } from "../../contexts/CashSessionContext";
import { useEvent } from "../../contexts/EventContext";
import { useToast } from "../../contexts/ToastContext";
import { SessionHistory } from "./SessionHistory";
import { UnlockIcon, AlertCircleIcon } from "../Icons";

const whenOf = (ts) =>
  ts?.toDate?.().toLocaleString("es-CL", { dateStyle: "short", timeStyle: "short" }) || "";

// Pantalla sin caja abierta en este dispositivo.
export const OpenCajaView = ({ app, appId, onCloseLegacy }) => {
  const { cajaLetter, openSession, lastInitialCash, legacyOpenSession } = useCashSession();
  const { currentEvent } = useEvent();
  const { showToast } = useToast();
  const [initialCash, setInitialCash] = useState(lastInitialCash);

  const handleOpen = (e) => {
    e.preventDefault();
    if (openSession(initialCash)) showToast(`Caja ${cajaLetter} abierta`);
  };

  return (
    <div className="space-y-5 max-w-lg mx-auto">
      {legacyOpenSession && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 flex items-start gap-3 text-sm" role="alert">
          <AlertCircleIcon className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className="font-medium text-amber-900">Hay una caja antigua abierta</p>
            <p className="text-amber-800">
              Abierta {whenOf(legacyOpenSession.openedAt)} por {legacyOpenSession.openedBy || "otro usuario"}. Ciérrala para que no quede pendiente.
            </p>
            <Button type="button" variant="outline" onClick={onCloseLegacy} className="mt-2 min-h-[44px] touch-target bg-white">
              Cerrarla
            </Button>
          </div>
        </div>
      )}

      <form onSubmit={handleOpen} className="bg-white rounded-2xl shadow-md p-5 space-y-5">
        <div className="text-center">
          <div className="bg-pink-100 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-3">
            <UnlockIcon className="w-8 h-8 text-pink-600" />
          </div>
          <h2 className="text-2xl font-bold text-gray-800">Caja {cajaLetter}</h2>
          <p className={`text-sm mt-1 ${currentEvent ? "text-gray-600" : "text-amber-700"}`}>
            {currentEvent ? `Evento: ${currentEvent.name}` : "Sin evento"}
          </p>
        </div>

        <MoneyInput label="Fondo inicial (efectivo)" value={initialCash} onChange={setInitialCash} />

        <Button type="submit" variant="success" size="lg" icon={UnlockIcon} className="w-full min-h-[56px] touch-target text-lg">
          Abrir caja
        </Button>
      </form>

      <SessionHistory app={app} appId={appId} />
    </div>
  );
};
