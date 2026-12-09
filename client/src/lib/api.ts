// Cliente de la API del servicio (todo bajo /api, mismo origen: la cookie de sesión es httpOnly).
export class ApiError extends Error {
  status: number;
  body: { error?: string; message?: string; fieldErrors?: Record<string, string>; values?: Record<string, string> } | null;
  constructor(status: number, body: ApiError["body"]) {
    super(body?.message ?? `Error ${status}`);
    this.status = status;
    this.body = body;
  }
}

let csrf = "";
export const setCsrf = (token: string) => {
  csrf = token;
};

let unauthorized = () => {};
/** El panel registra aquí qué hacer cuando la sesión caduca. */
export const onUnauthorized = (fn: () => void) => {
  unauthorized = fn;
};

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  let payload: BodyInit | undefined;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  // Token CSRF de la sesión en toda petición que modifica datos.
  if (method !== "GET") headers["X-CSRF-Token"] = csrf;

  let res: Response;
  try {
    res = await fetch(url, { method, headers, body: payload, credentials: "same-origin" });
  } catch {
    throw new ApiError(0, { message: "No se pudo conectar con el servidor." });
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && !/\/(login|me)$/.test(url)) unauthorized();
    throw new ApiError(res.status, data);
  }
  return data as T;
}

export const api = {
  get: <T>(url: string) => request<T>("GET", url),
  post: <T>(url: string, body?: unknown) => request<T>("POST", url, body ?? {}),
  put: <T>(url: string, body: unknown) => request<T>("PUT", url, body),
  del: <T>(url: string) => request<T>("DELETE", url),
};

export const errorMessage = (e: unknown) => (e instanceof ApiError ? e.message : "Ocurrió un error inesperado.");
