const first = (v) => (Array.isArray(v) ? v[0] : v);
/**
 * IP del cliente. El servicio escucha solo en 127.0.0.1 detrás de nginx, que
 * sobrescribe X-Real-IP / X-Forwarded-For (ver client/nginx.conf),
 * así que el cliente no puede falsificarlas.
 */
export function clientIp(h) {
  const real = first(h["x-real-ip"])?.trim();
  if (real) return real.slice(0, 64);
  const forwarded = first(h["x-forwarded-for"]);
  if (forwarded) return forwarded.split(",").pop().trim().slice(0, 64);
  return "unknown";
}

/**
 * País aproximado (ISO-3166 alfa-2) si hay un proxy/CDN delante que lo informe:
 * Cloudflare (CF-IPCountry), Vercel (x-vercel-ip-country) o nginx+GeoIP
 * (X-Country-Code). Sin ninguno devuelve null. Nunca se guarda la IP.
 */
export function countryFrom(h) {
  const raw = first(h["cf-ipcountry"]) ?? first(h["x-vercel-ip-country"]) ?? first(h["x-country-code"]);
  const code = raw?.trim().toUpperCase();
  if (!code || !/^[A-Z]{2}$/.test(code) || code === "XX" || code === "T1") return null;
  return code;
}

const BOT_RE =
  /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp\/|telegram|embedly|curl\/|wget|python-requests|httpclient|headless|lighthouse/i;
/** Vistas previas de enlaces y rastreadores: no cuentan como visitas. */
export function isBot(userAgent) {
  return !userAgent || BOT_RE.test(userAgent);
}

/** "Android / Chrome", "iOS / Safari"… (ASCII puro; no se guarda el user-agent completo). */
export function summarizeUserAgent(ua) {
  if (!ua) return "Desconocido";
  let os = "Otro";
  if (/iPhone|iPad|iPod/i.test(ua)) os = "iOS";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/Windows/i.test(ua)) os = "Windows";
  else if (/CrOS/i.test(ua)) os = "ChromeOS";
  else if (/Mac OS X|Macintosh/i.test(ua)) os = "macOS";
  else if (/Linux/i.test(ua)) os = "Linux";
  let browser = "Otro";
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) browser = "Facebook";
  else if (/Instagram/i.test(ua)) browser = "Instagram";
  else if (/SamsungBrowser/i.test(ua)) browser = "Samsung Internet";
  else if (/EdgA|EdgiOS|Edg\//i.test(ua)) browser = "Edge";
  else if (/OPR\/|Opera|OPiOS/i.test(ua)) browser = "Opera";
  else if (/Firefox|FxiOS/i.test(ua)) browser = "Firefox";
  else if (/CriOS|Chrome/i.test(ua)) browser = "Chrome";
  else if (/Safari/i.test(ua)) browser = "Safari";
  return `${os} / ${browser}`.slice(0, 60);
}
