/* =====================================================================
   LinkGen · esquema para SQL Server. Idempotente: se puede ejecutar
   varias veces y sobre una base de LinkGen que ya tenga datos.
   Uso:  npm run setup-db
   ===================================================================== */

/* ---------- Usuarios del panel --------------------------------------- */
IF OBJECT_ID(N'dbo.Usuarios', N'U') IS NULL
CREATE TABLE dbo.Usuarios (
  Id        INT IDENTITY(1,1) PRIMARY KEY,
  Correo    NVARCHAR(255) NOT NULL,
  ClaveHash NVARCHAR(255) NOT NULL,
  CreadoEn  DATETIME2 NOT NULL CONSTRAINT DF_Usuarios_CreadoEn DEFAULT SYSUTCDATETIME(),
  CONSTRAINT UQ_Usuarios_Correo UNIQUE (Correo)
);
GO

/* Las contraseñas argon2 son más largas que las bcrypt. */
IF COL_LENGTH(N'dbo.Usuarios', N'ClaveHash') < 510
  ALTER TABLE dbo.Usuarios ALTER COLUMN ClaveHash NVARCHAR(255) NOT NULL;
GO

/* Verificación en dos pasos */
IF COL_LENGTH(N'dbo.Usuarios', N'TotpSecreto') IS NULL
  ALTER TABLE dbo.Usuarios ADD TotpSecreto VARCHAR(255) NULL;
GO
IF COL_LENGTH(N'dbo.Usuarios', N'TotpActivo') IS NULL
  ALTER TABLE dbo.Usuarios ADD TotpActivo BIT NOT NULL CONSTRAINT DF_Usuarios_TotpActivo DEFAULT (0);
GO
IF COL_LENGTH(N'dbo.Usuarios', N'TotpUltimoPaso') IS NULL
  ALTER TABLE dbo.Usuarios ADD TotpUltimoPaso BIGINT NULL;
GO

/* ---------- Sesiones del panel (se guarda el SHA-256 del token) ------ */
IF OBJECT_ID(N'dbo.admin_sessions', N'U') IS NULL
CREATE TABLE dbo.admin_sessions (
  id          CHAR(64) NOT NULL CONSTRAINT PK_admin_sessions PRIMARY KEY,
  user_id     INT NOT NULL
    CONSTRAINT FK_admin_sessions_users REFERENCES dbo.Usuarios (Id) ON DELETE CASCADE,
  csrf_token  CHAR(64) NOT NULL,
  created_at  DATETIME2(0) NOT NULL CONSTRAINT DF_admin_sessions_created DEFAULT (SYSUTCDATETIME()),
  expires_at  DATETIME2(0) NOT NULL
);
GO

/* ---------- Links de negocios ---------------------------------------- */
IF OBJECT_ID(N'dbo.Sitios', N'U') IS NULL
CREATE TABLE dbo.Sitios (
  Enlace        NVARCHAR(40)  NOT NULL PRIMARY KEY,
  Datos         NVARCHAR(MAX) NOT NULL,
  UsuarioId     INT           NOT NULL,
  CreadoEn      DATETIME2     NOT NULL CONSTRAINT DF_Sitios_CreadoEn DEFAULT SYSUTCDATETIME(),
  ActualizadoEn DATETIME2     NOT NULL CONSTRAINT DF_Sitios_ActualizadoEn DEFAULT SYSUTCDATETIME(),
  CONSTRAINT CK_Sitios_Json CHECK (ISJSON(Datos) = 1),
  CONSTRAINT FK_Sitios_Usuario FOREIGN KEY (UsuarioId) REFERENCES dbo.Usuarios(Id) ON DELETE CASCADE
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Sitios_Usuario' AND object_id = OBJECT_ID(N'dbo.Sitios'))
  CREATE INDEX IX_Sitios_Usuario ON dbo.Sitios (UsuarioId, ActualizadoEn DESC);
GO

/* ---------- Currículums ---------------------------------------------- */
IF OBJECT_ID(N'dbo.profiles', N'U') IS NULL
CREATE TABLE dbo.profiles (
  id            INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_profiles PRIMARY KEY,
  /* Colación binaria: comparación exacta y sensible a mayúsculas. */
  slug          VARCHAR(64) COLLATE Latin1_General_100_BIN2 NOT NULL,
  nombre        NVARCHAR(120) NOT NULL,
  titulo        NVARCHAR(160) NOT NULL,
  /* Solo el nombre aleatorio del archivo, nunca una ruta. */
  foto_path     VARCHAR(64)   NULL,
  telefono      VARCHAR(20)   NULL,
  whatsapp      VARCHAR(20)   NULL,
  email         NVARCHAR(254) NULL,
  linkedin      NVARCHAR(300) NULL,
  color_acento  CHAR(7)       NULL,
  pdf_path      VARCHAR(64)   NOT NULL,
  activo        BIT           NOT NULL CONSTRAINT DF_profiles_activo   DEFAULT (1),
  created_at    DATETIME2(0)  NOT NULL CONSTRAINT DF_profiles_created  DEFAULT (SYSUTCDATETIME()),
  updated_at    DATETIME2(0)  NOT NULL CONSTRAINT DF_profiles_updated  DEFAULT (SYSUTCDATETIME()),
  CONSTRAINT CK_profiles_slug CHECK (LEN(slug) >= 10)
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_profiles_slug' AND object_id = OBJECT_ID(N'dbo.profiles'))
  CREATE UNIQUE INDEX UX_profiles_slug ON dbo.profiles (slug);
GO

IF OBJECT_ID(N'dbo.visits', N'U') IS NULL
CREATE TABLE dbo.visits (
  id          BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_visits PRIMARY KEY,
  profile_id  INT NOT NULL
    CONSTRAINT FK_visits_profiles REFERENCES dbo.profiles (id) ON DELETE CASCADE,
  fecha       DATETIME2(0) NOT NULL CONSTRAINT DF_visits_fecha DEFAULT (SYSUTCDATETIME()),
  tipo        VARCHAR(10) NOT NULL,
  user_agent  VARCHAR(60) NULL,
  pais        CHAR(2)     NULL,
  CONSTRAINT CK_visits_tipo CHECK (tipo IN ('perfil', 'ver', 'descargar', 'contacto'))
  /* No se guarda la IP, ni completa ni parcial. */
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_visits_profile_fecha' AND object_id = OBJECT_ID(N'dbo.visits'))
  CREATE INDEX IX_visits_profile_fecha ON dbo.visits (profile_id, fecha DESC) INCLUDE (tipo);
GO
