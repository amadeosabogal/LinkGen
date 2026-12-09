// Crea (o cambia la contraseña de) tu usuario del panel.
// Uso:  npm run create-admin -- tu@correo.com tu-contraseña
//       npm run create-admin -- tu@correo.com tu-contraseña --reset-2fa   (si pierdes el móvil)
import { getPool, sql } from './db.js';
import { hashPassword } from './lib/password.js';

async function main() {
  const args = process.argv.slice(2);
  const reset2fa = args.includes('--reset-2fa');
  const [email, password] = args.filter((a) => a !== '--reset-2fa');
  if (!email || !password) {
    console.error('Uso: npm run create-admin -- tu@correo.com tu-contraseña [--reset-2fa]');
    process.exit(1);
  }
  if (password.length < 12 || password.length > 200) {
    console.error('La contraseña debe tener entre 12 y 200 caracteres.');
    process.exit(1);
  }
  const pool = await getPool();
  await pool.request()
    .input('email', sql.NVarChar(255), email.trim().toLowerCase())
    .input('hash', sql.NVarChar(255), await hashPassword(password))
    .input('reset', sql.Bit, reset2fa)
    .query(`
      UPDATE dbo.Usuarios
         SET ClaveHash = @hash,
             TotpActivo     = CASE WHEN @reset = 1 THEN 0 ELSE TotpActivo END,
             TotpSecreto    = CASE WHEN @reset = 1 THEN NULL ELSE TotpSecreto END,
             TotpUltimoPaso = CASE WHEN @reset = 1 THEN NULL ELSE TotpUltimoPaso END
       WHERE Correo = @email;
      IF @@ROWCOUNT = 0 INSERT INTO dbo.Usuarios (Correo, ClaveHash) VALUES (@email, @hash);
      DELETE s FROM dbo.admin_sessions s JOIN dbo.Usuarios u ON u.Id = s.user_id WHERE u.Correo = @email;
    `);
  console.log(`✔ Usuario ${email.trim().toLowerCase()} listo`);
  await pool.close();
}

main().catch((e) => {
  console.error('✖ Error:', e instanceof Error ? e.message : e);
  process.exit(1);
});
