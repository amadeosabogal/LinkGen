// Rutas públicas (sin login):
//   GET /c/:slug                 → página del perfil (cv.html del front con los datos incrustados)
//   GET /api/public/:slug        → datos del perfil en JSON (la usa el front en desarrollo)
//   GET /api/public/:slug/cv     → PDF (inline) · ?d=1 → descarga
//   GET /api/public/:slug/foto   → foto del perfil (también og:image)
//   GET /api/public/:slug/vcard  → "Guardar contacto" (.vcf)
import { readFile, stat } from "node:fs/promises";
import { Router } from "express";
import { cvUrl, perMinuteLimit } from "../lib/env.js";
import { safeFileName } from "../lib/format.js";
import { lookupPublicProfile, sendUnavailable, toPublicDto } from "../lib/public-profile.js";
import { hit } from "../lib/rate-limit.js";
import { clientIp, countryFrom } from "../lib/request.js";
import { resolveStored } from "../lib/storage.js";
import { renderIndex } from "../lib/template.js";
import { buildVCard } from "../lib/vcard.js";
import { trackVisit } from "../lib/visits.js";

export const publicRouter = Router();
/** CSP de la página del perfil; el nonce permite únicamente la hoja con el color de acento. */
const htmlCsp = (nonce) =>
  `default-src 'self'; script-src 'self'; style-src 'self' 'nonce-${nonce}'; img-src 'self' data:; font-src 'self'; connect-src 'self'; ` +
  "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
const visitContext = (req) => ({
  ip: clientIp(req.headers),
  userAgent: req.get("user-agent") ?? null,
  country: countryFrom(req.headers),
});

/** Registra la visita DESPUÉS de enviar la respuesta, para no retrasarla. */
function trackAfter(req, res, profileId, tipo) {
  const ctx = visitContext(req);
  res.once("finish", () => {
    if (res.statusCode === 200 || res.statusCode === 206) void trackVisit(profileId, tipo, ctx);
  });
}

// Límite grueso de peticiones por IP (la barrera principal es limit_req de nginx).
publicRouter.use(["/c", "/api/public"], (req, res, next) => {
  const result = hit(`req:${clientIp(req.headers)}`, perMinuteLimit(), 60_000);
  if (!result.allowed) {
    res
      .status(429)
      .set({ "Retry-After": String(result.retryAfter), "Cache-Control": "no-store" })
      .type("text/plain")
      .send("Demasiadas peticiones. Inténtalo de nuevo en un momento.");
    return;
  }
  next();
});

// ---- Página del perfil -----------------------------------------------------
publicRouter.get("/c/:slug", async (req, res) => {
  const profile = await lookupPublicProfile(req.params.slug, clientIp(req.headers));
  res.set("Cache-Control", "private, no-store");
  let html;
  try {
    const page = await renderIndex(profile ? toPublicDto(profile) : null);
    html = page.html;
    res.set("Content-Security-Policy", htmlCsp(page.nonce));
  } catch (err) {
    console.error("[page] no se pudo leer el cv.html del front (¿CLIENT_DIST correcto?):", err instanceof Error ? err.message : err);
    res.status(500).type("text/plain").send("Servicio no disponible.");
    return;
  }
  if (!profile) {
    res.status(404).type("html").send(html);
    return;
  }
  trackAfter(req, res, profile.id, "perfil");
  res.type("html").send(html);
});

// ---- API pública -----------------------------------------------------------
publicRouter.get("/api/public/:slug", async (req, res) => {
  const profile = await lookupPublicProfile(req.params.slug, clientIp(req.headers));
  res.set("Cache-Control", "private, no-store");
  if (!profile) {
    res.status(404).json({ error: "not_found" });
    return;
  }
  trackAfter(req, res, profile.id, "perfil");
  res.json(toPublicDto(profile));
});

publicRouter.get("/api/public/:slug/cv", async (req, res) => {
  const profile = await lookupPublicProfile(req.params.slug, clientIp(req.headers));
  if (!profile) return sendUnavailable(res);
  const file = resolveStored("pdf", profile.pdf_path);
  if (!file) return sendUnavailable(res);
  try {
    await stat(file);
  } catch {
    console.error("[cv] archivo PDF no encontrado para el perfil", profile.id);
    return sendUnavailable(res);
  }
  const download = req.query.d === "1";
  trackAfter(req, res, profile.id, download ? "descargar" : "ver");
  // sendFile soporta Range (visores de PDF) y devuelve Content-Length.
  res.sendFile(
    file,
    {
      dotfiles: "deny",
      etag: false,
      lastModified: false,
      cacheControl: false,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="CV-${safeFileName(profile.nombre, "pdf")}"`,
        // Nunca en caché compartida: si el perfil se desactiva, deja de verse al instante.
        "Cache-Control": "private, no-store",
      },
    },
    (err) => {
      if (err && !res.headersSent) sendUnavailable(res);
    },
  );
});

publicRouter.get("/api/public/:slug/foto", async (req, res) => {
  const profile = await lookupPublicProfile(req.params.slug, clientIp(req.headers));
  if (!profile?.foto_path) return sendUnavailable(res);
  const file = resolveStored("photo", profile.foto_path);
  if (!file) return sendUnavailable(res);
  // El nombre del archivo es aleatorio y cambia al reemplazar la foto: sirve de ETag.
  const etag = `"${profile.foto_path}"`;
  res.set({ ETag: etag, "Cache-Control": "private, no-cache" });
  if (req.get("if-none-match") === etag) {
    res.status(304).end();
    return;
  }
  res.sendFile(
    file,
    { dotfiles: "deny", etag: false, lastModified: false, cacheControl: false, headers: { "Content-Type": "image/jpeg" } },
    (err) => {
      if (err && !res.headersSent) sendUnavailable(res);
    },
  );
});

publicRouter.get("/api/public/:slug/vcard", async (req, res) => {
  const profile = await lookupPublicProfile(req.params.slug, clientIp(req.headers));
  if (!profile) return sendUnavailable(res);
  let photoJpeg = null;
  const photoFile = resolveStored("photo", profile.foto_path);
  if (photoFile) photoJpeg = await readFile(photoFile).catch(() => null);
  const vcf = buildVCard({
    nombre: profile.nombre,
    titulo: profile.titulo,
    telefono: profile.telefono,
    whatsapp: profile.whatsapp,
    email: profile.email,
    linkedin: profile.linkedin,
    url: `${cvUrl()}/c/${profile.slug}`,
    photoJpeg,
  });
  trackAfter(req, res, profile.id, "contacto");
  res.set({
    "Content-Type": "text/vcard; charset=utf-8",
    // "inline": en iPhone abre directamente la ficha para "Crear contacto nuevo".
    "Content-Disposition": `inline; filename="${safeFileName(profile.nombre, "vcf")}"`,
    "Cache-Control": "private, no-store",
  });
  res.send(vcf);
});
