import { z } from "zod";
import { HEX_COLOR_RE, normalizeLinkedin, normalizePhone } from "./format.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const phone = z
  .string()
  .trim()
  .max(40, "Demasiado largo")
  .refine((v) => normalizePhone(v) !== null, "Usa formato internacional, p. ej. +52 55 1234 5678")
  .transform((v) => normalizePhone(v) ?? "");
export const profileSchema = z.object({
  nombre: z.string().trim().min(2, "Escribe el nombre completo").max(120, "Máximo 120 caracteres"),
  // Opcional: vacío = la tarjeta no muestra título.
  titulo: z.string().trim().max(160, "Máximo 160 caracteres"),
  telefono: phone,
  whatsapp: phone,
  email: z
    .string()
    .trim()
    .max(254, "Demasiado largo")
    .refine((v) => v === "" || EMAIL_RE.test(v), "Correo no válido")
    .transform((v) => v.toLowerCase()),
  linkedin: z
    .string()
    .trim()
    .max(300, "Demasiado largo")
    .refine((v) => normalizeLinkedin(v) !== null, "Debe ser un enlace de linkedin.com (p. ej. linkedin.com/in/usuario)")
    .transform((v) => normalizeLinkedin(v) ?? ""),
  color_acento: z
    .string()
    .trim()
    .refine((v) => v === "" || HEX_COLOR_RE.test(v), "Color no válido")
    .transform((v) => v.toLowerCase()),
});

const FIELDS = ["nombre", "titulo", "telefono", "whatsapp", "email", "linkedin", "color_acento"];
/** Interpreta los campos de texto de un formulario (JSON o multipart). */
export function parseProfileForm(body) {
  const raw = {};
  for (const field of FIELDS) raw[field] = typeof body[field] === "string" ? body[field] : "";
  // "Usar el color por defecto" anula el selector de color.
  const useDefault = body.acento_defecto;
  if (useDefault && useDefault !== "false" && useDefault !== "0") raw.color_acento = "";
  const parsed = profileSchema.safeParse(raw);
  if (parsed.success) return { ok: true, data: parsed.data, values: raw };
  const errors = {};
  for (const issue of parsed.error.issues) {
    const key = String(issue.path[0] ?? "form");
    errors[key] ??= issue.message;
  }
  return { ok: false, errors, values: raw };
}
