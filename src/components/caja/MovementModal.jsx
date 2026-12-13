import React, { useState } from "react";
import { Modal, Button } from "../UI";
import { MoneyInput } from "../MoneyInput";
import { MinusCircleIcon } from "../Icons";

const TYPES = [
  { id: "expense", label: "Gasto", help: "Compra o pago hecho con el efectivo de la caja", defaultText: "" },
  { id: "retiro", label: "Retiro", help: "Efectivo que sacas de la caja para resguardarlo", defaultText: "Retiro a resguardo" },
  { id: "ingreso", label: "Ingreso", help: "Efectivo que pones en la caja", defaultText: "Ingreso de efectivo" },
];

const CATEGORIES = ["Insumos", "Hielo", "Pan/Ingredientes", "Transporte", "Propinas", "Otros"];

const MovementForm = ({ onClose, onSave }) => {
  const [type, setType] = useState("expense");
  const [amount, setAmount] = useState(0);
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("Insumos");
  const current = TYPES.find((t) => t.id === type);
  const needsDescription = type === "expense";
  const valid = amount > 0 && (!needsDescription || description.trim());

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!valid) return;
    onSave(type, amount, description.trim() || current.defaultText, type === "expense" ? category : current.label);
    onClose();
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 p-1 sm:p-2">
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Tipo de movimiento">
        {TYPES.map((t) => (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={type === t.id}
            onClick={() => setType(t.id)}
            className={`min-h-[44px] rounded-xl font-bold text-base border-2 touch-target ${
              type === t.id ? "bg-pink-600 border-pink-600 text-white" : "bg-white border-gray-300 text-gray-700 active:bg-gray-100"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <p className="text-sm text-gray-500">{current.help}</p>

      <MoneyInput label="Monto" value={amount} onChange={setAmount} />

      {type === "expense" && (
        <label className="block">
          <span className="block text-sm font-medium text-gray-700 mb-1">Categoría</span>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full px-3 py-3 text-base border-2 border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-pink-500 touch-target"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
      )}

      <label className="block">
        <span className="block text-sm font-medium text-gray-700 mb-1">
          Descripción{needsDescription ? "" : " (opcional)"}
        </span>
        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={needsDescription ? "Ej: hielo, pan..." : current.defaultText}
          autoComplete="off"
          className="w-full px-3 py-3 text-base border-2 border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-pink-500 touch-target"
        />
      </label>

      <div className="flex gap-3 pt-2 pb-safe">
        <Button type="button" variant="outline" onClick={onClose} className="flex-1 py-3 touch-target">
          Cancelar
        </Button>
        <Button type="submit" variant="primary" icon={MinusCircleIcon} disabled={!valid} className="flex-1 py-3 touch-target">
          Registrar
        </Button>
      </div>
    </form>
  );
};

// Gasto / retiro / ingreso de efectivo. El formulario se monta de nuevo en cada apertura.
export const MovementModal = ({ isOpen, onClose, onSave }) => {
  if (!isOpen) return null;
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Movimiento de efectivo" size="md">
      <MovementForm onClose={onClose} onSave={onSave} />
    </Modal>
  );
};
