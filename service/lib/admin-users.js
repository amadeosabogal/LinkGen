// Acceso a datos del administrador (login, contraseña y 2FA).
import { query, sql } from "./db.js";

// Se usa la tabla Usuarios de LinkGen (así cada link sigue siendo de su dueño).
const COLUMNS =
  "Id AS id, Correo AS email, ClaveHash AS password_hash, TotpSecreto AS totp_secret, TotpActivo AS totp_enabled, TotpUltimoPaso AS totp_last_step";
export async function getAdminByEmail(email) {
  const rows = await query(`SELECT TOP (1) ${COLUMNS} FROM dbo.Usuarios WHERE Correo = @email`, {
    email: [sql.NVarChar(254), email],
  });
  return rows[0] ?? null;
}

export async function getAdminById(id) {
  const rows = await query(`SELECT TOP (1) ${COLUMNS} FROM dbo.Usuarios WHERE Id = @id`, {
    id: [sql.Int, id],
  });
  return rows[0] ?? null;
}

export const lastStepOf = (u) => (u.totp_last_step === null || u.totp_last_step === undefined ? null : Number(u.totp_last_step));
export async function setPasswordHash(id, passwordHash) {
  await query(`UPDATE dbo.Usuarios SET ClaveHash = @hash WHERE Id = @id`, {
    id: [sql.Int, id],
    hash: [sql.NVarChar(255), passwordHash],
  });
}

/** Guarda un secreto 2FA nuevo SIN activarlo todavía (se activa al confirmar un código). */
export async function savePendingTotp(id, encryptedSecret) {
  await query(`UPDATE dbo.Usuarios SET TotpSecreto = @secret, TotpActivo = 0, TotpUltimoPaso = NULL WHERE Id = @id`, {
    id: [sql.Int, id],
    secret: [sql.VarChar(255), encryptedSecret],
  });
}

export async function enableTotp(id, step) {
  await query(`UPDATE dbo.Usuarios SET TotpActivo = 1, TotpUltimoPaso = @step WHERE Id = @id`, {
    id: [sql.Int, id],
    step: [sql.BigInt, step],
  });
}

export async function markTotpStep(id, step) {
  await query(`UPDATE dbo.Usuarios SET TotpUltimoPaso = @step WHERE Id = @id`, {
    id: [sql.Int, id],
    step: [sql.BigInt, step],
  });
}

export async function disableTotp(id) {
  await query(`UPDATE dbo.Usuarios SET TotpActivo = 0, TotpSecreto = NULL, TotpUltimoPaso = NULL WHERE Id = @id`, {
    id: [sql.Int, id],
  });
}

export async function deleteSessionsOf(userId) {
  await query(`DELETE FROM dbo.admin_sessions WHERE user_id = @id`, { id: [sql.Int, userId] });
}
