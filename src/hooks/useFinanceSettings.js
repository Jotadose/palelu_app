import { useCallback, useEffect, useMemo, useState } from "react";
import { doc, getFirestore, onSnapshot, setDoc } from "firebase/firestore";
import { dataPath } from "../lib/stockOps";
import { FINANCE_DEFAULTS } from "../lib/finance";

// Configuración compartida del informe financiero:
// artifacts/{appId}/public/data/settings/finance
export const useFinanceSettings = (app, appId) => {
  const db = useMemo(() => getFirestore(app), [app]);
  const path = `${dataPath(appId)}/settings`;
  const [stored, setStored] = useState(null);

  useEffect(() => {
    const unsubscribe = onSnapshot(
      doc(db, path, "finance"),
      (snap) => setStored(snap.exists() ? snap.data() : null),
      (error) => console.error("Error escuchando configuración financiera:", error)
    );
    return () => unsubscribe();
  }, [db, path]);

  const settings = useMemo(() => ({ ...FINANCE_DEFAULTS, ...(stored || {}) }), [stored]);

  const save = useCallback(
    (partial) => setDoc(doc(db, path, "finance"), partial, { merge: true }),
    [db, path]
  );

  return { settings, save };
};
