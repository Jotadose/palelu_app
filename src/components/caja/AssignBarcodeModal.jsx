import React, { useState, useEffect } from "react";
import { Modal } from "../UI";

// Selector de producto para asignarle un código de barras escaneado
export const AssignBarcodeModal = ({ isOpen, code, products, onClose, onPick }) => {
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
