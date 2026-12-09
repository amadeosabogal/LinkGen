import { devOrigins, panelUrl, secureCookies, sessionHours } from "./env.js";
import { query, sql } from "./db.js";
import { randomHex, randomToken, safeEqual, sha256 } from "./security.js";

// El prefijo __Host- obliga al navegador a exigir Secure, Path=/ y sin Domain.
const cookieName = () => (secureCookies() ? "__Host-linkgen" : "linkgen_dev");
function readCookie(req, name) {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0 && part.slice(0, idx).trim() === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return undefined;
}

export async function getSession(req) {
  if (req.session) return req.session;
  const token = readCookie(req, cookieName());
  if (!token || token.length < 30 || token.length > 100) return null;
  const rows = await query(
    `SELECT s.user_id, s.csrf_token, u.Correo AS email, u.TotpActivo AS totp_enabled
       FROM dbo.admin_sessions s
       JOIN dbo.Usuarios u ON u.Id = s.user_id
      WHERE s.id = @id AND s.expires_at > SYSUTCDATETIME()`,
    { id: [sql.Char(64), sha256(token)] },
  );
  const row = rows[0];
  if (!row) return null;
  req.session = { userId: row.user_id, email: row.email, csrf: row.csrf_token, totpEnabled: !!row.totp_enabled };
  return req.session;
}

/** Middleware: exige sesión válida; si no, 401 JSON. */
export async function requireAdmin(req, res, next) {
  const session = await getSession(req);
  if (!session) {
    res.status(401).json({ error: "unauthorized" });
    return;
  }
  next();
}

/** Middleware: exige el token CSRF de la sesión en la cabecera X-CSRF-Token (tras requireAdmin). */
export function requireCsrf(req, res, next) {
  const sent = String(req.headers["x-csrf-token"] ?? "");
  if (!req.session || !sent || !safeEqual(sent, req.session.csrf)) {
    res.status(403).json({ error: "csrf", message: "La sesión caducó. Recarga la página e inténtalo de nuevo." });
    return;
  }
  next();
}

/**
 * Middleware: en peticiones que modifican datos, el Origin debe ser el del propio sitio
 * (PANEL_URL). Es una segunda barrera contra CSRF, además de SameSite=Strict y el token.
 */
export function originGuard(req, res, next) {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") {
    next();
    return;
  }
  const allowed = new Set([new URL(panelUrl()).origin, ...devOrigins()]);
  const origin = req.headers.origin;
  const fetchSite = req.headers["sec-fetch-site"];
  const ok = origin ? allowed.has(origin) : !fetchSite || fetchSite === "same-origin" || fetchSite === "none";
  if (!ok) {
    res.status(403).json({ error: "origin" });
    return;
  }
  next();
}

/** Crea la sesión, fija la cookie y devuelve el token CSRF para el front. */
export async function createSession(res, userId) {
  const token = randomToken(32);
  const csrf = randomHex(32);
  const hours = sessionHours();
  await query(
    `DELETE FROM dbo.admin_sessions WHERE expires_at <= SYSUTCDATETIME();
     INSERT INTO dbo.admin_sessions (id, user_id, csrf_token, expires_at)
     VALUES (@id, @uid, @csrf, DATEADD(HOUR, @hours, SYSUTCDATETIME()))`,
    {
      id: [sql.Char(64), sha256(token)],
      uid: [sql.Int, userId],
      csrf: [sql.Char(64), csrf],
      hours: [sql.Int, hours],
    },
  );
  res.cookie(cookieName(), token, {
    httpOnly: true,
    secure: secureCookies(),
    sameSite: "strict",
    path: "/",
    maxAge: hours * 3600 * 1000,
  });
  return csrf;
}

export async function destroySession(req, res) {
  const token = readCookie(req, cookieName());
  if (token) await query(`DELETE FROM dbo.admin_sessions WHERE id = @id`, { id: [sql.Char(64), sha256(token)] });
  res.clearCookie(cookieName(), { httpOnly: true, secure: secureCookies(), sameSite: "strict", path: "/" });
}
