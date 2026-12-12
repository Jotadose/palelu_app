// Detección de lector de código de barras (teclado HID): escribe los caracteres
// con muy poco tiempo entre sí y termina con Enter. Un humano teclea mucho más lento.

export const SCAN_MAX_GAP_MS = 50;
export const SCAN_MIN_LENGTH = 4;

// push(key, time) devuelve { scan: true, code } cuando llega el Enter de un escaneo
// válido; en cualquier otro caso { scan: false }.
//  - key: valor de KeyboardEvent.key ("7", "a", "Enter", "Shift", ...)
//  - time: marca de tiempo en ms (event.timeStamp / Date.now())
export const createScanBuffer = ({ maxGap = SCAN_MAX_GAP_MS, minLength = SCAN_MIN_LENGTH } = {}) => {
  let chars = "";
  let last = 0;

  const reset = () => {
    chars = "";
    last = 0;
  };

  return {
    push(key, time) {
      if (key === "Enter") {
        const fast = chars.length > 0 && time - last <= maxGap;
        const code = chars;
        reset();
        return fast && code.length >= minLength ? { scan: true, code } : { scan: false };
      }
      // Teclas no imprimibles (Shift, Tab, flechas...) no cortan ni suman.
      if (typeof key !== "string" || key.length !== 1) return { scan: false };
      if (chars && time - last > maxGap) chars = ""; // tecleo lento: empieza de nuevo
      chars += key;
      last = time;
      return { scan: false };
    },
    reset,
    get length() {
      return chars.length;
    },
  };
};
