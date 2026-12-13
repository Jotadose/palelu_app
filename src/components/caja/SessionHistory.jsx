import React, { useEffect, useState } from "react";
import { getFirestore, collection, query, orderBy, limit, onSnapshot } from "firebase/firestore";
import { Modal } from "../UI";
import { SessionSummary } from "./SessionSummary";
import { diffTone, sessionCashDiff, sessionSales } from "../../lib/cashMath";
import { formatMoney } from "../../lib/finance";

const dateOf = (s) =>
  (s.closedAt || s.openedAt)?.toDate?.().toLocaleString("es-CL", { dateStyle: "short", timeStyle: "short" }) || "";

// "Cierres anteriores": últimas 20 cajas cerradas de cualquier dispositivo.
export const SessionHistory = ({ app, appId }) => {
  const [sessions, setSessions] = useState([]);
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    const db = getFirestore(app);
    // Un solo orderBy (sin índice compuesto); lo cerrado se filtra en el cliente.
    const q = query(collection(db, `artifacts/${appId}/public/data/cash_sessions`), orderBy("openedAt", "desc"), limit(40));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) =>
        setSessions(
          snapshot.docs
            .map((d) => ({ id: d.id, ...d.data() }))
            .filter((s) => s.status === "closed")
            .slice(0, 20)
        ),
      (error) => console.error("Error escuchando historial de cajas:", error)
    );
    return () => unsubscribe();
  }, [app, appId]);

  if (sessions.length === 0) return null;

  return (
    <section className="space-y-2">
      <h3 className="font-bold text-gray-800">Cierres anteriores</h3>
      <ul className="bg-white rounded-xl shadow-sm divide-y overflow-hidden">
        {sessions.map((s) => {
          const diff = sessionCashDiff(s);
          const tone = diffTone(diff);
          return (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => setSelected(s)}
                className="w-full flex items-center gap-3 px-3 py-2 text-left active:bg-pink-50 min-h-[56px] touch-target"
              >
                <span className="w-9 h-9 shrink-0 rounded-full bg-pink-100 text-pink-700 font-bold flex items-center justify-center">
                  {s.cajaLetter || "–"}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block font-medium text-gray-800 truncate">{s.eventName || "Sin evento"}</span>
                  <span className="block text-xs text-gray-500">
                    {dateOf(s)} · ventas {formatMoney(sessionSales(s))}
                  </span>
                </span>
                <span className={`text-sm font-bold whitespace-nowrap ${tone.text}`}>
                  {diff === null ? "—" : diff === 0 ? "Cuadra" : `${diff > 0 ? "+" : ""}${formatMoney(diff)}`}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {selected && (
        <Modal isOpen onClose={() => setSelected(null)} title={`Caja ${selected.cajaLetter || ""}`.trim()} size="md" fullScreenMobile>
          <SessionSummary session={selected} />
        </Modal>
      )}
    </section>
  );
};
