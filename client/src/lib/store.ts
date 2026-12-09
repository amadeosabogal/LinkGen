// Capa de datos de los links de negocios, con dos modos y la misma interfaz:
//  · local → localStorage (para probar sin servidor)
//  · api   → tu API (carpeta service/) conectada a SQL Server; lo que publicas lo ve todo el mundo
import { api, ApiError, setCsrf } from './api';
import type { Row, SiteData } from './types';

// Dirección de la API para las páginas públicas (negocio.tudominio.com).
// El panel llama siempre a /api de su propio dominio, para que la cookie de sesión funcione.
const API = ((import.meta.env.VITE_API_URL as string | undefined) ?? '').trim().replace(/\/+$/, '');
export const remote = Boolean(API);
export const mode: 'local' | 'api' = remote ? 'api' : 'local';

const LS_KEY = 'linkgen.sites.v1';
type Local = Record<string, { data: SiteData; updated_at: string }>;
const readLocal = (): Local => {
  try { return JSON.parse(localStorage.getItem(LS_KEY) ?? '{}') as Local; } catch { return {}; }
};
const writeLocal = (o: Local) => localStorage.setItem(LS_KEY, JSON.stringify(o));

export interface User { email: string }
type Me = User & { csrf: string };

const path = (slug: string) => `/api/admin/sites/${encodeURIComponent(slug)}`;

export const Store = {
  /** Público: lo usa la página del cliente. */
  async get(slug: string): Promise<SiteData | null> {
    if (!remote) return readLocal()[slug]?.data ?? null;
    const r = await fetch(`${API}/api/sites/${encodeURIComponent(slug)}`);
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`Error ${r.status}`);
    return ((await r.json()) as { data: SiteData }).data;
  },

  async user(): Promise<User | null> {
    if (!remote) return { email: 'modo prueba' };
    try {
      const me = await api.get<Me>('/api/admin/me');
      setCsrf(me.csrf);
      return me;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return null;
      throw e;
    }
  },
  async signIn(email: string, password: string, code: string): Promise<User> {
    const me = await api.post<Me>('/api/admin/login', { email, password, code });
    setCsrf(me.csrf);
    return me;
  },
  async signOut() {
    await api.post('/api/admin/logout');
  },

  async list(): Promise<Row[]> {
    if (!remote) {
      return Object.entries(readLocal())
        .map(([slug, r]) => ({ slug, data: r.data, updated_at: r.updated_at }))
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    }
    return api.get<Row[]>('/api/admin/sites');
  },
  async exists(slug: string): Promise<boolean> {
    if (!remote) return Boolean(readLocal()[slug]);
    return (await api.get<{ exists: boolean }>(`${path(slug)}/exists`)).exists;
  },
  async save(slug: string, data: SiteData, oldSlug: string) {
    if (!remote) {
      const all = readLocal();
      if (oldSlug && oldSlug !== slug) delete all[oldSlug];
      all[slug] = { data, updated_at: new Date().toISOString() };
      writeLocal(all);
      return;
    }
    await api.put(path(slug), { data, oldSlug });
  },
  async remove(slug: string) {
    if (!remote) {
      const all = readLocal();
      delete all[slug];
      writeLocal(all);
      return;
    }
    await api.del(path(slug));
  }
};
