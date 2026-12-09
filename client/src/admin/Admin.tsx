// Marco del panel: sesión, menú y las secciones (Negocios, Currículums, Seguridad).
import { useCallback, useEffect, useRef, useState } from 'react';
import NotFound from '../cv/NotFound';
import { onUnauthorized } from '../lib/api';
import { Link, navigate, useRoute } from '../lib/router';
import { mode, Store, type User } from '../lib/store';
import { AuthProvider } from './cv/auth';
import { EditProfile, NewProfile } from './cv/ProfilePages';
import ProfilesList from './cv/ProfilesList';
import { btnGhost } from './fields';
import Login from './Login';
import Negocios from './Negocios';
import Security from './Security';

export default function Admin() {
  const { pathname } = useRoute();
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [expired, setExpired] = useState(false);
  const dirty = useRef(false);

  const expire = useCallback(() => setExpired(true), []);
  const setDirty = useCallback((v: boolean) => { dirty.current = v; }, []);

  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    onUnauthorized(expire);
    Store.user().then(setUser).catch(() => setUser(null));
    return () => meta.remove();
  }, [expire]);

  useEffect(() => { document.title = 'LinkGen · Panel'; }, [pathname]);

  if (user === undefined) return null;
  if (user === null) return <Login onDone={setUser} />;

  // Los currículums necesitan servidor (archivos PDF): en modo prueba solo hay negocios.
  const local = mode === 'local';
  const path = pathname.replace(/\/+$/, '');
  const edit = path.match(/^\/admin\/curriculums\/(\d+)$/);
  const negocios = local || path === '/admin';

  async function logout() {
    if (dirty.current && !confirm('Tienes cambios sin publicar. ¿Descartarlos?')) return;
    try { await Store.signOut(); } finally {
      dirty.current = false;
      navigate('/admin', { replace: true });
      setUser(null);
    }
  }

  const tab = (to: string, label: string, on: boolean) => (
    <Link
      to={to} aria-current={on ? 'page' : undefined}
      className={`rounded-lg px-2 py-1.5 text-[13.5px] font-semibold sm:px-3 sm:text-[15px] whitespace-nowrap no-underline ${on ? 'bg-indigo-50 text-indigo-700' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'}`}
    >
      {label}
    </Link>
  );

  return (
    <AuthProvider value={{ expired: expire }}>
      <div className="min-h-screen bg-slate-100 text-[15px] text-slate-900">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-slate-200 bg-white px-3 sm:gap-3 sm:px-5">
          <div className="hidden items-center gap-2 text-[17px] font-extrabold tracking-tight sm:flex">
            <span className="size-[18px] rounded-md bg-gradient-to-br from-indigo-600 to-violet-400" />
            LinkGen
          </div>
          {local ? (
            <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[12.5px] font-semibold text-amber-800">
              Modo prueba · datos solo en este navegador
            </span>
          ) : (
            <nav className="flex min-w-0 gap-0.5 sm:gap-1 overflow-x-auto" aria-label="Principal">
              {tab('/admin', 'Negocios', negocios)}
              {tab('/admin/curriculums', 'Currículums', path.startsWith('/admin/curriculums'))}
              {tab('/admin/seguridad', 'Seguridad', path === '/admin/seguridad')}
            </nav>
          )}
          <span className="flex-1" />
          {!local && (
            <>
              <span className="hidden truncate text-[13px] text-slate-500 md:inline">{user.email}</span>
              <button type="button" className={btnGhost} onClick={() => void logout()}>Salir</button>
            </>
          )}
        </header>

        {/* Negocios sigue montado al cambiar de sección para no perder lo que se está editando. */}
        <div hidden={!negocios}><Negocios onDirty={setDirty} /></div>

        {!negocios && (
          <div className="mx-auto max-w-[1040px] px-4 pt-5 pb-14">
            {path === '/admin/curriculums' ? <ProfilesList />
              : path === '/admin/curriculums/new' ? <NewProfile />
                : edit ? <EditProfile key={edit[1]} id={Number(edit[1])} />
                  : path === '/admin/seguridad' ? <Security />
                    : <NotFound />}
          </div>
        )}
      </div>

      {expired && (
        <div className="fixed inset-0 z-50 overflow-auto">
          <Login
            message="Tu sesión caducó. Vuelve a entrar; no se pierde lo que estabas editando."
            onDone={(u) => { setUser(u); setExpired(false); }}
          />
        </div>
      )}
    </AuthProvider>
  );
}
