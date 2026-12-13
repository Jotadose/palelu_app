import React, { createContext, useContext, useState, useEffect, useMemo, useRef } from "react";
import {
  getFirestore,
  collection,
  query,
  where,
  onSnapshot,
  getDocs,
  setDoc,
  updateDoc,
  doc,
  Timestamp,
} from "firebase/firestore";
import { useAuth } from "./AuthContext";
import { useEvent } from "./EventContext";
import { useToast } from "./ToastContext";
import { useDeviceSettings } from "../hooks/useDeviceSettings";
import { clean, dataPath } from "../lib/stockOps";
import { getDeviceId, loadLastInitialCash, saveLastInitialCash } from "../lib/deviceId";
import { sessionTotals, expectedCash as calcExpectedCash, sessionClosing } from "../lib/cashMath";

const CashSessionContext = createContext();

export const useCashSession = () => {
  const context = useContext(CashSessionContext);
  if (!context) {
    throw new Error("useCashSession debe usarse dentro de CashSessionProvider");
  }
  return context;
};

const toMillis = (ts) => ts?.toDate?.().getTime() || 0;
// Sin orderBy en las consultas (evita índices): se ordena en el cliente, lo más nuevo primero.
// Un documento recién escrito sin conexión aún no tiene hora de servidor: va primero.
const sortKey = (ts) => toMillis(ts) || Number.MAX_SAFE_INTEGER;
const newestFirst = (a, b) => sortKey(b.createdAt) - sortKey(a.createdAt);

const NO_ORDERS = [];

// Una sesión de caja por dispositivo, ligada al evento abierto al momento de abrirla.
// Todas las escrituras son "dispara y sigue": quedan en la caché local y suben solas
// cuando vuelve la conexión (no se espera al servidor).
export const CashSessionProvider = ({ children, app, appId, userId }) => {
  const { user } = useAuth();
  const { currentEvent } = useEvent();
  const { showToast } = useToast();
  const { settings } = useDeviceSettings();

  const [openSessions, setOpenSessions] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [sessionOrders, setSessionOrders] = useState(NO_ORDERS);
  const [sessionMovements, setSessionMovements] = useState(NO_ORDERS);
  const [lastInitialCash, setLastInitialCash] = useState(() => loadLastInitialCash());
  const opening = useRef(false);

  const db = useMemo(() => getFirestore(app), [app]);
  const deviceId = useMemo(() => getDeviceId(), []);
  const base = dataPath(appId);
  const sessionsPath = `${base}/cash_sessions`;
  const ordersPath = `${base}/orders`;
  const movementsPath = `${base}/cash_movements`;
  const who = user?.email || "unknown";

  // Sesiones abiertas (una sola consulta de un campo: sin índice). De ahí salen la de
  // este dispositivo y, aparte, la "antigua" global (sin deviceId) para ofrecer cerrarla.
  useEffect(() => {
    if (!userId) return;
    const q = query(collection(db, sessionsPath), where("status", "==", "open"));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        setOpenSessions(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
        setIsLoading(false);
      },
      (error) => {
        console.error("Error escuchando sesiones de caja:", error);
        setOpenSessions([]);
        setIsLoading(false);
      }
    );
    return () => unsubscribe();
  }, [db, sessionsPath, userId]);

  const currentSession = useMemo(
    () =>
      openSessions
        .filter((s) => s.deviceId === deviceId)
        .sort((a, b) => sortKey(b.openedAt) - sortKey(a.openedAt))[0] || null,
    [openSessions, deviceId]
  );
  const legacyOpenSession = useMemo(() => openSessions.find((s) => !s.deviceId) || null, [openSessions]);
  const sessionId = currentSession?.id || null;

  // Ventas y movimientos de la sesión de este dispositivo
  useEffect(() => {
    if (!userId || !sessionId) {
      setSessionOrders(NO_ORDERS);
      return;
    }
    const q = query(collection(db, ordersPath), where("sessionId", "==", sessionId));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => setSessionOrders(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })).sort(newestFirst)),
      (error) => {
        console.error("Error escuchando ventas de la caja:", error);
        setSessionOrders(NO_ORDERS);
      }
    );
    return () => unsubscribe();
  }, [db, ordersPath, userId, sessionId]);

  useEffect(() => {
    if (!userId || !sessionId) {
      setSessionMovements(NO_ORDERS);
      return;
    }
    const q = query(collection(db, movementsPath), where("sessionId", "==", sessionId));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => setSessionMovements(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })).sort(newestFirst)),
      (error) => {
        console.error("Error escuchando movimientos de la caja:", error);
        setSessionMovements(NO_ORDERS);
      }
    );
    return () => unsubscribe();
  }, [db, movementsPath, userId, sessionId]);

  const totals = useMemo(() => sessionTotals(sessionOrders, sessionMovements), [sessionOrders, sessionMovements]);
  const expectedCash = useMemo(
    () => (currentSession ? calcExpectedCash(currentSession.initialCash, totals) : 0),
    [currentSession, totals]
  );

  const fireAndForget = (promise, message) =>
    promise.catch((error) => {
      console.error(message, error);
      showToast(`${message} Revisa tus permisos o conexión.`, "error");
    });

  // Abre la caja de este dispositivo (id generado en el cliente, sin esperar al servidor).
  const openSession = (initialCash) => {
    if (currentSession || opening.current) return null;
    opening.current = true;
    const ref = doc(collection(db, sessionsPath));
    const data = clean({
      deviceId,
      cajaLetter: settings.cajaLetter,
      eventId: currentEvent?.id || null,
      eventName: currentEvent?.name || null,
      openedAt: Timestamp.now(),
      openedBy: who,
      openedByUid: userId || null,
      initialCash: Math.max(0, Math.round(Number(initialCash) || 0)),
      status: "open",
    });
    fireAndForget(setDoc(ref, data), "No se pudo sincronizar la apertura de caja.");
    saveLastInitialCash(data.initialCash);
    setLastInitialCash(data.initialCash);
    // Libera el seguro cuando la sesión ya aparece en el listener (o al rato, por si falla)
    setTimeout(() => {
      opening.current = false;
    }, 3000);
    return { id: ref.id, ...data };
  };

  // Gasto, retiro (efectivo a resguardo) o ingreso de efectivo.
  const addMovement = (type, amount, description, category) => {
    if (!currentSession) return null;
    const ref = doc(collection(db, movementsPath));
    const data = clean({
      sessionId: currentSession.id,
      eventId: currentSession.eventId || null,
      cajaLetter: currentSession.cajaLetter || settings.cajaLetter,
      type,
      amount: Math.round(Number(amount) || 0),
      description: description || "",
      category: category || "",
      addedBy: who,
      addedByUid: userId || null,
      createdAt: Timestamp.now(),
    });
    fireAndForget(setDoc(ref, data), "No se pudo sincronizar un movimiento de caja.");
    return { id: ref.id, ...data };
  };

  // Ventas y movimientos de una sesión cualquiera (p. ej. una caja antigua que se va a cerrar).
  const fetchSessionData = async (session) => {
    const [o, m] = await Promise.all([
      getDocs(query(collection(db, ordersPath), where("sessionId", "==", session.id))),
      getDocs(query(collection(db, movementsPath), where("sessionId", "==", session.id))),
    ]);
    return {
      orders: o.docs.map((d) => ({ id: d.id, ...d.data() })),
      movements: m.docs.map((d) => ({ id: d.id, ...d.data() })),
    };
  };

  // Cierra la caja. Por defecto la de este dispositivo; para una caja antigua se pasa
  // { session, orders, movements }. count = { mode, denominations?, cash }.
  // Devuelve de inmediato la sesión cerrada (como quedará) sin esperar al servidor.
  const closeSession = ({ count, declaredMachines = null, notes = "" }, target) => {
    const session = target?.session || currentSession;
    if (!session) throw new Error("No hay caja abierta");
    const sTotals = target ? sessionTotals(target.orders, target.movements) : totals;
    const cash = Math.max(0, Math.round(Number(count?.cash) || 0));
    const closing = sessionClosing({
      initialCash: session.initialCash,
      totals: sTotals,
      countedCash: cash,
      declaredMachines,
    });
    const hasDeclared = declaredMachines !== null && declaredMachines !== undefined;
    const patch = clean({
      status: "closed",
      closedAt: Timestamp.now(),
      closedBy: who,
      closedByUid: userId || null,
      count: clean({
        mode: count?.mode === "billetes" ? "billetes" : "total",
        denominations: count?.mode === "billetes" ? count.denominations : undefined,
        cash,
      }),
      machines: {
        declared: hasDeclared ? Math.round(Number(declaredMachines) || 0) : null,
        registered: sTotals.tarjeta,
      },
      expected: closing.expected,
      difference: closing.difference,
      totals: sTotals,
      notes: String(notes || "").trim(),
    });
    fireAndForget(updateDoc(doc(db, sessionsPath, session.id), patch), "No se pudo sincronizar el cierre de caja.");
    return { ...session, ...patch };
  };

  const value = {
    deviceId,
    cajaLetter: settings.cajaLetter,
    currentSession,
    legacyOpenSession,
    isLoading,
    isSessionOpen: !!currentSession,
    sessionOrders,
    sessionMovements,
    totals,
    expectedCash,
    lastInitialCash,
    openSession,
    addMovement,
    closeSession,
    fetchSessionData,
  };

  return <CashSessionContext.Provider value={value}>{children}</CashSessionContext.Provider>;
};
