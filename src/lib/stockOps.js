import { collection, doc, writeBatch, Timestamp } from "firebase/firestore";

// Rutas bajo artifacts/{appId}/public/data
export const dataPath = (appId) => `artifacts/${appId}/public/data`;
export const productsPath = (appId) => `${dataPath(appId)}/products`;
export const eventsPath = (appId) => `${dataPath(appId)}/events`;
export const ordersPath = (appId) => `${dataPath(appId)}/orders`;
export const purchasesPath = (appId) => `${dataPath(appId)}/purchases`;
export const movementsPath = (appId) => `${dataPath(appId)}/inventory_movements`;
export const eventInventoryPath = (appId, eventId) => `${eventsPath(appId)}/${eventId}/eventInventories`;

// Firestore no acepta `undefined`.
export const clean = (obj) =>
  Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));

// Agrega al batch un movimiento de kardex (inventory_movements).
export const addMovement = (batch, db, appId, userId, movement) => {
  const ref = doc(collection(db, movementsPath(appId)));
  batch.set(
    ref,
    clean({ notes: "", ...movement, createdBy: userId || null, createdAt: Timestamp.now() })
  );
  return ref;
};

// Ejecuta una lista de operaciones (cada una = 1 escritura) en batches de hasta
// `chunk` escrituras. Con <= chunk escrituras es un único batch atómico.
export const commitOps = async (db, ops, chunk = 450) => {
  for (let i = 0; i < ops.length; i += chunk) {
    const batch = writeBatch(db);
    ops.slice(i, i + chunk).forEach((op) => op(batch));
    await batch.commit();
  }
};
