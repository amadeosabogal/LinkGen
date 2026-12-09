// Registro de visitas. Se ejecuta DESPUÉS de enviar la respuesta (con `after`),
// así no retrasa la carga. Guarda solo: tipo, fecha, un resumen del dispositivo
// y el país aproximado (si un proxy/CDN lo informa). Nunca la IP.
import { hit } from "./rate-limit.js";
import { insertVisit } from "./profiles.js";
import { isBot, summarizeUserAgent } from "./request.js";

export async function trackVisit(profileId, tipo, ctx) {
  try {
    // Vistas previas de WhatsApp, rastreadores, etc. no son visitas reales.
    if (isBot(ctx.userAgent)) return;
    // Evita contar dos veces la misma acción de la misma persona en 20 s
    // (recargas, o el visor de PDF de Chrome que pide el archivo dos veces).
    // La clave con la IP vive solo en memoria durante esos 20 s.
    if (!hit(`visit:${ctx.ip}:${profileId}:${tipo}`, 1, 20_000).allowed) return;
    await insertVisit({
      profileId,
      tipo,
      userAgent: summarizeUserAgent(ctx.userAgent),
      country: ctx.country,
    });
  } catch (err) {
    console.error("[visits] no se pudo registrar la visita:", err instanceof Error ? err.message : err);
  }
}
