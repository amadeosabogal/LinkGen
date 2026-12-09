# LinkGen

Páginas para tus clientes desde un solo panel:

- **Negocios:** página de links (tipo Linktree) en `negocio.woditek.com`.
- **Currículums:** página con el CV de una persona en `cv.woditek.com/c/nombre-código`, pensada para tarjetas NFC.

## Estructura

```
LinkGen/
├─ client/    index.html → páginas de negocios y panel (/admin)
│             cv.html    → página pública del currículum (src/cv/)
│             Vite · React · TypeScript · Tailwind. Se compila a client/dist y Nginx lo sirve.
└─ service/   API en Node (Express) + SQL Server. PM2 la mantiene corriendo en 127.0.0.1:3101.
              routes/sites.js (negocios) · routes/public.js (currículums) · routes/admin.js (sesión y perfiles)
```

```
negocio.woditek.com ─► Nginx ─► client/dist            ─┐
api.woditek.com     ─► Nginx ─► service (datos públicos) │
admin.woditek.com   ─► Nginx ─► client/dist + /api/     ─┼─► SQL Server, base "LinkGen"
cv.woditek.com      ─► Nginx ─► /c/… al service         ─┘   + carpeta STORAGE_DIR (PDF y fotos)
```

Publicar un negocio o crear un currículum solo guarda datos: **no hay que tocar Nginx ni Cloudflare por cada cliente**.

Base de datos (`service/db/schema.sql`): `Usuarios`, `admin_sessions`, `Sitios` (negocios), `profiles` y `visits` (currículums).

---

## 1) En tu computadora

Necesitas Node.js 20.9+ y un SQL Server accesible.

```bash
npm run install:all
```

Configura `service/.env` (copia `service/.env.example`) y `client/.env`:
```
VITE_API_URL=http://localhost:3101
VITE_BASE_DOMAIN=woditek.com
```

Prepara las tablas y tu usuario (una vez; contraseña de 12 caracteres o más):
```bash
npm --prefix service run setup-db
npm --prefix service run create-admin -- tu@correo.com TuContraseñaLarga
```

En dos terminales:
```bash
npm run dev:service
```
```bash
npm run dev:client
```

Panel: <http://localhost:5173/admin>. Un negocio: `http://localhost:5173/?c=nombre`. Un currículum: `http://localhost:5173/c/enlace` (los PDF y la vista del servidor necesitan `npm run build` una vez).

## 2) Publicar en el VPS (Nginx + PM2)

Carpeta `/var/www/LinkGen`, API en el puerto 3101.

### A. DNS en Cloudflare
- `*` → registro `A`, `89.117.58.11`, **nube naranja (Proxied)**. Cubre `admin`, `cv` y los negocios. **`cv` hoy tiene su propio certificado de certbot, así que su registro está en gris.** Con el bloque único tiene que pasar a **naranja** (o borrarse, para que lo cubra el `*`): el certificado de origen de Cloudflare solo es válido detrás de la nube naranja. Hazlo **antes** de cambiar Nginx (ver el orden en la sección 3). Los enlaces de las tarjetas no cambian, porque el nombre es el mismo. Si `admin` tiene registro propio, igual.
- `api` → registro `A`, `89.117.58.11`, nube naranja.

### B. La API (`service/`)

Primera instalación:
```bash
cd /var/www/LinkGen/service
npm install
cp .env.example .env && nano .env
npm run setup-db
npm run create-admin -- tu@correo.com TuContraseñaLarga
pm2 start npm --name linkgen-api -- start
pm2 save
```

Valores de producción en `.env`:
```
PORT=3101
APP_SECRET=            # openssl rand -hex 32
PANEL_URL=https://admin.woditek.com
CV_URL=https://cv.woditek.com
STORAGE_DIR=/var/lib/linkgen/storage
```

Prueba: `curl http://127.0.0.1:3101/api/health` → `{"ok":true}`.

### C. La página (`client/`)

```bash
cd /var/www/LinkGen/client
npm install
npm run build
```

### D. Certificado de origen de Cloudflare

Un solo certificado cubre `*.woditek.com` (la API y todos los clientes). Es gratis y dura 15 años.

1. Cloudflare → tu dominio → **SSL/TLS → Origin Server → Create Certificate**.
2. RSA 2048, hostnames `*.woditek.com` y `woditek.com`, 15 años.
3. Guarda los dos textos en el VPS (la clave privada solo se muestra una vez y **nunca** se comparte):
   ```bash
   mkdir -p /etc/ssl/cloudflare
   nano /etc/ssl/cloudflare/woditek.pem     # Origin Certificate
   nano /etc/ssl/cloudflare/woditek.key     # Private Key
   chmod 600 /etc/ssl/cloudflare/woditek.key
   ```
4. En Cloudflare, **SSL/TLS → Overview** debe estar en **Full** o **Full (strict)**.

Este certificado solo funciona detrás del proxy de Cloudflare (nube naranja).

### E. Nginx

Antes, haz copias `.bak` de los archivos que vas a tocar.

**`/etc/nginx/sites-available/frontend`**: un solo bloque atiende los negocios, el panel (`admin`) y los currículums (`cv`). En ese archivo hay que hacer dos cambios:

1. **Reemplazar** la sección «LINKGEN: cualquier \*.woditek.com» (sus dos `server { … }`) por el bloque de abajo.
2. **Borrar** la sección «NFC-CV (cv.woditek.com)» del final del archivo, completa: `limit_req_zone nfc_public`, `limit_req_zone nfc_admin`, `limit_req_status 429;`, el `map $uri $nfc_cache_control` y sus dos `server { … }`. Mientras exista, un nombre exacto tiene prioridad sobre el comodín.

No toques `nfc.woditek.com` (la landing de `/var/www/nfc/public`): es otro proyecto y no tiene relación con NFC-CV.

```nginx
# LINKGEN: cualquier *.woditek.com (negocios, admin y cv)
# Los server_name exactos de tus otros sitios tienen prioridad sobre este comodín.

# Límite de peticiones por IP para los currículums (contra adivinar enlaces)
limit_req_zone $binary_remote_addr zone=cv_public:10m rate=30r/m;

server {
    listen 80;
    server_name *.woditek.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    server_name *.woditek.com;

    root /var/www/LinkGen/client/dist;
    index index.html;
    client_max_body_size 11m;          # PDF + foto de un currículum

    ssl_certificate /etc/ssl/cloudflare/woditek.pem;
    ssl_certificate_key /etc/ssl/cloudflare/woditek.key;

    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;

    # Currículums: /c/… y sus archivos
    location ~ ^/(c|api/public)/ {
        limit_req zone=cv_public burst=20 nodelay;
        limit_req_status 429;
        proxy_pass http://127.0.0.1:3101;
    }

    # API del panel: va en el mismo dominio para que funcione la sesión
    location /api/ {
        proxy_pass http://127.0.0.1:3101;
    }

    location /admin {
        # El panel antiguo de NFC-CV estaba en cv.woditek.com/admin
        if ($host = cv.woditek.com) { return 301 https://admin.woditek.com$request_uri; }
        try_files $uri /index.html;
        add_header X-Frame-Options "DENY";
    }

    location /assets/ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }

    location / {
        try_files $uri /index.html;
    }
}
```

**`/etc/nginx/sites-available/app-backend`**: el bloque de `api.woditek.com` (datos públicos de los negocios). Si ya lo tienes, no cambia.

```nginx
# LINKGEN API: api.woditek.com (puerto 3101)
server {
    listen 80;
    server_name api.woditek.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    server_name api.woditek.com;

    # Los logos de los negocios viajan dentro de la petición
    client_max_body_size 5M;

    ssl_certificate /etc/ssl/cloudflare/woditek.pem;
    ssl_certificate_key /etc/ssl/cloudflare/woditek.key;

    location / {
        proxy_pass http://127.0.0.1:3101;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

**IP real de los visitantes.** Detrás de Cloudflare, Nginx ve la IP de Cloudflare, y el límite de intentos bloquearía a varias personas a la vez. Primero comprueba que no tengas ya una configuración parecida (`sudo grep -rn real_ip /etc/nginx`; si no sale nada, sigue). Se corrige una sola vez, y solo afecta a las peticiones que llegan desde Cloudflare:

```bash
(curl -s https://www.cloudflare.com/ips-v4; echo; curl -s https://www.cloudflare.com/ips-v6; echo) | grep . | sed 's/.*/set_real_ip_from &;/' | sudo tee /etc/nginx/conf.d/cloudflare-realip.conf
echo "real_ip_header CF-Connecting-IP;" | sudo tee -a /etc/nginx/conf.d/cloudflare-realip.conf
```

Valida y recarga (si `nginx -t` falla, no recargues y vuelve a la copia `.bak`):
```bash
sudo nginx -t
sudo systemctl reload nginx
```

### F. Usarlo
1. Abre `https://admin.woditek.com/admin` e inicia sesión.
2. **Negocios** → Generar nuevo link → elige el rubro → completa → **Finalizar y publicar**.
3. **Currículums** → Nuevo perfil → sube el PDF → copia el enlace y grábalo en la tarjeta con la app NFC Tools (Escribir → URL). El enlace de un currículum no cambia nunca.
4. **Seguridad** → activa la verificación en dos pasos y cambia tu contraseña cuando quieras.

## 3) Pasar de la versión anterior (negocios + NFC-CV) a esta

Las páginas de tus clientes y las tarjetas siguen funcionando durante el cambio si sigues este orden. NFC-CV está en `/var/www/nfc-cv` (pm2, puerto 3110) y sigue atendiendo hasta el paso 6.

**1. Cloudflare.** DNS: `cv` pasa a **naranja** (o bórralo si `*` ya lo cubre). SSL/TLS en **Full**. Con el bloque antiguo de `cv` todavía puesto, el sitio sigue funcionando.

**2. Copias de seguridad** (base `LinkGen`, base de NFC-CV y la carpeta de archivos):
```bash
sudo tar czf /root/nfc-cv-archivos-$(date +%F).tar.gz -C /var/lib/nfc-cv storage
sudo cp /etc/nginx/sites-available/frontend /etc/nginx/sites-available/frontend.bak
```
La base se respalda con BACKUP DATABASE (o el sistema de copias de tu SQL Server).

**3. Comprueba que NFC-CV y LinkGen usan el mismo SQL Server** (el script de importación lee la base antigua desde la nueva):
```bash
grep -E "^(DB_SERVER|DB_PORT|DB_NAME|STORAGE_DIR)=" /var/www/nfc-cv/service/.env
grep -E "^(SQLSERVER_SERVER|SQLSERVER_DATABASE)=" /var/www/LinkGen/service/.env
```
Si los puertos son distintos, avísame antes de seguir: habría que importar de otra forma.

**4. Código y servicio.**
```bash
cd /var/www/LinkGen && git pull
cd service && nano .env          # quita JWT_SECRET; agrega APP_SECRET, PANEL_URL, CV_URL y STORAGE_DIR (sección 2-B)
npm install && npm run setup-db  # agrega columnas y tablas; no borra nada
```
Pon `STORAGE_DIR=/var/lib/nfc-cv/storage`: los PDF y fotos se quedan donde están.

Importa los currículums: ejecuta `service/db/importar-nfc-cv.sql` sobre la base `LinkGen` (SSMS o `sqlcmd`; cambia `[nfc_cv]` por el nombre real de la base, el `DB_NAME` de arriba).

```bash
pm2 restart linkgen-api
cd ../client && npm install && npm run build
```
Tu correo y contraseña de LinkGen son los mismos; tendrás que volver a iniciar sesión. El usuario del panel de NFC-CV ya no se usa.

**5. Nginx** (sección 2-E): reemplaza el bloque comodín y borra la sección de NFC-CV en `frontend`.
```bash
sudo nginx -t && sudo systemctl reload nginx
```
Si `nginx -t` falla, no recargues y vuelve a la copia `frontend.bak`.

**6. Comprueba y apaga lo viejo.** Abre un enlace antiguo (`https://cv.woditek.com/c/…`), mira que se vea el currículum, el PDF y «Guardar contacto», y entra a `https://admin.woditek.com/admin`. Si todo va bien: `pm2 delete nfc-cv && pm2 save`. Puedes dejar `/var/www/nfc-cv` y la base antigua como respaldo.

## 4) Actualizar después de cambios

```bash
cd /var/www/LinkGen && git pull
```
- Si cambió `service/`: `cd service && npm install && pm2 restart linkgen-api` (y `npm run setup-db` si cambió el esquema).
- Si cambió `client/`: `cd client && npm install && npm run build`.

## Copias de seguridad

Necesitas **las dos cosas**: la base `LinkGen` y la carpeta `STORAGE_DIR`.

## Seguridad

- **Usuario `sa`:** es el administrador total de SQL Server. Usa un usuario solo para LinkGen con permisos sobre la base `LinkGen`.
- **Puerto 1435 de SQL Server:** como la API corre en el mismo VPS, ciérralo al público y usa `SQLSERVER_SERVER=localhost:1435`.
- **Contraseñas compartidas en chats:** cámbialas.
- Panel: sesión con cookie protegida (dura `SESSION_HOURS`, 12 por defecto), 2FA opcional y límite de intentos.
- Si pierdes el móvil del 2FA: `npm run create-admin -- tu@correo.com NuevaContraseñaLarga --reset-2fa`.
- Currículums: enlace aleatorio, sin listados, PDF servido solo si el perfil está activo, no se guarda la IP.
- `service/.env` y las claves de `/etc/ssl/cloudflare/` nunca se suben a Git.

## Nombres reservados

No se pueden usar como link de un cliente: `admin`, `www`, `app`, `mail`, `api`, etc., y tus subdominios actuales. La lista está en `client/src/lib/util.ts` (`RESERVED`). **Cada vez que crees un subdominio propio nuevo (con su propio bloque en Nginx), agrégalo ahí y vuelve a compilar el cliente.**

## Límites que conviene conocer

- **Vista previa al compartir un negocio:** la página se arma en el navegador, así que WhatsApp/Facebook no muestran su logo ni nombre (en los currículums sí se ve).
- **Estadísticas de visitas:** por ahora solo en los currículums.
- **PDF de la carta o de precios de un negocio:** pega el link de Google Drive/Dropbox en el botón.
- Si cambias la dirección de un link de negocio ya publicado, el anterior deja de funcionar (el panel te lo avisa).
