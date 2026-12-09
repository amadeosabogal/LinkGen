// Validación de archivos subidos: no se confía en el nombre ni en el tipo
// MIME que declara el navegador; se comprueba el contenido real.
import sharp from "sharp";

export const MAX_PDF_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export function validatePdf(file) {
  if (file.size > MAX_PDF_BYTES) return { ok: false, error: "El PDF supera el límite de 5 MB." };
  if (file.mimetype !== "application/pdf") return { ok: false, error: "El archivo debe ser un PDF." };
  const buffer = file.buffer;
  // Firma del archivo: todo PDF empieza por "%PDF-" y termina con "%%EOF".
  const startsOk = buffer.subarray(0, 5).toString("latin1") === "%PDF-";
  const endsOk = buffer
    .subarray(Math.max(0, buffer.length - 2048))
    .toString("latin1")
    .includes("%%EOF");
  if (!startsOk || !endsOk) {
    return { ok: false, error: "El archivo no es un PDF válido (firma incorrecta o archivo dañado)." };
  }
  return { ok: true, buffer };
}

const isJpeg = (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
const isPng = (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
const isWebp = (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP";
/**
 * Valida la foto y la re-codifica a un JPEG cuadrado de 400 px:
 *  - confirma por la firma que es JPEG/PNG/WebP;
 *  - elimina metadatos EXIF (ubicación GPS, modelo de cámara…);
 *  - reduce el peso para que la página cargue rápido.
 */
export async function processPhoto(file) {
  if (file.size > MAX_PHOTO_BYTES) return { ok: false, error: "La foto supera el límite de 5 MB." };
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
    return { ok: false, error: "La foto debe ser JPG, PNG o WebP." };
  }
  const input = file.buffer;
  if (!isJpeg(input) && !isPng(input) && !isWebp(input)) {
    return { ok: false, error: "La foto no es una imagen válida." };
  }
  try {
    const buffer = await sharp(input, { limitInputPixels: 50_000_000, failOn: "error" })
      .rotate() // respeta la orientación EXIF antes de borrarla
      .resize(400, 400, { fit: "cover", position: "attention" })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer();
    return { ok: true, buffer };
  } catch {
    return { ok: false, error: "No se pudo procesar la foto. Prueba con otra imagen." };
  }
}
