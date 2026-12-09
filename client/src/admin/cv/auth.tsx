import { createContext, useContext, useEffect, useState } from "react";
import { ApiError, api } from "../../lib/api";

type Ctx = { expired: () => void };
const AuthContext = createContext<Ctx>({ expired: () => {} });
export const AuthProvider = AuthContext.Provider;
export const useAuth = () => useContext(AuthContext);

type LoadState<T> = { data: T | null; error: string | null; notFound: boolean; loading: boolean };

/** Carga un recurso de la API. Si la sesión caducó (401) avisa al panel para volver al login. */
export function useLoad<T>(url: string | null): LoadState<T> & { reload: () => void } {
  const { expired } = useAuth();
  const [state, setState] = useState<LoadState<T>>({ data: null, error: null, notFound: false, loading: true });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    api
      .get<T>(url)
      .then((data) => {
        if (!cancelled) setState({ data, error: null, notFound: false, loading: false });
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        if (e instanceof ApiError && e.status === 401) expired();
        const status = e instanceof ApiError ? e.status : 0;
        setState({ data: null, error: e instanceof Error ? e.message : "Error", notFound: status === 404, loading: false });
      });
    return () => {
      cancelled = true;
    };
  }, [url, tick, expired]);

  return { ...state, reload: () => setTick((t) => t + 1) };
}
