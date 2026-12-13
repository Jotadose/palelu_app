import React, { useMemo, useState } from "react";
import { Modal, Button } from "../UI";
import { MoneyInput } from "../MoneyInput";
import { sessionTotals, sessionClosing, diffTone } from "../../lib/cashMath";
import { formatMoney } from "../../lib/finance";
import { LockIcon } from "../Icons";

const CloseForm = ({ target, onClose, onConfirm }) => {
  const { session, orders, movements } = target;
  const totals = useMemo(() => sessionTotals(orders, movements), [orders, movements]);
  const [cash, setCash] = useState(0);
  const [notes, setNotes] = useState("");
  const [confirming, setConfirming] = useState(false);
  const closing = sessionClosing({ initialCash: session.initialCash, totals, countedCash: cash });
  const tone = diffTone(closing.difference.cash);

  const handleClose = () => {
    onConfirm({ count: { mode: "total", cash }, notes }, target);
    onClose();
  };

  return (
    <div className="space-y-4">
      <div className="bg-gray-50 rounded-xl p-3 text-sm space-y-1">
        <div className="flex justify-between"><span>Ventas</span><b>{formatMoney(totals.ventas)}</b></div>
        <div className="flex justify-between"><span>Efectivo esperado</span><b>{formatMoney(closing.expected.cash)}</b></div>
      </div>
      <MoneyInput label="Efectivo contado" value={cash} onChange={setCash} />
      <div className={`rounded-xl border-2 p-3 flex justify-between ${tone.bg} ${tone.border}`}>
        <span className={`font-medium ${tone.text}`}>{tone.label}</span>
        <span className={`font-bold ${tone.text}`}>{formatMoney(closing.difference.cash)}</span>
      </div>
      <label className="block">
        <span className="block text-sm font-medium text-gray-700 mb-1">Notas (opcional)</span>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          className="w-full px-3 py-3 text-base border-2 border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-pink-500"
        />
      </label>
      {confirming ? (
        <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-xl p-3 text-sm" role="alert">
          <span className="flex-1 text-red-800">¿Cerrar la caja? No se puede deshacer.</span>
          <button type="button" onClick={handleClose} className="px-3 py-2 rounded-lg bg-red-600 text-white font-medium touch-target">Sí, cerrar</button>
          <button type="button" onClick={() => setConfirming(false)} className="px-3 py-2 rounded-lg bg-white border border-gray-300 text-gray-700 touch-target">No</button>
        </div>
      ) : (
        <div className="flex gap-3 pb-safe">
          <Button type="button" variant="outline" onClick={onClose} className="flex-1 py-3 touch-target">Cancelar</Button>
          <Button type="button" variant="danger" icon={LockIcon} onClick={() => setConfirming(true)} className="flex-1 py-3 touch-target">
            Cerrar caja
          </Button>
        </div>
      )}
    </div>
  );
};

// target: { session, orders, movements } de la caja que se cierra (o null = cerrado).
export const CloseCajaModal = ({ target, onClose, onConfirm }) => {
  if (!target) return null;
  return (
    <Modal isOpen onClose={onClose} title={`Cerrar caja ${target.session.cajaLetter || ""}`.trim()} size="lg" fullScreenMobile>
      <CloseForm target={target} onClose={onClose} onConfirm={onConfirm} />
    </Modal>
  );
};
