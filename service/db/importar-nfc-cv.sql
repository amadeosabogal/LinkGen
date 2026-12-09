/* Copia los currículums y sus visitas de la base antigua (nfc_cv) a LinkGen.
   Ejecutar UNA vez, sobre la base LinkGen, después de `npm run setup-db`, con un
   usuario que pueda leer nfc_cv. Cambia [nfc_cv] si tu base tiene otro nombre.
   Si LinkGen ya tiene currículums, no hace nada. La base antigua no se modifica.
   Los PDF y fotos no están en la base: apunta STORAGE_DIR a su carpeta. */
SET XACT_ABORT ON;
IF EXISTS (SELECT 1 FROM dbo.profiles)
BEGIN
  PRINT 'LinkGen ya tiene currículums: no se importa nada.';
  RETURN;
END

BEGIN TRANSACTION;

SET IDENTITY_INSERT dbo.profiles ON;
INSERT INTO dbo.profiles (id, slug, nombre, titulo, foto_path, telefono, whatsapp, email, linkedin, color_acento, pdf_path, activo, created_at, updated_at)
SELECT id, slug, nombre, titulo, foto_path, telefono, whatsapp, email, linkedin, color_acento, pdf_path, activo, created_at, updated_at
  FROM [nfc_cv].dbo.profiles;
SET IDENTITY_INSERT dbo.profiles OFF;

INSERT INTO dbo.visits (profile_id, fecha, tipo, user_agent, pais)
SELECT profile_id, fecha, tipo, user_agent, pais FROM [nfc_cv].dbo.visits ORDER BY id;

COMMIT TRANSACTION;

SELECT (SELECT COUNT(*) FROM dbo.profiles) AS curriculums, (SELECT COUNT(*) FROM dbo.visits) AS visitas;
