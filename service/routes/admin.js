// API del panel de administración (todo bajo /api/admin).
// Reglas que cumple CADA ruta salvo /login:
//  1. originGuard: el Origin de la petición es el del propio sitio.
//  2. requireAdmin: hay una sesión válida (cookie httpOnly) → si no, 401.
//  3. requireCsrf (peticiones que modifican datos): cabecera X-CSRF-Token = token de la sesión.
import express, { Router } from "express";
import multer from "multer";
import { cvUrl } from "../lib/env.js";
import { safeFileName } from "../lib/format.js";
import {
  deleteSessionsOf,
  disableTotp,
  enableTotp,
  getAdminByEmail,
  getAdminById,
  lastStepOf,
  markTotpStep,
  savePendingTotp,
  setPasswordHash,
} from "../lib/admin-users.js";
import { createSession, destroySession, requireAdmin, requireCsrf } from "../lib/auth.js";
import { burnPasswordCheck, hashPassword, isLegacyHash, verifyPassword } from "../lib/password.js";
import {
  createProfile,
  deleteProfile,
  getProfileById,
  getRecentVisits,
  getTotals,
  getVisitStats,
  listProfiles,
  setActive,
  updateProfile,
} from "../lib/profiles.js";
import { qrPngDataUrl, qrSvg } from "../lib/qr.js";
import { clear, hit } from "../lib/rate-limit.js";
import { clientIp } from "../lib/request.js";
import { parseProfileForm } from "../lib/schemas.js";
import { removeStored, resolveStored, savePdf, savePhoto } from "../lib/storage.js";
import { decryptSecret, encryptSecret, generateTotpSecret, otpauthUrl, verifyTotp } from "../lib/totp.js";
import { MAX_PDF_BYTES, processPhoto, validatePdf } from "../lib/uploads.js";

export const adminRouter = Router();
// originGuard y Cache-Control se aplican en index.ts a todo /api/admin.
adminRouter.use(express.json({ limit: "20kb" }));
const profileUrl = (slug) => `${cvUrl()}/c/${slug}`;
const parseId = (raw) => {
  const id = Number.parseInt(String(raw), 10);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
};

// ---- Subida de archivos (multipart, en memoria, máx. 5 MB cada uno) ------------------------
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PDF_BYTES, files: 2, fields: 20, fieldSize: 4096 },
}).fields([
  { name: "pdf", maxCount: 1 },
  { name: "foto", maxCount: 1 },
]);

function receiveFiles(req, res, next) {
  upload(req, res, (err) => {
    if (!err) return next();
    const e = err;
    const field = e.field === "foto" ? "foto" : "pdf";
    const message = e.code === "LIMIT_FILE_SIZE" ? "El archivo supera el límite de 5 MB." : "No se pudo leer el archivo.";
    res.status(422).json({ error: "validation", message: "Revisa los campos marcados.", fieldErrors: { [field]: message } });
  });
}

const fileOf = (req, field) => (req.files ?? {})[field]?.[0];
// ===========================================================================================
// Sesión
// ===========================================================================================
const LOGIN_FAIL = { error: "credentials", message: "Correo, contraseña o código incorrectos." };
adminRouter.post("/login", async (req, res) => {
  const ip = clientIp(req.headers);
  const body = req.body ?? {};
  const email = String(body.email ?? "")
    .trim()
    .toLowerCase()
    .slice(0, 254);
  const password = String(body.password ?? "").slice(0, 200);
  const code = String(body.code ?? "");
  // Freno a la fuerza bruta: por IP y por IP+correo (en memoria, 15 min).
  const pairKey = `login:${ip}:${email}`;
  const byIp = hit(`login-ip:${ip}`, 20, 15 * 60_000);
  const byPair = hit(pairKey, 6, 15 * 60_000);
  if (!byIp.allowed || !byPair.allowed) {
    const minutes = Math.ceil(Math.max(byIp.retryAfter, byPair.retryAfter) / 60);
    res.status(429).json({ error: "rate", message: `Demasiados intentos. Espera ${minutes} min e inténtalo de nuevo.` });
    return;
  }
  if (!email || !password) {
    res.status(401).json(LOGIN_FAIL);
    return;
  }
  const user = await getAdminByEmail(email);
  if (!user) {
    await burnPasswordCheck(password); // misma duración que con un usuario real
    res.status(401).json(LOGIN_FAIL);
    return;
  }
  if (!(await verifyPassword(user.password_hash, password))) {
    res.status(401).json(LOGIN_FAIL);
    return;
  }
  if (user.totp_enabled && user.totp_secret) {
    const result = verifyTotp(decryptSecret(user.totp_secret), code, lastStepOf(user));
    if (!result.ok) {
      res.status(401).json(LOGIN_FAIL);
      return;
    }
    await markTotpStep(user.id, result.step);
  }
  clear(pairKey);
  if (isLegacyHash(user.password_hash)) await setPasswordHash(user.id, await hashPassword(password));
  const csrf = await createSession(res, user.id);
  res.json({ email: user.email, csrf, totpEnabled: !!user.totp_enabled });
});

// Todo lo que sigue exige sesión.
adminRouter.use(requireAdmin);
adminRouter.get("/me", (req, res) => {
  const s = req.session;
  res.json({ email: s.email, csrf: s.csrf, totpEnabled: s.totpEnabled });
});

adminRouter.post("/logout", requireCsrf, async (req, res) => {
  await destroySession(req, res);
  res.json({ ok: true });
});

// ===========================================================================================
// Perfiles
// ===========================================================================================
const PAGE_SIZE = 20;
adminRouter.get("/profiles", async (req, res) => {
  const q = String(req.query.q ?? "")
    .trim()
    .slice(0, 100);
  const page = Math.max(1, Number.parseInt(String(req.query.page ?? "1"), 10) || 1);
  const [{ rows, total }, totals] = await Promise.all([listProfiles({ q, page, pageSize: PAGE_SIZE }), getTotals()]);
  res.json({
    rows: rows.map((r) => ({ ...r, url: profileUrl(r.slug) })),
    total,
    page,
    pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    totals,
  });
});

adminRouter.get("/profiles/:id", async (req, res) => {
  const id = parseId(req.params.id);
  const profile = id ? await getProfileById(id) : null;
  if (!id || !profile) {
    res.status(404).json({ error: "not_found" });
    return;
  }
  const url = profileUrl(profile.slug);
  const [stats, recent, svg, png] = await Promise.all([getVisitStats(id), getRecentVisits(id), qrSvg(url), qrPngDataUrl(url)]);
  res.json({
    profile: {
      id: profile.id,
      slug: profile.slug,
      nombre: profile.nombre,
      titulo: profile.titulo,
      telefono: profile.telefono,
      whatsapp: profile.whatsapp,
      email: profile.email,
      linkedin: profile.linkedin,
      color_acento: profile.color_acento,
      tiene_foto: !!profile.foto_path,
      foto_version: profile.foto_path ? profile.foto_path.slice(0, 8) : null,
      activo: profile.activo,
      created_at: profile.created_at,
      updated_at: profile.updated_at,
    },
    url,
    stats,
    recent,
    qr: { svg, png },
  });
});

const invalid = (res, fieldErrors, values) =>
  res.status(422).json({ error: "validation", message: "Revisa los campos marcados.", fieldErrors, values });
adminRouter.post("/profiles", requireCsrf, receiveFiles, async (req, res) => {
  const parsed = parseProfileForm(req.body ?? {});
  const pdfFile = fileOf(req, "pdf");
  const photoFile = fileOf(req, "foto");
  const fieldErrors = parsed.ok ? {} : { ...parsed.errors };
  if (!pdfFile) fieldErrors.pdf = "Sube el PDF del currículum.";
  const pdf = pdfFile ? validatePdf(pdfFile) : null;
  if (pdf && !pdf.ok) fieldErrors.pdf = pdf.error;
  const photo = photoFile ? await processPhoto(photoFile) : null;
  if (photo && !photo.ok) fieldErrors.foto = photo.error;
  if (!parsed.ok || Object.keys(fieldErrors).length > 0 || !pdf?.ok) return invalid(res, fieldErrors, parsed.values);
  const savedPdf = await savePdf(pdf.buffer);
  const savedPhoto = photo?.ok ? await savePhoto(photo.buffer) : null;
  try {
    const created = await createProfile({ ...parsed.data, pdf_path: savedPdf, foto_path: savedPhoto });
    res.status(201).json({ id: created.id, slug: created.slug, url: profileUrl(created.slug) });
  } catch (err) {
    await removeStored("pdf", savedPdf);
    await removeStored("photo", savedPhoto);
    console.error("[admin] no se pudo crear el perfil:", err instanceof Error ? err.message : err);
    res.status(500).json({ error: "server", message: "No se pudo crear el perfil. Inténtalo de nuevo." });
  }
});

adminRouter.put("/profiles/:id", requireCsrf, receiveFiles, async (req, res) => {
  const id = parseId(req.params.id);
  const existing = id ? await getProfileById(id) : null;
  if (!id || !existing) {
    res.status(404).json({ error: "not_found", message: "El perfil ya no existe." });
    return;
  }
  const parsed = parseProfileForm(req.body ?? {});
  const pdfFile = fileOf(req, "pdf");
  const photoFile = fileOf(req, "foto");
  const fieldErrors = parsed.ok ? {} : { ...parsed.errors };
  const pdf = pdfFile ? validatePdf(pdfFile) : null;
  if (pdf && !pdf.ok) fieldErrors.pdf = pdf.error;
  const photo = photoFile ? await processPhoto(photoFile) : null;
  if (photo && !photo.ok) fieldErrors.foto = photo.error;
  if (!parsed.ok || Object.keys(fieldErrors).length > 0) return invalid(res, fieldErrors, parsed.values);
  // Archivos nuevos (si los hay). Los antiguos se borran solo cuando la base ya apunta a los nuevos.
  const newPdf = pdf?.ok ? await savePdf(pdf.buffer) : null;
  const newPhoto = photo?.ok ? await savePhoto(photo.buffer) : null;
  const removePhoto = req.body?.quitar_foto === "on" || req.body?.quitar_foto === "true" || req.body?.quitar_foto === "1";
  const data = {
    ...parsed.data,
    pdf_path: newPdf ?? existing.pdf_path,
    foto_path: newPhoto ?? (removePhoto ? null : existing.foto_path),
  };
  try {
    // El slug no forma parte de la actualización: el enlace de la tarjeta NFC no cambia.
    await updateProfile(id, data);
  } catch (err) {
    await removeStored("pdf", newPdf);
    await removeStored("photo", newPhoto);
    console.error("[admin] no se pudo actualizar el perfil:", err instanceof Error ? err.message : err);
    res.status(500).json({ error: "server", message: "No se pudieron guardar los cambios. Inténtalo de nuevo." });
    return;
  }
  if (newPdf) await removeStored("pdf", existing.pdf_path);
  if (existing.foto_path && data.foto_path !== existing.foto_path) await removeStored("photo", existing.foto_path);
  res.json({ ok: true, message: "Cambios guardados. El enlace de la tarjeta sigue siendo el mismo." });
});

adminRouter.post("/profiles/:id/active", requireCsrf, async (req, res) => {
  const id = parseId(req.params.id);
  if (!id || typeof req.body?.activo !== "boolean" || !(await getProfileById(id))) {
    res.status(404).json({ error: "not_found" });
    return;
  }
  await setActive(id, req.body.activo);
  res.json({ ok: true, activo: req.body.activo });
});

adminRouter.delete("/profiles/:id", requireCsrf, async (req, res) => {
  const id = parseId(req.params.id);
  const deleted = id ? await deleteProfile(id) : null;
  if (!deleted) {
    res.status(404).json({ error: "not_found" });
    return;
  }
  await removeStored("pdf", deleted.pdf_path);
  await removeStored("photo", deleted.foto_path);
  res.json({ ok: true });
});

// Vista previa de archivos para el administrador (también de perfiles desactivados).
const sendPreview = (kind) => async (req, res) => {
  const id = parseId(req.params.id);
  const profile = id ? await getProfileById(id) : null;
  const file = profile ? resolveStored(kind, kind === "pdf" ? profile.pdf_path : profile.foto_path) : null;
  if (!profile || !file) {
    res.status(404).end();
    return;
  }
  res.sendFile(
    file,
    {
      dotfiles: "deny",
      etag: false,
      lastModified: false,
      cacheControl: false,
      headers: {
        "Content-Type": kind === "pdf" ? "application/pdf" : "image/jpeg",
        "Cache-Control": "private, no-store",
        ...(kind === "pdf" ? { "Content-Disposition": `inline; filename="CV-${safeFileName(profile.nombre, "pdf")}"` } : {}),
      },
    },
    (err) => {
      if (err && !res.headersSent) res.status(404).end();
    },
  );
};

adminRouter.get("/profiles/:id/pdf", sendPreview("pdf"));
adminRouter.get("/profiles/:id/photo", sendPreview("photo"));
// ===========================================================================================
// Seguridad de la cuenta: 2FA (TOTP) opcional y cambio de contraseña
// ===========================================================================================
const tooMany = (res) => res.status(429).json({ error: "rate", message: "Demasiados intentos. Espera unos minutos." });
const secLimit = (userId) => hit(`sec:${userId}`, 10, 15 * 60_000).allowed;
adminRouter.get("/security", async (req, res) => {
  const user = await getAdminById(req.session.userId);
  if (!user) {
    res.status(401).json({ error: "unauthorized" });
    return;
  }
  let pending = null;
  if (user.totp_secret && !user.totp_enabled) {
    const secret = decryptSecret(user.totp_secret);
    pending = { secret, svg: await qrSvg(otpauthUrl(user.email, secret, "LinkGen")) };
  }
  res.json({ email: user.email, totpEnabled: !!user.totp_enabled, pending });
});

/** Paso 1: genera un secreto nuevo (todavía NO activo) y devuelve el QR para escanearlo. */
adminRouter.post("/security/totp/start", requireCsrf, async (req, res) => {
  const user = await getAdminById(req.session.userId);
  if (!user || user.totp_enabled) {
    res.status(409).json({ error: "conflict", message: "El 2FA ya está activo." });
    return;
  }
  await savePendingTotp(user.id, encryptSecret(generateTotpSecret()));
  res.json({ ok: true });
});

/** Paso 2: el código de 6 dígitos de la app confirma que se escaneó bien y activa el 2FA. */
adminRouter.post("/security/totp/confirm", requireCsrf, async (req, res) => {
  if (!secLimit(req.session.userId)) return tooMany(res);
  const user = await getAdminById(req.session.userId);
  if (!user?.totp_secret || user.totp_enabled) {
    res.status(409).json({ error: "conflict", message: "Inicia de nuevo la activación del 2FA." });
    return;
  }
  const result = verifyTotp(decryptSecret(user.totp_secret), String(req.body?.code ?? ""), null);
  if (!result.ok) {
    res.status(422).json({ error: "code", message: "Código incorrecto. Comprueba la hora del móvil e inténtalo de nuevo." });
    return;
  }
  await enableTotp(user.id, result.step);
  res.json({ ok: true, message: "Verificación en dos pasos activada." });
});

adminRouter.post("/security/totp/disable", requireCsrf, async (req, res) => {
  if (!secLimit(req.session.userId)) return tooMany(res);
  const user = await getAdminById(req.session.userId);
  if (!user || !(await verifyPassword(user.password_hash, String(req.body?.password ?? "")))) {
    res.status(422).json({ error: "password", message: "Contraseña incorrecta." });
    return;
  }
  await disableTotp(user.id);
  res.json({ ok: true, message: "Verificación en dos pasos desactivada." });
});

adminRouter.post("/security/password", requireCsrf, async (req, res) => {
  if (!secLimit(req.session.userId)) return tooMany(res);
  const current = String(req.body?.current ?? "");
  const next = String(req.body?.next ?? "");
  const confirm = String(req.body?.confirm ?? "");
  const user = await getAdminById(req.session.userId);
  const fail = (message) => res.status(422).json({ error: "validation", message });
  if (!user || !(await verifyPassword(user.password_hash, current))) return fail("La contraseña actual no es correcta.");
  if (next.length < 12) return fail("La nueva contraseña debe tener al menos 12 caracteres.");
  if (next.length > 200) return fail("La nueva contraseña es demasiado larga.");
  if (next !== confirm) return fail("Las contraseñas nuevas no coinciden.");
  await setPasswordHash(user.id, await hashPassword(next));
  // Cierra todas las sesiones (incluidas las de otros dispositivos) y abre una nueva para esta.
  await deleteSessionsOf(user.id);
  const csrf = await createSession(res, user.id);
  res.json({ ok: true, csrf, message: "Contraseña actualizada. Se cerraron las demás sesiones." });
});
