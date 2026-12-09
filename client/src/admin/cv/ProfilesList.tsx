import { useState, type FormEvent } from "react";
import { api, errorMessage } from "../../lib/api";
import { formatDateUtc } from "../../cv/format";
import { Link, navigate, useRoute } from "../../lib/router";
import { Alert, CopyButton, Icon } from "../../cv/ui";
import { useLoad } from "./auth";
import type { ListResponse } from "./types";

const statBox = "rounded-[14px] border border-line bg-white px-3.5 py-3";
const statLabel = "text-xs tracking-wide text-muted uppercase";

export default function ProfilesList() {
  const { search } = useRoute();
  const q = search.get("q") ?? "";
  const page = Math.max(1, Number(search.get("page")) || 1);
  const { data, error, loading, reload } = useLoad<ListResponse>(`/api/admin/profiles?${new URLSearchParams({ q, page: String(page) })}`);
  const [actionError, setActionError] = useState<string | null>(null);

  const pageHref = (n: number) => `/admin/curriculums?${new URLSearchParams({ ...(q ? { q } : {}), page: String(n) })}`;

  function onSearch(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const value = String(new FormData(e.currentTarget).get("q") ?? "").trim();
    navigate(value ? `/admin/curriculums?${new URLSearchParams({ q: value })}` : "/admin/curriculums");
  }

  async function toggle(id: number, activo: boolean) {
    setActionError(null);
    try {
      await api.post(`/api/admin/profiles/${id}/active`, { activo });
      reload();
    } catch (e) {
      setActionError(errorMessage(e));
    }
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Currículums</h1>
        <Link className="btn btn-primary btn-sm" to="/admin/curriculums/new">
          <Icon name="plus" size={18} /> Nuevo perfil
        </Link>
      </div>

      {search.get("eliminado") && <Alert kind="ok">Perfil eliminado.</Alert>}
      {(error || actionError) && <Alert kind="error">{actionError ?? error}</Alert>}

      <dl className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className={statBox}>
          <dt className={statLabel}>Perfiles</dt>
          <dd className="mt-0.5 text-2xl font-bold">{data?.totals.total ?? "–"}</dd>
        </div>
        <div className={statBox}>
          <dt className={statLabel}>Activos</dt>
          <dd className="mt-0.5 text-2xl font-bold">{data?.totals.activos ?? "–"}</dd>
        </div>
      </dl>

      <form className="mb-4 flex gap-2" role="search" onSubmit={onSearch} key={q}>
        <input
          className="input min-w-0 flex-1"
          type="search"
          name="q"
          defaultValue={q}
          placeholder="Buscar por nombre, título, correo o enlace…"
          aria-label="Buscar perfiles"
          maxLength={100}
        />
        <button type="submit" className="btn btn-secondary btn-sm">
          <Icon name="search" size={18} /> Buscar
        </button>
      </form>

      {data && data.rows.length === 0 && !loading && (
        <div className="panel">
          <p className="text-muted">{q ? "No hay perfiles que coincidan con la búsqueda." : "Todavía no hay perfiles. Crea el primero con «Nuevo perfil»."}</p>
        </div>
      )}

      {data && data.rows.length > 0 && (
        <ul className="grid gap-2.5">
          {data.rows.map((p) => (
            <li className="grid gap-3 rounded-2xl border border-line bg-white px-4 py-3.5 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center sm:gap-6" key={p.id}>
              <div>
                <Link className="text-[17px] font-bold [overflow-wrap:anywhere] no-underline hover:underline" to={`/admin/curriculums/${p.id}`}>
                  {p.nombre}
                </Link>
                {p.titulo && <div className="text-muted">{p.titulo}</div>}
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px]">
                  <span className={`badge ${p.activo ? "badge-ok" : "badge-off"}`}>{p.activo ? "Activo" : "Inactivo"}</span>
                  <span className="text-muted">Creado {formatDateUtc(p.created_at)}</span>
                </div>
              </div>

              <dl className="flex gap-5">
                {[
                  ["Visitas", p.visitas],
                  ["CV vistos", p.cv_vistos],
                  ["Descargas", p.descargas],
                ].map(([label, value]) => (
                  <div className="min-w-14" key={label}>
                    <dt className="text-xs text-muted">{label}</dt>
                    <dd className="text-xl font-bold">{value}</dd>
                  </div>
                ))}
              </dl>

              <div className="flex flex-wrap gap-2">
                <CopyButton text={p.url} />
                <Link className="btn btn-secondary btn-sm" to={`/admin/curriculums/${p.id}`}>
                  <Icon name="pencil" size={18} /> Editar
                </Link>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => void toggle(p.id, !p.activo)}>
                  <Icon name="power" size={18} /> {p.activo ? "Desactivar" : "Activar"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {data && data.pages > 1 && (
        <nav className="mt-4 flex items-center justify-between" aria-label="Paginación">
          {page > 1 ? (
            <Link className="btn btn-secondary btn-sm" to={pageHref(page - 1)}>
              ← Anterior
            </Link>
          ) : (
            <span />
          )}
          <span className="text-muted">
            Página {page} de {data.pages}
          </span>
          {page < data.pages ? (
            <Link className="btn btn-secondary btn-sm" to={pageHref(page + 1)}>
              Siguiente →
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </>
  );
}
