export const DRAFT_KEY = "palelu:purchaseDraft";

// Hay una compra a medias guardada en localStorage.
export const hasPurchaseDraft = () => {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
    return Boolean(d && (d.lines?.length || d.supplier || d.total));
  } catch {
    return false;
  }
};
