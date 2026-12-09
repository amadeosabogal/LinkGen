import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

export const sha256 = (value) => createHash("sha256").update(value).digest("hex");
export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url");
export const randomHex = (bytes = 16) => randomBytes(bytes).toString("hex");
export function safeEqual(a, b) {
  const A = Buffer.from(a);
  const B = Buffer.from(b);
  return A.length === B.length && timingSafeEqual(A, B);
}

// Sin caracteres ambiguos (i, l, o, 0, 1) para poder dictar o teclear el enlace.
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const RANDOM_PART = 12; // 31^12 ≈ 7,9·10^17 combinaciones (≈ 59 bits)
export function randomString(length) {
  let out = "";
  for (let i = 0; i < length; i++) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}

/** Prefijo legible a partir del nombre (solo orientativo; la seguridad está en la parte aleatoria). */
function slugPrefix(nombre) {
  return nombre
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 14)
    .replace(/-+$/, "");
}

/** Ej.: "maria-lopez-k3m9x2tq7wpb" (≥ 12 caracteres aleatorios criptográficos). */
export function generateSlug(nombre) {
  const prefix = slugPrefix(nombre);
  const random = randomString(RANDOM_PART);
  return prefix ? `${prefix}-${random}` : random;
}

// Formato aceptado en la URL pública: minúsculas, dígitos y guiones, 10–63 caracteres.
const SLUG_RE = /^[a-z0-9][a-z0-9-]{9,62}$/;
export const isValidSlug = (slug) => SLUG_RE.test(slug);
