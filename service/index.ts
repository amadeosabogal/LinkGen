// LinkGen · servicio (API): links de negocios y currículums. Escucha solo en 127.0.0.1, detrás de Nginx.
import 'dotenv/config';
import { existsSync } from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { originGuard } from './lib/auth.js';
import { clientDist, secretKey, secureCookies } from './lib/env.js';
import { adminRouter } from './routes/admin.js';
import { publicRouter } from './routes/public.js';
import { adminSitesRouter, publicSitesRouter } from './routes/sites.js';

// Falla al arrancar (y no a mitad de un inicio de sesión) si falta la clave del 2FA.
try {
  secretKey();
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}

const PORT = Number(process.env.PORT || 3101);
const HOST = process.env.HOST || '127.0.0.1';

const app = express();
app.disable('x-powered-by');
app.set('etag', false);

app.use((_req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex, nofollow',
  });
  if (secureCookies()) res.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains');
  next();
});

app.get('/api/health', (_req, res) => { res.json({ ok: true }); });

app.use(publicSitesRouter);
app.use(publicRouter);

app.use('/api/admin', (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
}, originGuard);
app.use('/api/admin/sites', adminSitesRouter); // antes que el resto: admite peticiones más grandes
app.use('/api/admin', adminRouter);

app.use((_req, res) => { res.status(404).json({ error: 'not_found' }); });

// Errores inesperados: sin detalles técnicos hacia fuera.
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const status = (err as { status?: number }).status;
  if (status && status < 500) {
    res.status(status).json({ error: 'request', message: 'La petición no es válida o es demasiado grande.' });
    return;
  }
  console.error(err);
  if (res.headersSent) return;
  res.status(500).json({ error: 'server', message: 'Error del servidor' });
});

const template = path.join(clientDist(), 'cv.html');
if (!existsSync(template)) {
  console.warn(`[aviso] No existe ${template}: los currículums (/c/…) no funcionarán hasta compilar el client.`);
}

app.listen(PORT, HOST, () => console.log(`LinkGen API escuchando en http://${HOST}:${PORT}`));
