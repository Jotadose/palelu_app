import React from "react";
import { useToast } from "../../contexts/ToastContext";
import { sessionView, sessionSummaryText, diffTone } from "../../lib/cashMath";
import { copyText } from "../../lib/clipboard";
import { formatMoney } from "../../lib/finance";
import { CopyIcon } from "../Icons";

const Row = ({ label, value, tone = "text-gray-800", strong = false }) => (
  <div className={`flex justify-between gap-2 ${strong ? "font-bold" : ""}`}>
    <span className="text-gray-600">{label}</span>
    <span className={tone}>{value}</span>
  </div>
);

const Diff = ({ label, value }) => {
  const tone = diffTone(value);
  return (
    <div className={`rounded-xl border-2 p-3 flex justify-between items-center ${tone.bg} ${tone.border}`}>
      <span className={`font-medium ${tone.text}`}>
        {label}: {tone.label}
      </span>
      <span className={`font-bold text-lg ${tone.text}`}>{value === null ? "—" : `${value > 0 ? "+" : ""}${formatMoney(value)}`}</span>
    </div>
  );
};

const whenOf = (s) =>
  (s.closedAt || s.openedAt)?.toDate?.().toLocaleString("es-CL", { dateStyle: "short", timeStyle: "short" }) || "";

// Resumen de solo lectura de una caja cerrada (tras cerrar y desde el historial).
export const SessionSummary = ({ session }) => {
  const { showToast } = useToast();
  const v = sessionView(session);
  const t = v.totals;

  const handleCopy = async () => {
    if (await copyText(sessionSummaryText(session, { when: whenOf(session) }))) showToast("Resumen copiado");
    else showToast("No se pudo copiar el resumen", "error");
  };

  return (
    <div className="space-y-4">
      <div className="bg-gradient-to-r from-pink-500 to-rose-500 rounded-xl p-4 text-white">
        <h3 className="font-bold text-lg">Caja {session.cajaLetter || "(antigua)"}</h3>
        <p className="text-sm opacity-90">{session.eventName || "Sin evento"}</p>
        <p className="text-xs opacity-80">{whenOf(session)}</p>
      </div>

      <div className="bg-gray-50 rounded-xl p-3 text-sm space-y-1.5">
        <Row label="Fondo inicial" value={formatMoney(v.initialCash)} />
        <Row label="💵 Ventas en efectivo" value={formatMoney(t.efectivo)} />
        <Row label="💳 Ventas con tarjeta" value={formatMoney(t.tarjeta)} />
        <Row label="📱 Ventas por transferencia" value={formatMoney(t.transferencia)} />
        <Row label="Ventas totales" value={formatMoney(t.ventas)} tone="text-green-600" strong />
        <Row label="Gastos" value={formatMoney(t.gastos)} tone={t.gastos ? "text-red-600" : "text-gray-800"} />
        <Row label="Retiros" value={formatMoney(t.retiros)} tone={t.retiros ? "text-red-600" : "text-gray-800"} />
        {t.ingresos > 0 && <Row label="Ingresos" value={formatMoney(t.ingresos)} />}
      </div>

      <div className="bg-blue-50 rounded-xl p-3 text-sm space-y-1.5">
        <Row label="Efectivo esperado" value={formatMoney(v.expectedCash)} />
        {v.countedCash !== null && <Row label="Efectivo contado" value={formatMoney(v.countedCash)} strong />}
        {session.count?.mode === "billetes" && <p className="text-xs text-blue-700">Contado por billetes</p>}
      </div>
      <Diff label="Efectivo" value={v.diffCash} />

      {v.hasMachines && (
        <>
          <div className="bg-purple-50 rounded-xl p-3 text-sm space-y-1.5">
            <Row label="Cierre del Point" value={formatMoney(v.declaredMachines)} strong />
            <Row label="Registrado en la app" value={formatMoney(v.registeredMachines)} />
          </div>
          <Diff label="Máquinas" value={v.diffCard} />
        </>
      )}

      {session.notes && <p className="text-sm text-gray-700 bg-white border rounded-xl p-3">📝 {session.notes}</p>}

      <button
        type="button"
        onClick={handleCopy}
        className="w-full flex items-center justify-center gap-2 px-4 py-3 text-base font-medium text-pink-700 bg-pink-50 border border-pink-200 rounded-xl active:bg-pink-100 touch-target"
      >
        <CopyIcon className="w-5 h-5" /> Copiar resumen
      </button>
    </div>
  );
};
