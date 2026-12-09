// Limitador de peticiones en memoria (ventana fija). Suficiente para un único
// proceso en un VPS; la primera línea de defensa es `limit_req` de nginx
// (ver client/nginx.conf). Las claves con IP viven solo en memoria unos
// minutos: no se escriben en disco ni en la base de datos.
import { missLimit } from "./env.js";

const g = globalThis;
const store = (g.__nfcRate ??= new Map());
function sweep(now) {
  if (now - (g.__nfcRateSweep ?? 0) < 60_000 && store.size < 20_000) return;
  g.__nfcRateSweep = now;
  for (const [key, bucket] of store) if (bucket.resetAt <= now) store.delete(key);
}

/** Registra un intento. `allowed` es false cuando se supera `limit` dentro de la ventana. */
export function hit(key, limit, windowMs) {
  const now = Date.now();
  sweep(now);
  let bucket = store.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    store.set(key, bucket);
  }
  bucket.count++;
  return {
    allowed: bucket.count <= limit,
    retryAfter: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
  };
}

/** ¿Ya se superó el límite? (no cuenta un intento nuevo). */
export function isOver(key, limit) {
  const bucket = store.get(key);
  return !!bucket && bucket.resetAt > Date.now() && bucket.count >= limit;
}

export function clear(key) {
  store.delete(key);
}

// ---- Protección contra adivinar enlaces ---------------------------------
const MISS_WINDOW_MS = 15 * 60_000;
/** Cuenta una petición a un perfil inexistente/desactivado/mal formado. */
export function registerMiss(ip) {
  hit(`miss:${ip}`, missLimit(), MISS_WINDOW_MS);
}

/** IP bloqueada temporalmente por exceso de fallos: se la trata como "no existe nada". */
export function isMissBlocked(ip) {
  return isOver(`miss:${ip}`, missLimit());
}
