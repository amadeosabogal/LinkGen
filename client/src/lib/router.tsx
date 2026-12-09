// Enrutador mínimo (History API). Son pocas rutas: evita una dependencia.
import { useEffect, useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent } from "react";

const EVENT = "linkgen:navigate";

function subscribe(callback: () => void): () => void {
  window.addEventListener("popstate", callback);
  window.addEventListener(EVENT, callback);
  return () => {
    window.removeEventListener("popstate", callback);
    window.removeEventListener(EVENT, callback);
  };
}

const snapshot = () => window.location.pathname + window.location.search;

/** Ruta actual: "/admin/curriculums/5?nuevo=1". */
export function useRoute(): { pathname: string; search: URLSearchParams } {
  const value = useSyncExternalStore(subscribe, snapshot, () => "/");
  const idx = value.indexOf("?");
  return { pathname: idx < 0 ? value : value.slice(0, idx), search: new URLSearchParams(idx < 0 ? "" : value.slice(idx)) };
}

export function navigate(to: string, opts: { replace?: boolean } = {}): void {
  if (to === snapshot()) return;
  if (opts.replace) window.history.replaceState(null, "", to);
  else window.history.pushState(null, "", to);
  window.dispatchEvent(new Event(EVENT));
  window.scrollTo(0, 0);
}

/** Enlace interno: navega sin recargar (el resto de clics, con Ctrl/⌘ o botón central, se comportan como siempre). */
export function Link({ to, onClick, ...props }: { to: string } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href">) {
  const handle = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || props.target === "_blank") return;
    e.preventDefault();
    navigate(to);
  };
  return <a {...props} href={to} onClick={handle} />;
}

/** Redirige (sin añadir entrada al historial) cuando `condition` es verdadera. */
export function useRedirect(condition: boolean, to: string): void {
  useEffect(() => {
    if (condition) navigate(to, { replace: true });
  }, [condition, to]);
}
