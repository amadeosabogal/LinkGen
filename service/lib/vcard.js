// Generador de tarjetas de contacto vCard 3.0 (.vcf) compatible con iOS y Android.
import { splitName } from "./format.js";
const escape = (v) => v.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/;/g, "\\;").replace(/,/g, "\\,");
/** Pliega líneas a 75 octetos (RFC 6350 §3.2) sin cortar caracteres multibyte. */
function fold(line) {
  const encoder = new TextEncoder();
  const parts = [];
  let current = "";
  let bytes = 0;
  let limit = 75;
  for (const ch of line) {
    const size = encoder.encode(ch).length;
    if (bytes + size > limit) {
      parts.push(current);
      current = "";
      bytes = 0;
      limit = 74; // el espacio inicial de continuación ocupa 1 octeto
    }
    current += ch;
    bytes += size;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

export function buildVCard(p) {
  const { family, given } = splitName(p.nombre);
  const lines = ["BEGIN:VCARD", "VERSION:3.0", `N:${escape(family)};${escape(given)};;;`, `FN:${escape(p.nombre)}`];
  if (p.titulo) lines.push(`TITLE:${escape(p.titulo)}`);
  if (p.telefono) lines.push(`TEL;TYPE=CELL:${p.telefono}`);
  if (p.whatsapp && p.whatsapp !== p.telefono) lines.push(`TEL;TYPE=CELL:${p.whatsapp}`);
  if (p.email) lines.push(`EMAIL;TYPE=INTERNET:${escape(p.email)}`);
  if (p.linkedin) lines.push(`URL;TYPE=LinkedIn:${p.linkedin}`);
  if (p.url) lines.push(`URL;TYPE=Curriculum:${p.url}`);
  if (p.photoJpeg?.length) lines.push(`PHOTO;ENCODING=b;TYPE=JPEG:${p.photoJpeg.toString("base64")}`);
  lines.push("END:VCARD");
  return lines.map(fold).join("\r\n") + "\r\n";
}
