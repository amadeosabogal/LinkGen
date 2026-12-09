// Entrega /c/{slug} usando el cv.html que compila el front (client/dist).
// El servicio le incrusta la tarjeta ya pintada, los datos del perfil y las etiquetas Open Graph, de modo que:
//  - la página se ve en cuanto llega el HTML, sin esperar a que cargue JavaScript,
//  - WhatsApp y otros rastreadores (que no ejecutan JavaScript) ven la vista previa,
//  - un perfil inexistente/desactivado devuelve un 404 real (no un 200 de SPA).
// OJO: el marcado de cardHtml() debe coincidir con client/src/cv/PublicProfile.tsx.
import { randomBytes } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { clientDist, cvUrl, siteName } from "./env.js";
import { contrastColor, initials, splitName } from "./format.js";
import { iconSvg } from "./icons.js";

let cache = null;
async function loadTemplate() {
  const file = path.join(clientDist(), "cv.html");
  const info = await stat(file);
  if (!cache || cache.mtimeMs !== info.mtimeMs) cache = { mtimeMs: info.mtimeMs, html: await readFile(file, "utf8") };
  return cache.html;
}

const escapeHtml = (s) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
/** JSON seguro para incrustar en <script type="application/json">: evita cerrar la etiqueta desde los datos. */
const safeJson = (value) =>
  JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
function metaTags(p) {
  const url = `${cvUrl()}/c/${p.slug}`;
  const tags = [
    `<meta name="description" content="${escapeHtml(p.titulo ? `Currículum de ${p.nombre}. ${p.titulo}.` : `Currículum de ${p.nombre}.`)}">`,
    `<meta property="og:type" content="profile">`,
    `<meta property="og:url" content="${escapeHtml(url)}">`,
    `<meta property="og:site_name" content="${escapeHtml(siteName())}">`,
    `<meta property="og:title" content="${escapeHtml(p.nombre)}">`,
    // El título profesional es opcional: sin él, la vista previa muestra "Currículum".
    `<meta property="og:description" content="${escapeHtml(p.titulo || "Currículum")}">`,
    `<meta property="og:locale" content="es_ES">`,
    `<meta name="twitter:card" content="summary">`,
    `<meta name="twitter:title" content="${escapeHtml(p.nombre)}">`,
    `<meta name="twitter:description" content="${escapeHtml(p.titulo || "Currículum")}">`,
  ];
  if (p.foto) {
    tags.push(
      `<meta property="og:image" content="${escapeHtml(cvUrl() + p.foto)}">`,
      `<meta property="og:image:width" content="400">`,
      `<meta property="og:image:height" content="400">`,
      `<meta property="og:image:alt" content="${escapeHtml(p.nombre)}">`,
    );
  }
  return tags.join("\n    ");
}

const NOT_AVAILABLE_HTML =
  '<main class="center-page"><div class="notice"><h1>Perfil no disponible</h1><p>Este enlace no está activo o ya no existe.</p></div></main>';
/** Nombres en la primera línea y apellidos debajo (mismo marcado que el componente de React). */
function nameLines(nombre) {
  const { given, family } = splitName(nombre);
  return family ? `${escapeHtml(given)}<br>${escapeHtml(family)}` : escapeHtml(given);
}

/** Tarjeta del perfil (mismo marcado que el componente de React). */
function cardHtml(p) {
  const base = `/api/public/${p.slug}`;
  const avatar = p.foto
    ? `<img class="avatar" src="${escapeHtml(p.foto)}" alt="${escapeHtml(p.nombre)}" width="116" height="116" decoding="async">`
    : `<div class="avatar avatar-initials" aria-hidden="true">${escapeHtml(initials(p.nombre))}</div>`;
  const contacts = [];
  if (p.whatsapp)
    contacts.push(
      `<a class="btn btn-secondary" href="https://wa.me/${escapeHtml(p.whatsapp.replace(/^\+/, ""))}" rel="noopener noreferrer">${iconSvg("whatsapp")} WhatsApp</a>`,
    );
  if (p.telefono) contacts.push(`<a class="btn btn-secondary" href="tel:${escapeHtml(p.telefono)}">${iconSvg("phone")} Llamar</a>`);
  if (p.email) contacts.push(`<a class="btn btn-secondary" href="mailto:${escapeHtml(p.email)}">${iconSvg("mail")} Correo</a>`);
  if (p.linkedin)
    contacts.push(
      `<a class="btn btn-secondary" href="${escapeHtml(p.linkedin)}" target="_blank" rel="noopener noreferrer">${iconSvg("linkedin")} LinkedIn</a>`,
    );
  return (
    `<main class="page"><article class="card">${avatar}` +
    `<h1 class="profile-name">${nameLines(p.nombre)}</h1>` +
    (p.titulo ? `<p class="profile-title">${escapeHtml(p.titulo)}</p>` : "") +
    `<nav class="actions" aria-label="Acciones">` +
    `<a class="btn btn-primary" href="${base}/cv">${iconSvg("file")} Ver currículum</a>` +
    `<a class="btn btn-secondary" href="${base}/cv?d=1" download>${iconSvg("download")} Descargar PDF</a>` +
    (contacts.length ? `<div class="contact-grid">${contacts.join("")}</div>` : "") +
    `<a class="btn btn-secondary" href="${base}/vcard">${iconSvg("userPlus")} Guardar contacto</a>` +
    `</nav></article></main>`
  );
}

/**
 * @param profile datos públicos del perfil, o null si no está disponible.
 * @returns el HTML y el nonce que debe llevar la CSP (style-src) de esa respuesta.
 */
export async function renderIndex(profile) {
  const nonce = randomBytes(16).toString("base64");
  let html = await loadTemplate();
  const title = profile ? (profile.titulo ? `${profile.nombre} · ${profile.titulo}` : profile.nombre) : "Perfil no disponible";
  html = html.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${escapeHtml(title)}</title>`);
  // Color de acento: hoja con nonce (la CSP no permite style="" en línea ni <style> sin nonce).
  const accentStyle = profile
    ? `<style nonce="${nonce}">:root{--accent:${profile.acento};--accent-contrast:${contrastColor(profile.acento)}}</style>\n    `
    : "";
  const head = accentStyle + (profile ? metaTags(profile) : "");
  const ssr = profile ? cardHtml(profile) : NOT_AVAILABLE_HTML;
  const data = `<script type="application/json" id="nfc-profile">${safeJson(profile ? { profile } : { missing: true })}</script>`;
  // Las marcas <!--nfc-…--> están en client/cv.html; si faltaran, se inserta por etiquetas.
  html = html.includes("<!--nfc-head-->")
    ? html.replace("<!--nfc-head-->", () => head)
    : html.replace("</head>", () => `${head}\n  </head>`);
  html = html.includes("<!--nfc-ssr-->") ? html.replace("<!--nfc-ssr-->", () => ssr) : html;
  html = html.includes("<!--nfc-data-->")
    ? html.replace("<!--nfc-data-->", () => data)
    : html.replace("</body>", () => `${data}\n  </body>`);
  return { html, nonce };
}
