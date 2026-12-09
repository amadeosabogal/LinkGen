import { useRef, useState, type FormEvent, type ReactNode } from "react";
import NotFound from "../../cv/NotFound";
import { ApiError, api, errorMessage } from "../../lib/api";
import { formatDateUtc } from "../../cv/format";
import { Link, navigate, useRoute } from "../../lib/router";
import { Alert, CopyButton, Icon } from "../../cv/ui";
import { useLoad } from "./auth";
import PhotoCropper from "./PhotoCropper";
import type { ProfileDetail, VisitType } from "./types";

const DEFAULT_ACCENT = "#0f766e";
const PHONE_HINT = "Formato internacional con +, p. ej. +52 55 1234 5678";

const statBox = "rounded-[14px] border border-line bg-white px-3.5 py-3";
const statLabel = "text-xs tracking-wide text-muted uppercase";
const qrBox = "size-[200px] rounded-xl border border-line bg-white p-2.5 [&_svg]:block [&_svg]:size-full";

function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {hint && <span className="hint">{hint}</span>}
      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

/** Formulario compartido por "Nuevo perfil" y "Editar perfil". Envía multipart (texto + PDF + foto). */
function ProfileForm({ profile, onSaved }: { profile?: ProfileDetail["profile"]; onSaved: (result: { id?: number; message?: string }) => void }) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ kind: "error" | "ok"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const photoRef = useRef<(() => Promise<File | null>) | null>(null);
  const editing = !!profile;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body = new FormData(e.currentTarget);
    // Foto ya encuadrada (400×400); el archivo original nunca se envía.
    const photo = await photoRef.current?.();
    if (photo) body.set("foto", photo, "foto.jpg");
    setBusy(true);
    setMessage(null);
    setErrors({});
    try {
      const result = editing
        ? await api.put<{ message?: string }>(`/api/admin/profiles/${profile!.id}`, body)
        : await api.post<{ id: number }>("/api/admin/profiles", body);
      onSaved(result);
    } catch (err) {
      if (err instanceof ApiError && err.body?.fieldErrors) setErrors(err.body.fieldErrors);
      setMessage({ kind: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      {message && <Alert kind={message.kind}>{message.text}</Alert>}

      <div className="grid gap-x-4 sm:grid-cols-2">
        <Field id="nombre" label="Nombre completo *" error={errors.nombre}>
          <input className="input" id="nombre" name="nombre" type="text" required maxLength={120} autoComplete="off" defaultValue={profile?.nombre ?? ""} />
        </Field>
        <Field id="titulo" label="Título profesional (opcional)" error={errors.titulo}>
          <input className="input" id="titulo" name="titulo" type="text" maxLength={160} autoComplete="off" defaultValue={profile?.titulo ?? ""} />
        </Field>
        <Field id="telefono" label="Teléfono (llamar)" hint={PHONE_HINT} error={errors.telefono}>
          <input className="input" id="telefono" name="telefono" type="tel" inputMode="tel" maxLength={40} autoComplete="off" defaultValue={profile?.telefono ?? ""} />
        </Field>
        <Field id="whatsapp" label="WhatsApp" hint={PHONE_HINT} error={errors.whatsapp}>
          <input className="input" id="whatsapp" name="whatsapp" type="tel" inputMode="tel" maxLength={40} autoComplete="off" defaultValue={profile?.whatsapp ?? ""} />
        </Field>
        <Field id="email" label="Correo electrónico" error={errors.email}>
          <input className="input" id="email" name="email" type="email" maxLength={254} autoComplete="off" defaultValue={profile?.email ?? ""} />
        </Field>
        <Field id="linkedin" label="LinkedIn" hint="p. ej. linkedin.com/in/usuario" error={errors.linkedin}>
          <input className="input" id="linkedin" name="linkedin" type="text" inputMode="url" maxLength={300} autoComplete="off" defaultValue={profile?.linkedin ?? ""} />
        </Field>
      </div>
      <p className="hint mb-3.5">Solo se muestran en la página los botones de contacto que tengan dato.</p>

      <div className="grid gap-x-4 sm:grid-cols-2">
        <Field
          id="pdf"
          label={editing ? "Reemplazar PDF (opcional)" : "Currículum en PDF *"}
          hint={editing ? "Si subes uno nuevo, sustituye al actual sin cambiar el enlace de la tarjeta. Máx. 5 MB." : "Solo archivos PDF, máx. 5 MB."}
          error={errors.pdf}
        >
          <input className="text-[15px]" id="pdf" name="pdf" type="file" accept="application/pdf,.pdf" required={!editing} />
        </Field>

        <Field id="foto" label="Foto (opcional)" hint="JPG, PNG o WebP, máx. 5 MB. Podrás moverla y acercarla para encuadrarla." error={errors.foto}>
          {profile?.tiene_foto && (
            <div className="flex items-center gap-3 text-sm">
              <img className="size-14 rounded-full object-cover" src={`/api/admin/profiles/${profile.id}/photo?v=${profile.foto_version}`} alt="Foto actual" width={56} height={56} />
              <label className="check">
                <input type="checkbox" name="quitar_foto" /> Quitar la foto actual
              </label>
            </div>
          )}
          <PhotoCropper getPhoto={photoRef} currentPhotoUrl={profile?.tiene_foto ? `/api/admin/profiles/${profile.id}/photo?v=${profile.foto_version}` : undefined} />
        </Field>
      </div>

      <div className="field">
        <span className="label">Color de acento de la página</span>
        <div className="check">
          <input
            className="h-[42px] w-14 rounded-[10px] border-[1.5px] border-line bg-white p-0.5"
            type="color"
            name="color_acento"
            aria-label="Color de acento"
            defaultValue={profile?.color_acento || DEFAULT_ACCENT}
          />
          <label className="check">
            <input type="checkbox" name="acento_defecto" defaultChecked={!profile?.color_acento} /> Usar el color por defecto
          </label>
        </div>
        {errors.color_acento && <span className="field-error">{errors.color_acento}</span>}
      </div>

      <div className="mt-1.5 flex flex-wrap gap-2.5">
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
          {busy ? (editing ? "Guardando…" : "Creando…") : editing ? "Guardar cambios" : "Crear perfil"}
        </button>
      </div>
    </form>
  );
}

export function NewProfile() {
  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">Nuevo perfil</h1>
      <div className="panel">
        <p className="mb-3.5 text-muted">
          Al crear el perfil se genera automáticamente un enlace único y aleatorio para la tarjeta NFC. Lo verás con su código QR en la página siguiente.
        </p>
        <ProfileForm onSaved={(r) => navigate(`/admin/curriculums/${r.id}?nuevo=1`)} />
      </div>
    </>
  );
}

const VISIT_LABEL: Record<VisitType, string> = {
  perfil: "Abrió el perfil",
  ver: "Vio el currículum",
  descargar: "Descargó el PDF",
  contacto: "Guardó el contacto",
};

const th = "border-b border-line px-1.5 py-2 text-left text-xs font-semibold tracking-wide text-muted uppercase";
const td = "border-b border-line px-1.5 py-2";

export function EditProfile({ id }: { id: number }) {
  const { search } = useRoute();
  const { data, error, notFound, reload } = useLoad<ProfileDetail>(`/api/admin/profiles/${id}`);
  const [formKey, setFormKey] = useState(0);
  const [saved, setSaved] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  if (notFound) return <NotFound />;
  if (!data) return error ? <Alert kind="error">{error}</Alert> : null;
  const { profile, url, stats, recent, qr } = data;

  async function toggle() {
    setActionError(null);
    try {
      await api.post(`/api/admin/profiles/${id}/active`, { activo: !profile.activo });
      reload();
    } catch (e) {
      setActionError(errorMessage(e));
    }
  }

  async function remove() {
    if (!window.confirm(`¿Eliminar definitivamente a «${profile.nombre}»? Se borrarán su PDF, su foto y sus estadísticas. No se puede deshacer.`)) return;
    setActionError(null);
    try {
      await api.del(`/api/admin/profiles/${id}`);
      navigate("/admin/curriculums?eliminado=1");
    } catch (e) {
      setActionError(errorMessage(e));
    }
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{profile.nombre}</h1>
        <span className={`badge ${profile.activo ? "badge-ok" : "badge-off"}`}>{profile.activo ? "Activo" : "Inactivo"}</span>
      </div>

      {search.get("nuevo") && <Alert kind="ok">Perfil creado. Copia el enlace y grábalo en la tarjeta NFC (o imprime el código QR).</Alert>}
      {saved && <Alert kind="ok">{saved}</Alert>}
      {actionError && <Alert kind="error">{actionError}</Alert>}
      {!profile.activo && <Alert kind="error">Este perfil está desactivado: quien abra el enlace verá «Perfil no disponible». Puedes volver a activarlo más abajo.</Alert>}

      <section className="panel grid gap-3.5" aria-labelledby="enlace">
        <h2 id="enlace" className="!mb-0">
          Enlace de la tarjeta NFC
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <code className="flex-[1_1_260px] rounded-[10px] border border-line bg-canvas px-3 py-2.5 text-sm [overflow-wrap:anywhere]">{url}</code>
          <CopyButton text={url} />
          <a className="btn btn-secondary btn-sm" href={url} target="_blank" rel="noopener noreferrer">
            <Icon name="external" size={18} /> Abrir
          </a>
        </div>
        <p className="hint">Este enlace no cambia nunca: puedes editar los datos o reemplazar el PDF sin volver a grabar la tarjeta.</p>
        <div className="grid justify-items-start gap-2.5">
          <div className={qrBox} role="img" aria-label={`Código QR de ${url}`} dangerouslySetInnerHTML={{ __html: qr.svg }} />
          <a className="btn btn-secondary btn-sm" href={qr.png} download={`qr-${profile.slug}.png`}>
            <Icon name="download" size={18} /> Descargar QR (PNG)
          </a>
        </div>
      </section>

      <section className="panel" aria-labelledby="visitas">
        <h2 id="visitas">Visitas</h2>
        <dl className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["Aperturas del perfil", stats.perfil],
            ["CV vistos", stats.ver],
            ["Descargas", stats.descargar],
            ["Contactos guardados", stats.contacto],
          ].map(([label, value]) => (
            <div className={statBox} key={label}>
              <dt className={statLabel}>{label}</dt>
              <dd className="mt-0.5 text-2xl font-bold">{value}</dd>
            </div>
          ))}
        </dl>
        {recent.length === 0 ? (
          <p className="text-muted">Aún no hay visitas registradas.</p>
        ) : (
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                <th className={th}>Fecha (UTC)</th>
                <th className={th}>Acción</th>
                <th className={th}>Dispositivo</th>
                <th className={th}>País</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((v, i) => (
                <tr key={i}>
                  <td className={td}>{formatDateUtc(v.fecha).replace(" UTC", "")}</td>
                  <td className={td}>{VISIT_LABEL[v.tipo]}</td>
                  <td className={td}>{v.user_agent ?? "—"}</td>
                  <td className={td}>{v.pais ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="hint mt-3">No se guarda la IP. Las vistas previas de WhatsApp y los rastreadores no cuentan como visitas.</p>
      </section>

      <section className="panel" aria-labelledby="datos">
        <h2 id="datos">Datos del perfil</h2>
        <p className="mb-3.5">
          <a className="btn btn-secondary btn-sm" href={`/api/admin/profiles/${profile.id}/pdf`} target="_blank" rel="noopener noreferrer">
            <Icon name="file" size={18} /> Ver PDF actual
          </a>
        </p>
        <ProfileForm
          key={formKey}
          profile={profile}
          onSaved={(r) => {
            setSaved(r.message ?? "Cambios guardados.");
            setFormKey((k) => k + 1);
            reload();
          }}
        />
        <p className="hint mt-3">Última modificación: {formatDateUtc(profile.updated_at)}</p>
      </section>

      <section className="panel" aria-labelledby="estado">
        <h2 id="estado">Visibilidad</h2>
        <p className="mb-3 text-muted">
          {profile.activo
            ? "Desactivar el perfil lo oculta al instante (el enlace mostrará «Perfil no disponible») sin borrar nada."
            : "El perfil está oculto. Actívalo para que el enlace vuelva a mostrar el currículum."}
        </p>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void toggle()}>
          <Icon name="power" size={18} /> {profile.activo ? "Desactivar perfil" : "Activar perfil"}
        </button>
      </section>

      <section className="panel border-[#fecdca]" aria-labelledby="eliminar">
        <h2 id="eliminar">Eliminar perfil</h2>
        <p className="mb-3 text-muted">Borra el perfil, su PDF, su foto y su historial de visitas. No se puede deshacer, y la tarjeta NFC dejará de funcionar.</p>
        <button type="button" className="btn btn-danger btn-sm" onClick={() => void remove()}>
          <Icon name="trash" size={18} /> Eliminar perfil
        </button>
      </section>

      <p>
        <Link className="underline" to="/admin/curriculums">
          ← Volver a la lista
        </Link>
      </p>
    </>
  );
}
