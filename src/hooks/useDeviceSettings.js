import { useCallback, useSyncExternalStore } from "react";
import { loadSettings, saveSettings, sanitizeSettings } from "../lib/deviceSettings";

// Estado compartido a nivel de módulo: todos los componentes ven el mismo valor.
let current = null;
const listeners = new Set();

const getSnapshot = () => {
  if (!current) current = loadSettings();
  return current;
};

const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

const update = (partial) => {
  current = sanitizeSettings({ ...getSnapshot(), ...partial });
  saveSettings(current);
  listeners.forEach((fn) => fn());
};

export const useDeviceSettings = () => {
  const settings = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const stableUpdate = useCallback(update, []);
  return { settings, update: stableUpdate };
};
