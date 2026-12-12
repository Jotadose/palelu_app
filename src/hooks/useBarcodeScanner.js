import { useEffect, useRef } from "react";
import { createScanBuffer } from "../lib/scanBuffer";

const isTypingTarget = (el) => {
  if (!el || !el.tagName) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable === true;
};

// Escucha el teclado en toda la ventana mientras `enabled`. Llama onScan(code) cuando
// detecta un escaneo. Ignora si el foco está en un campo de texto, salvo que ese campo
// tenga el atributo data-scan-input (el buscador de la caja).
export const useBarcodeScanner = (onScan, enabled = true) => {
  const handlerRef = useRef(onScan);
  useEffect(() => {
    handlerRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    if (!enabled) return;
    const buffer = createScanBuffer();

    const onKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const target = e.target;
      if (isTypingTarget(target) && !target.hasAttribute("data-scan-input")) {
        buffer.reset();
        return;
      }
      const result = buffer.push(e.key, e.timeStamp);
      if (result.scan) {
        // Evita que el Enter del lector "presione" el botón que tenga el foco.
        e.preventDefault();
        e.stopPropagation();
        handlerRef.current?.(result.code);
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [enabled]);
};
