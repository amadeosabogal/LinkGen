// Normalización y utilidades de formato (sin dependencias de servidor).
/** "+52 (55) 1234-5678" → "+525512345678". "" si está vacío; null si no es válido. */
export function normalizePhone(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  let digits = trimmed.replace(/[^\d+]/g, "");
  if (digits.startsWith("00")) digits = `+${digits.slice(2)}`;
  return /^\+\d{8,15}$/.test(digits) ? digits : null;
}

/**
 * Acepta "linkedin.com/in/usuario" o la URL completa. Solo se permiten
 * dominios de LinkedIn y siempre se devuelve https (evita javascript: y similares).
 * "" si está vacío; null si no es válido.
 */
export function normalizeLinkedin(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url;
  try {
    url = new URL(withProtocol);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (host !== "linkedin.com" && !host.endsWith(".linkedin.com")) return null;
  const pathname = url.pathname.replace(/\/+$/, "");
  if (pathname.length < 2) return null;
  return `https://${host}${pathname}`.slice(0, 300);
}

export const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
/** Color de texto legible (blanco u oscuro) sobre un fondo `#rrggbb`. */
export function contrastColor(hex) {
  const channel = (start) => {
    const c = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  return luminance > 0.179 ? "#101828" : "#ffffff";
}

/** Iniciales para el avatar: "María López Ruiz" → "ML". */
export function initials(nombre) {
  const words = nombre.trim().split(/\s+/).filter(Boolean);
  const letters = [words[0], words.length > 1 ? words[1] : ""].map((w) => (w ? Array.from(w)[0] : ""));
  return letters.join("").toUpperCase() || "?";
}

/** Nombre de archivo seguro para las descargas: "CV-Maria-Lopez.pdf". */
export function safeFileName(nombre, ext) {
  const base = nombre
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
  return `${base || "perfil"}.${ext}`;
}

const dateFormat = new Intl.DateTimeFormat("es", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
});

export const formatDateUtc = (d) => `${dateFormat.format(new Date(d))} UTC`;

/**
 * Separa nombres y apellidos de un nombre completo (convención hispana):
 * los dos últimos términos son los apellidos. "Aderly Huston Nolasco Jauregui" → nombres "Aderly Huston", apellidos "Nolasco Jauregui".
 * Con dos palabras, la última es el apellido; con una, todo es nombre.
 */
export function splitName(full) {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { given: parts.join(" "), family: "" };
  if (parts.length === 2) return { given: parts[0], family: parts[1] };
  return { given: parts.slice(0, -2).join(" "), family: parts.slice(-2).join(" ") };
}
