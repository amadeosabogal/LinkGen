import { useState, type FormEvent } from "react";
import { api, errorMessage, setCsrf } from "../lib/api";
import { Alert } from "../cv/ui";
import { useLoad } from "./cv/auth";
import type { SecurityInfo } from "./cv/types";

type Msg = { kind: "error" | "ok"; text: string } | null;

const qrBox = "size-[200px] rounded-xl border border-line bg-white p-2.5 [&_svg]:block [&_svg]:size-full";

/** Envía un formulario JSON y devuelve el mensaje a mostrar. */
function useAction(path: string, after?: (result: { csrf?: string }) => void) {
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  async function run(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const body = Object.fromEntries(new FormData(form).entries());
    setBusy(true);
    setMsg(null);
    try {
      const result = await api.post<{ message?: string; csrf?: string }>(path, body);
      form.reset();
      setMsg({ kind: "ok", text: result.message ?? "Hecho." });
      after?.(result);
    } catch (err) {
      setMsg({ kind: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }
  return { msg, busy, run };
}

export default function Security() {
  const { data, error, reload } = useLoad<SecurityInfo>("/api/admin/security");
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  const confirm = useAction("/api/admin/security/totp/confirm", reload);
  const disable = useAction("/api/admin/security/totp/disable", reload);
  // Al cambiar la contraseña se cierran las demás sesiones y esta recibe un token CSRF nuevo.
  const password = useAction("/api/admin/security/password", (r) => {
    if (r.csrf) setCsrf(r.csrf);
  });

  async function startTotp() {
    setStarting(true);
    setStartError(null);
    try {
      await api.post("/api/admin/security/totp/start");
      reload();
    } catch (e) {
      setStartError(errorMessage(e));
    } finally {
      setStarting(false);
    }
  }

  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">Seguridad</h1>
      {error && <Alert kind="error">{error}</Alert>}

      <section className="panel" aria-labelledby="dos-pasos">
        <h2 id="dos-pasos">Verificación en dos pasos (2FA)</h2>

        {data?.totpEnabled && (
          <>
            <p className="mb-2">
              <span className="badge badge-ok">Activada</span>
            </p>
            <p className="mb-3 text-muted">Al iniciar sesión se pedirá, además de la contraseña, el código de tu app de autenticación.</p>
            <form onSubmit={disable.run}>
              {disable.msg && <Alert kind={disable.msg.kind}>{disable.msg.text}</Alert>}
              <div className="field">
                <label htmlFor="disable-password">Contraseña actual</label>
                <input className="input" id="disable-password" name="password" type="password" autoComplete="current-password" required />
              </div>
              <button type="submit" className="btn btn-danger btn-sm" disabled={disable.busy}>
                {disable.busy ? "Desactivando…" : "Desactivar 2FA"}
              </button>
            </form>
          </>
        )}

        {data && !data.totpEnabled && data.pending && (
          <>
            <p className="mb-3 text-muted">
              1. Abre tu app de autenticación (Google Authenticator, Microsoft Authenticator, Authy, 1Password…) y escanea este código.
              <br />
              2. Escribe el código de 6 dígitos que muestre la app para confirmar.
            </p>
            <div className="mb-3 grid justify-items-start gap-2.5">
              <div className={qrBox} role="img" aria-label="Código QR para configurar el 2FA" dangerouslySetInnerHTML={{ __html: data.pending.svg }} />
              <p className="hint">
                ¿No puedes escanear? Introduce esta clave a mano: <code className="[overflow-wrap:anywhere]">{data.pending.secret}</code>
              </p>
            </div>
            <form onSubmit={confirm.run}>
              {confirm.msg && <Alert kind={confirm.msg.kind}>{confirm.msg.text}</Alert>}
              <div className="field">
                <label htmlFor="totp-code">Código de 6 dígitos de la app</label>
                <input
                  className="input"
                  id="totp-code"
                  name="code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9 ]*"
                  maxLength={7}
                  required
                />
              </div>
              <button type="submit" className="btn btn-primary btn-sm" disabled={confirm.busy}>
                {confirm.busy ? "Comprobando…" : "Activar 2FA"}
              </button>
            </form>
          </>
        )}

        {data && !data.totpEnabled && !data.pending && (
          <>
            <p className="mb-3 text-muted">Añade una capa extra de protección al panel. Es opcional y recomendable.</p>
            {startError && <Alert kind="error">{startError}</Alert>}
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void startTotp()} disabled={starting}>
              {starting ? "Preparando…" : "Activar 2FA"}
            </button>
          </>
        )}
      </section>

      <section className="panel" aria-labelledby="password">
        <h2 id="password">Cambiar contraseña</h2>
        <form onSubmit={password.run}>
          {password.msg && <Alert kind={password.msg.kind}>{password.msg.text}</Alert>}
          <div className="field">
            <label htmlFor="current">Contraseña actual</label>
            <input className="input" id="current" name="current" type="password" autoComplete="current-password" required />
          </div>
          <div className="grid gap-x-4 sm:grid-cols-2">
            <div className="field">
              <label htmlFor="next">Nueva contraseña</label>
              <input className="input" id="next" name="next" type="password" autoComplete="new-password" minLength={12} maxLength={200} required />
              <span className="hint">Mínimo 12 caracteres.</span>
            </div>
            <div className="field">
              <label htmlFor="confirm">Repite la nueva contraseña</label>
              <input className="input" id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={12} maxLength={200} required />
            </div>
          </div>
          <button type="submit" className="btn btn-primary btn-sm" disabled={password.busy}>
            {password.busy ? "Guardando…" : "Cambiar contraseña"}
          </button>
        </form>
      </section>
    </>
  );
}
