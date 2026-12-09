export const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

/** Color de texto legible (blanco u oscuro) sobre un fondo `#rrggbb`. */
export function contrastColor(hex: string): string {
  const channel = (start: number) => {
    const c = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  return luminance > 0.179 ? "#101828" : "#ffffff";
}

/** Iniciales para el avatar: "María López Ruiz" → "ML". */
export function initials(nombre: string): string {
  const words = nombre.trim().split(/\s+/).filter(Boolean);
  const letters = [words[0], words.length > 1 ? words[1] : ""].map((w) => (w ? Array.from(w)[0] : ""));
  return letters.join("").toUpperCase() || "?";
}

const dateFormat = new Intl.DateTimeFormat("es", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
export const formatDateUtc = (iso: string) => `${dateFormat.format(new Date(iso))} UTC`;
export const formatDateShort = (iso: string) => dateFormat.format(new Date(iso));

/**
 * Separa nombres y apellidos (convención hispana: los dos últimos términos son los apellidos).
 * Debe coincidir con service/lib/format.js.
 */
export function splitName(full: string): { given: string; family: string } {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { given: parts.join(" "), family: "" };
  if (parts.length === 2) return { given: parts[0], family: parts[1] };
  return { given: parts.slice(0, -2).join(" "), family: parts.slice(-2).join(" ") };
}
