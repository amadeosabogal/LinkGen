// Links de negocios: la página pública (negocio.woditek.com) y su gestión desde el panel.
import cors from "cors";
import express, { Router } from "express";
import { requireAdmin, requireCsrf } from "../lib/auth.js";
import { getPool, sql } from "../db.js";

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// ---- Pública: la piden los subdominios de los clientes, por eso admite cualquier origen --------
export const publicSitesRouter = Router();

publicSitesRouter.get("/api/sites/:slug", cors(), async (req, res) => {
  const slug = req.params.slug.toLowerCase();
  if (!SLUG_RE.test(slug)) {
    res.status(404).json({ error: "No existe" });
    return;
  }
  const pool = await getPool();
  const r = await pool.request().input("slug", sql.NVarChar(40), slug).query("SELECT Datos FROM dbo.Sitios WHERE Enlace = @slug");
  if (!r.recordset.length) {
    res.status(404).json({ error: "No existe" });
    return;
  }
  res.set("Cache-Control", "public, max-age=15");
  res.json({ data: JSON.parse(r.recordset[0].Datos) });
});

// ---- Panel (montado en /api/admin/sites) -------------------------------------------------------
export const adminSitesRouter = Router();
adminSitesRouter.use(requireAdmin);

adminSitesRouter.get("/", async (req, res) => {
  const pool = await getPool();
  const r = await pool
    .request()
    .input("owner", sql.Int, req.session.userId)
    .query("SELECT Enlace, Datos, ActualizadoEn FROM dbo.Sitios WHERE UsuarioId = @owner ORDER BY ActualizadoEn DESC");
  res.json(r.recordset.map((x) => ({ slug: x.Enlace, data: JSON.parse(x.Datos), updated_at: x.ActualizadoEn.toISOString() })));
});

adminSitesRouter.get("/:slug/exists", async (req, res) => {
  const pool = await getPool();
  const r = await pool
    .request()
    .input("slug", sql.NVarChar(40), req.params.slug.toLowerCase())
    .query("SELECT 1 AS x FROM dbo.Sitios WHERE Enlace = @slug");
  res.json({ exists: r.recordset.length > 0 });
});

// Los logos y fondos viajan dentro del JSON: este límite es mayor que el del resto del panel.
adminSitesRouter.put("/:slug", requireCsrf, express.json({ limit: "3mb" }), async (req, res) => {
  const slug = req.params.slug.toLowerCase();
  const oldSlug = String(req.body?.oldSlug ?? "").toLowerCase();
  const data = req.body?.data;
  if (!SLUG_RE.test(slug) || slug.length < 2 || slug.length > 40) {
    res.status(400).json({ error: "slug", message: "Nombre de link no válido" });
    return;
  }
  if (!data || typeof data !== "object" || Array.isArray(data) || !Array.isArray(data.botones) || data.botones.length > 40) {
    res.status(400).json({ error: "data", message: "Datos no válidos" });
    return;
  }
  const json = JSON.stringify(data);
  if (json.length > 2_500_000) {
    res.status(413).json({ error: "size", message: "Los datos son demasiado grandes (revisa el logo)" });
    return;
  }

  const pool = await getPool();
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    const rq = () => new sql.Request(tx);
    const save = (query) =>
      rq()
        .input("slug", sql.NVarChar(40), slug)
        .input("data", sql.NVarChar(sql.MAX), json)
        .input("owner", sql.Int, req.session.userId)
        .query(query);
    const upd = await save(
      "UPDATE dbo.Sitios SET Datos = @data, ActualizadoEn = SYSUTCDATETIME() WHERE Enlace = @slug AND UsuarioId = @owner",
    );
    if (!upd.rowsAffected[0]) await save("INSERT INTO dbo.Sitios (Enlace, Datos, UsuarioId) VALUES (@slug, @data, @owner)");
    if (oldSlug && oldSlug !== slug && SLUG_RE.test(oldSlug)) {
      await rq()
        .input("old", sql.NVarChar(40), oldSlug)
        .input("owner", sql.Int, req.session.userId)
        .query("DELETE FROM dbo.Sitios WHERE Enlace = @old AND UsuarioId = @owner");
    }
    await tx.commit();
    res.json({ ok: true });
  } catch (e) {
    await tx.rollback().catch(() => {});
    if (e?.number === 2627 || e?.number === 2601) {
      res.status(409).json({ error: "conflict", message: "Ese nombre de link ya está en uso" });
      return;
    }
    throw e;
  }
});

adminSitesRouter.delete("/:slug", requireCsrf, async (req, res) => {
  const pool = await getPool();
  await pool
    .request()
    .input("slug", sql.NVarChar(40), req.params.slug.toLowerCase())
    .input("owner", sql.Int, req.session.userId)
    .query("DELETE FROM dbo.Sitios WHERE Enlace = @slug AND UsuarioId = @owner");
  res.json({ ok: true });
});
