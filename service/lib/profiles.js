// Acceso a datos de perfiles y visitas (todas las consultas parametrizadas).
import { isDuplicateKey, query, sql } from "./db.js";
import { generateSlug } from "./security.js";

const COLUMNS =
  "id, slug, nombre, titulo, foto_path, telefono, whatsapp, email, linkedin, color_acento, pdf_path, activo, created_at, updated_at";
const orNull = (v) => (v ? v : null);
// ---------------------------------------------------------------------------
// Lectura
// ---------------------------------------------------------------------------
export async function getActiveProfileBySlug(slug) {
  const rows = await query(`SELECT TOP (1) ${COLUMNS} FROM dbo.profiles WHERE slug = @slug AND activo = 1`, {
    slug: [sql.VarChar(64), slug],
  });
  return rows[0] ?? null;
}

export async function getProfileById(id) {
  const rows = await query(`SELECT TOP (1) ${COLUMNS} FROM dbo.profiles WHERE id = @id`, {
    id: [sql.Int, id],
  });
  return rows[0] ?? null;
}

const escapeLike = (q) => q.replace(/[\\%_[]/g, (c) => `\\${c}`);
export async function listProfiles(opts) {
  const like = opts.q ? `%${escapeLike(opts.q)}%` : null;
  const where = `(@like IS NULL
      OR p.nombre LIKE @like ESCAPE '\\'
      OR p.titulo LIKE @like ESCAPE '\\'
      OR p.email  LIKE @like ESCAPE '\\'
      OR p.slug   LIKE @like ESCAPE '\\')`;
  const likeParam = { like: [sql.NVarChar(300), like] };
  const rows = await query(
    `SELECT p.id, p.slug, p.nombre, p.titulo, p.activo, p.created_at,
            ISNULL(v.perfil, 0) AS visitas, ISNULL(v.ver, 0) AS cv_vistos, ISNULL(v.descargar, 0) AS descargas
       FROM dbo.profiles p
       OUTER APPLY (
         SELECT SUM(CASE WHEN tipo = 'perfil'    THEN 1 ELSE 0 END) AS perfil,
                SUM(CASE WHEN tipo = 'ver'       THEN 1 ELSE 0 END) AS ver,
                SUM(CASE WHEN tipo = 'descargar' THEN 1 ELSE 0 END) AS descargar
           FROM dbo.visits WHERE profile_id = p.id
       ) v
      WHERE ${where}
      ORDER BY p.created_at DESC, p.id DESC
     OFFSET @offset ROWS FETCH NEXT @take ROWS ONLY`,
    { ...likeParam, offset: [sql.Int, (opts.page - 1) * opts.pageSize], take: [sql.Int, opts.pageSize] },
  );
  const count = await query(`SELECT COUNT(*) AS total FROM dbo.profiles p WHERE ${where}`, likeParam);
  return { rows, total: count[0]?.total ?? 0 };
}

export async function getTotals() {
  const rows = await query(`SELECT COUNT(*) AS total, ISNULL(SUM(CASE WHEN activo = 1 THEN 1 ELSE 0 END), 0) AS activos FROM dbo.profiles`);
  return rows[0] ?? { total: 0, activos: 0 };
}

export async function getVisitStats(profileId) {
  const rows = await query(`SELECT tipo, COUNT(*) AS total FROM dbo.visits WHERE profile_id = @id GROUP BY tipo`, {
    id: [sql.Int, profileId],
  });
  const by = (t) => rows.find((r) => r.tipo === t)?.total ?? 0;
  return { perfil: by("perfil"), ver: by("ver"), descargar: by("descargar"), contacto: by("contacto") };
}

export async function getRecentVisits(profileId, limit = 12) {
  return query(
    `SELECT TOP (@limit) fecha, tipo, user_agent, pais FROM dbo.visits
      WHERE profile_id = @id ORDER BY fecha DESC, id DESC`,
    { id: [sql.Int, profileId], limit: [sql.Int, limit] },
  );
}

// ---------------------------------------------------------------------------
// Escritura
// ---------------------------------------------------------------------------
/** Crea el perfil con un slug aleatorio único (reintenta si hubiera colisión). */
export async function createProfile(data) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const slug = generateSlug(data.nombre);
    try {
      const rows = await query(
        `INSERT INTO dbo.profiles (slug, nombre, titulo, foto_path, telefono, whatsapp, email, linkedin, color_acento, pdf_path)
         OUTPUT INSERTED.id
         VALUES (@slug, @nombre, @titulo, @foto_path, @telefono, @whatsapp, @email, @linkedin, @color_acento, @pdf_path)`,
        {
          slug: [sql.VarChar(64), slug],
          nombre: [sql.NVarChar(120), data.nombre],
          titulo: [sql.NVarChar(160), data.titulo],
          foto_path: [sql.VarChar(64), data.foto_path],
          telefono: [sql.VarChar(20), orNull(data.telefono)],
          whatsapp: [sql.VarChar(20), orNull(data.whatsapp)],
          email: [sql.NVarChar(254), orNull(data.email)],
          linkedin: [sql.NVarChar(300), orNull(data.linkedin)],
          color_acento: [sql.Char(7), orNull(data.color_acento)],
          pdf_path: [sql.VarChar(64), data.pdf_path],
        },
      );
      return { id: rows[0].id, slug };
    } catch (err) {
      if (!isDuplicateKey(err)) throw err;
    }
  }
  throw new Error("No se pudo generar un slug único.");
}

/** Actualiza los datos. El slug NO se toca nunca: la tarjeta NFC sigue funcionando. */
export async function updateProfile(id, data) {
  await query(
    `UPDATE dbo.profiles
        SET nombre = @nombre, titulo = @titulo, foto_path = @foto_path, telefono = @telefono,
            whatsapp = @whatsapp, email = @email, linkedin = @linkedin, color_acento = @color_acento,
            pdf_path = @pdf_path, updated_at = SYSUTCDATETIME()
      WHERE id = @id`,
    {
      id: [sql.Int, id],
      nombre: [sql.NVarChar(120), data.nombre],
      titulo: [sql.NVarChar(160), data.titulo],
      foto_path: [sql.VarChar(64), data.foto_path],
      telefono: [sql.VarChar(20), orNull(data.telefono)],
      whatsapp: [sql.VarChar(20), orNull(data.whatsapp)],
      email: [sql.NVarChar(254), orNull(data.email)],
      linkedin: [sql.NVarChar(300), orNull(data.linkedin)],
      color_acento: [sql.Char(7), orNull(data.color_acento)],
      pdf_path: [sql.VarChar(64), data.pdf_path],
    },
  );
}

export async function setActive(id, activo) {
  await query(`UPDATE dbo.profiles SET activo = @activo, updated_at = SYSUTCDATETIME() WHERE id = @id`, {
    id: [sql.Int, id],
    activo: [sql.Bit, activo],
  });
}

/** Elimina el perfil (y sus visitas, por ON DELETE CASCADE). Devuelve los archivos a borrar. */
export async function deleteProfile(id) {
  const rows = await query(`DELETE FROM dbo.profiles OUTPUT DELETED.pdf_path, DELETED.foto_path WHERE id = @id`, { id: [sql.Int, id] });
  return rows[0] ?? null;
}

export async function insertVisit(v) {
  await query(`INSERT INTO dbo.visits (profile_id, tipo, user_agent, pais) VALUES (@pid, @tipo, @ua, @pais)`, {
    pid: [sql.Int, v.profileId],
    tipo: [sql.VarChar(10), v.tipo],
    ua: [sql.VarChar(60), v.userAgent],
    pais: [sql.Char(2), v.country],
  });
}
