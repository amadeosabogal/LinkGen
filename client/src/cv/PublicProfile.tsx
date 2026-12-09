// Página pública del perfil (lo que abre la tarjeta NFC).
// OJO: el marcado debe coincidir con el que genera el servicio (service/lib/template.js),
// que lo deja pintado antes de que cargue JavaScript.
import { useEffect, useLayoutEffect, useState } from "react";
import NotFound from "./NotFound";
import { contrastColor, HEX_COLOR_RE, initials, splitName } from "./format";
import { Icon } from "./ui";

export type PublicProfileData = {
  slug: string;
  nombre: string;
  titulo: string;
  foto: string | null;
  telefono: string | null;
  whatsapp: string | null;
  email: string | null;
  linkedin: string | null;
  acento: string;
};

type State = { status: "loading" } | { status: "ok"; data: PublicProfileData } | { status: "missing" } | { status: "error" };

/** Datos que el servicio incrusta en la propia página (evita una petición extra). */
function embedded(slug: string): State | null {
  const text = document.getElementById("nfc-profile")?.textContent;
  if (!text) return null;
  try {
    const parsed = JSON.parse(text) as { profile?: PublicProfileData; missing?: boolean };
    if (parsed.missing) return { status: "missing" };
    if (parsed.profile && parsed.profile.slug === slug) return { status: "ok", data: parsed.profile };
  } catch {
    /* JSON inválido: se pide a la API */
  }
  return null;
}

export default function PublicProfile({ slug }: { slug: string }) {
  const [state, setState] = useState<State>(() => embedded(slug) ?? { status: "loading" });

  // Sin datos incrustados (p. ej. en desarrollo con Vite) se piden a la API.
  useEffect(() => {
    if (state.status !== "loading") return;
    let cancelled = false;
    fetch(`/api/public/${encodeURIComponent(slug)}`, { credentials: "same-origin" })
      .then(async (res): Promise<State> => {
        if (res.status === 404) return { status: "missing" };
        if (!res.ok) throw new Error(String(res.status));
        return { status: "ok", data: (await res.json()) as PublicProfileData };
      })
      .catch((): State => ({ status: "error" }))
      .then((next) => {
        if (!cancelled) setState(next);
      });
    return () => {
      cancelled = true;
    };
  }, [slug, state.status]);

  const data = state.status === "ok" ? state.data : null;

  // Color de acento por CSSOM (permitido por la CSP; no hace falta CSS en línea).
  useLayoutEffect(() => {
    if (!data) return;
    const accent = HEX_COLOR_RE.test(data.acento) ? data.acento : "#0f766e";
    const root = document.documentElement.style;
    root.setProperty("--accent", accent);
    root.setProperty("--accent-contrast", contrastColor(accent));
    document.title = data.titulo ? `${data.nombre} · ${data.titulo}` : data.nombre;
  }, [data]);

  if (state.status === "missing") return <NotFound />;
  if (state.status === "error") {
    return (
      <main className="center-page">
        <div className="notice">
          <h1>Algo salió mal</h1>
          <p>No pudimos cargar esta página. Inténtalo de nuevo en unos segundos.</p>
        </div>
      </main>
    );
  }
  if (!data) return null;

  const { given, family } = splitName(data.nombre);
  const base = `/api/public/${data.slug}`;
  const hasContacts = data.whatsapp || data.telefono || data.email || data.linkedin;

  return (
    <main className="page">
      <article className="card">
        {data.foto ? (
          <img className="avatar" src={data.foto} alt={data.nombre} width={116} height={116} decoding="async" />
        ) : (
          <div className="avatar avatar-initials" aria-hidden="true">
            {initials(data.nombre)}
          </div>
        )}

        <h1 className="profile-name">
          {given}
          {family && (
            <>
              <br />
              {family}
            </>
          )}
        </h1>
        {data.titulo && <p className="profile-title">{data.titulo}</p>}

        <nav className="actions" aria-label="Acciones">
          <a className="btn btn-primary" href={`${base}/cv`}>
            <Icon name="file" /> Ver currículum
          </a>
          <a className="btn btn-secondary" href={`${base}/cv?d=1`} download>
            <Icon name="download" /> Descargar PDF
          </a>

          {hasContacts && (
            <div className="contact-grid">
              {data.whatsapp && (
                <a className="btn btn-secondary" href={`https://wa.me/${data.whatsapp.replace(/^\+/, "")}`} rel="noopener noreferrer">
                  <Icon name="whatsapp" /> WhatsApp
                </a>
              )}
              {data.telefono && (
                <a className="btn btn-secondary" href={`tel:${data.telefono}`}>
                  <Icon name="phone" /> Llamar
                </a>
              )}
              {data.email && (
                <a className="btn btn-secondary" href={`mailto:${data.email}`}>
                  <Icon name="mail" /> Correo
                </a>
              )}
              {data.linkedin && (
                <a className="btn btn-secondary" href={data.linkedin} target="_blank" rel="noopener noreferrer">
                  <Icon name="linkedin" /> LinkedIn
                </a>
              )}
            </div>
          )}

          <a className="btn btn-secondary" href={`${base}/vcard`}>
            <Icon name="userPlus" /> Guardar contacto
          </a>
        </nav>
      </article>
    </main>
  );
}
