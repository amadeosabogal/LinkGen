import { defaultAccent } from "./env.js";
import { HEX_COLOR_RE } from "./format.js";
import { getActiveProfileBySlug } from "./profiles.js";
import { isMissBlocked, registerMiss } from "./rate-limit.js";
import { isValidSlug } from "./security.js";

export async function lookupPublicProfile(slug, ip) {
  if (isMissBlocked(ip)) return null;
  if (!isValidSlug(slug)) {
    registerMiss(ip);
    return null;
  }
  const profile = await getActiveProfileBySlug(slug);
  if (!profile) registerMiss(ip);
  return profile;
}

export function toPublicDto(p) {
  return {
    slug: p.slug,
    nombre: p.nombre,
    titulo: p.titulo,
    // El nombre del archivo cambia al reemplazar la foto: sirve para invalidar cachés.
    foto: p.foto_path ? `/api/public/${p.slug}/foto?v=${p.foto_path.slice(0, 8)}` : null,
    telefono: p.telefono,
    whatsapp: p.whatsapp,
    email: p.email,
    linkedin: p.linkedin,
    acento: p.color_acento && HEX_COLOR_RE.test(p.color_acento) ? p.color_acento : defaultAccent(),
  };
}

const UNAVAILABLE_HTML =
  '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<meta name="robots" content="noindex,nofollow"><title>Perfil no disponible</title></head>' +
  "<body><h1>Perfil no disponible</h1><p>Este enlace no está activo o ya no existe.</p></body></html>";
/** 404 neutro para los endpoints de archivos (PDF, foto, vCard). Sin estilos en línea: respeta la CSP. */
export function sendUnavailable(res) {
  res.status(404).set("Cache-Control", "no-store").type("html").send(UNAVAILABLE_HTML);
}
