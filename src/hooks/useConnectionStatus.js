import { useEffect, useState } from "react";
import { getFirestore, collection, query, where, onSnapshot, Timestamp } from "firebase/firestore";
import { ordersPath } from "../lib/stockOps";

const readOnline = () => {
  try {
    return typeof navigator === "undefined" ? true : navigator.onLine !== false;
  } catch {
    return true;
  }
};

// Estado de conexión + cantidad de ventas de hoy que aún no se suben al servidor.
// Devuelve { online, pending, syncing }.
export const useConnectionStatus = (app, appId, enabled = true) => {
  const [online, setOnline] = useState(readOnline);
  const [pending, setPending] = useState(0);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  useEffect(() => {
    if (!enabled || !app || !appId) return;
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const q = query(
      collection(getFirestore(app), ordersPath(appId)),
      where("createdAt", ">=", Timestamp.fromDate(start))
    );
    const unsubscribe = onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snapshot) => {
        setPending(snapshot.docs.filter((d) => d.metadata.hasPendingWrites).length);
      },
      (error) => console.error("Error escuchando ventas pendientes:", error)
    );
    return () => unsubscribe();
  }, [app, appId, enabled]);

  return { online, pending, syncing: online && pending > 0 };
};
