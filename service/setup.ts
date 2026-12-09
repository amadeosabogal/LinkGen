// Crea la base de datos y sus tablas (db/schema.sql). Es seguro ejecutarlo varias veces.
import { readFile } from 'node:fs/promises';
import { dbConfig, DB_NAME, sql } from './db.js';

async function main() {
  // 1) Base de datos (se crea desde "master")
  const master = await new sql.ConnectionPool(dbConfig('master')).connect();
  await master.request().query(`IF DB_ID(N'${DB_NAME}') IS NULL CREATE DATABASE [${DB_NAME}];`);
  await master.close();
  console.log(`✔ Base de datos "${DB_NAME}" lista`);

  // 2) Tablas. "GO" separa lotes (lo entienden sqlcmd y SSMS, no el servidor).
  const script = await readFile(new URL('./db/schema.sql', import.meta.url), 'utf8');
  const pool = await new sql.ConnectionPool(dbConfig(DB_NAME)).connect();
  for (const batch of script.split(/^\s*GO\s*$/gim).map((b) => b.trim()).filter(Boolean)) {
    await pool.request().batch(batch);
  }

  const t = await pool.request().query(
    `SELECT TABLE_NAME, STRING_AGG(COLUMN_NAME, ', ') AS Columnas
     FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = 'dbo' GROUP BY TABLE_NAME ORDER BY TABLE_NAME`
  );
  for (const r of t.recordset) console.log(`  ${r.TABLE_NAME}: ${r.Columnas}`);
  await pool.close();
}

main().catch((e) => {
  console.error('✖ No pude preparar la base de datos:', e instanceof Error ? e.message : e);
  process.exit(1);
});
