// Almacenamiento de PDFs y fotos en el disco del VPS, FUERA del directorio
// público. Los archivos solo se sirven a través de la app (rutas /c/[slug]/…).
// En la base de datos se guarda únicamente el nombre aleatorio del archivo.
import { mkdir, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { storageDir } from "./env.js";
import { randomHex } from "./security.js";

const DIRS = { pdf: "pdf", photo: "photos" };
const NAME_RE = {
  pdf: /^[a-f0-9]{32}\.pdf$/,
  photo: /^[a-f0-9]{32}\.jpg$/,
};

/** Ruta absoluta de un archivo guardado, o null si el nombre no tiene el formato esperado (anti path-traversal). */
export function resolveStored(kind, name) {
  if (!name || !NAME_RE[kind].test(name)) return null;
  return path.join(storageDir(), DIRS[kind], name);
}

async function save(kind, ext, data) {
  const dir = path.join(storageDir(), DIRS[kind]);
  await mkdir(dir, { recursive: true, mode: 0o750 });
  const name = `${randomHex(16)}.${ext}`; // nombre aleatorio: nunca se usa el original
  const target = path.join(dir, name);
  const tmp = `${target}.tmp`;
  await writeFile(tmp, data, { mode: 0o640, flag: "wx" });
  await rename(tmp, target); // escritura atómica
  return name;
}

export const savePdf = (data) => save("pdf", "pdf", data);
export const savePhoto = (data) => save("photo", "jpg", data);
export async function removeStored(kind, name) {
  const file = resolveStored(kind, name);
  if (!file) return;
  try {
    await unlink(file);
  } catch (err) {
    if (err.code !== "ENOENT") console.error("[storage] no se pudo borrar", name, err);
  }
}
