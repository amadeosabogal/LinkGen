import { hash, verify } from "@node-rs/argon2";
import bcrypt from "bcryptjs";
import { randomHex } from "./security.js";

// argon2id con los parámetros mínimos recomendados por OWASP (19 MiB, 2 iteraciones).
const OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 };
export const hashPassword = (password) => hash(password, OPTIONS);
/** Las contraseñas creadas antes de unificar están en bcrypt; se convierten a argon2 al entrar. */
export const isLegacyHash = (passwordHash) => /^\$2[aby]\$/.test(passwordHash);

export async function verifyPassword(passwordHash, password) {
  try {
    if (isLegacyHash(passwordHash)) return await bcrypt.compare(password, passwordHash);
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

let dummyHash = null;
/**
 * Se ejecuta cuando el correo no existe, para que la respuesta tarde lo mismo
 * que con un usuario real y no se pueda deducir qué correos son válidos.
 */
export async function burnPasswordCheck(password) {
  dummyHash ??= hash(randomHex(16), OPTIONS);
  await verifyPassword(await dummyHash, password);
}
