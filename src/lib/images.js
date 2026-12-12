// Utilidades de imágenes: compresión a JPEG (dataURL) para guardar en Firestore.

export const convertToBase64 = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result);
    reader.onerror = (error) => reject(error);
  });

// Reduce la imagen a `maxSize` px (lado mayor) y la exporta como JPEG.
export const compressImage = (base64Str, { maxSize = 400, quality = 0.7 } = {}) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onerror = () => reject(new Error("No se pudo leer la imagen"));
    img.onload = () => {
      const canvas = document.createElement("canvas");
      let width = img.width;
      let height = img.height;
      if (width > height) {
        if (width > maxSize) {
          height *= maxSize / width;
          width = maxSize;
        }
      } else if (height > maxSize) {
        width *= maxSize / height;
        height = maxSize;
      }
      canvas.width = width;
      canvas.height = height;
      canvas.getContext("2d").drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL("image/jpeg", quality));
    };
    img.src = base64Str;
  });

// Tamaño aproximado en bytes de un dataURL base64.
export const dataUrlBytes = (dataUrl) => Math.floor(((dataUrl?.length || 0) - 22) * 0.75);

export const RECEIPT_MAX_BYTES = 700 * 1024;

// Foto de boleta: máx ~1200px, calidad 0.6; baja la calidad si pesa demasiado
// y falla si aun así supera 700 KB.
export const compressReceipt = async (file) => {
  const base64 = await convertToBase64(file);
  for (const quality of [0.6, 0.5, 0.4]) {
    const out = await compressImage(base64, { maxSize: 1200, quality });
    if (dataUrlBytes(out) <= RECEIPT_MAX_BYTES) return out;
  }
  throw new Error("La foto es demasiado pesada, toma otra más simple o con menos detalle");
};
