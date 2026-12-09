// Consultas de los módulos en JavaScript sobre el mismo pool de LinkGen (db.ts).
// Todas son parametrizadas: los valores nunca se concatenan en el SQL.
import { getPool, sql } from "../db.js";

export { sql };

export async function query(text, params = {}) {
  const pool = await getPool();
  const request = pool.request();
  for (const [name, [type, value]] of Object.entries(params)) {
    request.input(name, type, value);
  }
  const result = await request.query(text);
  return result.recordset ?? [];
}

/** Error de clave única duplicada (2601 índice único / 2627 restricción). */
export function isDuplicateKey(err) {
  const n = err?.number;
  return n === 2601 || n === 2627;
}
