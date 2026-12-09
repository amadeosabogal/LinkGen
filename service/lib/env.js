// Acceso centralizado (y perezoso) a las variables de entorno.
// Se leen al usarse, no al importar el módulo.
import { createHash } from "node:crypto";
import path from "node:path";

const url = (name, fallback) => (process.env[name] || fallback).trim().replace(/\/+$/, "");

/** Dirección pública de los currículums (la que llevan grabada las tarjetas NFC). */
export const cvUrl = () => url("CV_URL", "http://localhost:5173");
/** Dirección del panel. Es el único origen que puede modificar datos. */
export const panelUrl = () => url("PANEL_URL", "http://localhost:5173");

/** Cookies "Secure" cuando el sitio se sirve por https (producción). */
export const secureCookies = () => panelUrl().startsWith("https://");
export function siteName() {
  return process.env.SITE_NAME?.trim() || "Currículum";
}

export function defaultAccent() {
  const v = process.env.ACCENT_COLOR?.trim();
  return v && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : "#0f766e";
}

function intEnv(name, fallback, min = 1) {
  const n = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(n) && n >= min ? n : fallback;
}

export const sessionHours = () => intEnv("SESSION_HOURS", 12);
export const missLimit = () => intEnv("RATE_LIMIT_MISSES", 15);
export const perMinuteLimit = () => intEnv("RATE_LIMIT_PER_MINUTE", 90);
export function storageDir() {
  return path.resolve(process.env.STORAGE_DIR || "./storage");
}

/** Clave de 32 bytes derivada de APP_SECRET (para cifrar el secreto del 2FA). */
export function secretKey() {
  const secret = process.env.APP_SECRET?.trim() ?? "";
  if (secret.length < 32) {
    throw new Error("APP_SECRET debe tener al menos 32 caracteres (openssl rand -hex 32).");
  }
  return createHash("sha256").update(secret).digest();
}

/**
 * Carpeta con el build del front (client/dist). El servicio lee de ahí el cv.html
 * para entregar /c/{slug} con los datos del perfil ya incrustados.
 */
export function clientDist() {
  return path.resolve(process.env.CLIENT_DIST || "../client/dist");
}

/** Orígenes extra del servidor de Vite: solo cuando el panel no está en https (desarrollo). */
export function devOrigins() {
  return secureCookies() ? [] : ["http://localhost:5173", "http://127.0.0.1:5173"];
}
