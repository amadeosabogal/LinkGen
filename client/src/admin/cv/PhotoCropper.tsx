// Selector de foto con encuadre: se arrastra la imagen y se hace zoom; el círculo marca lo que verá la persona.
// Al guardar el perfil, el formulario pide el recorte final (JPEG cuadrado de 400 px) con `getPhoto`.
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type MutableRefObject, type PointerEvent } from "react";

const VIEW = 288; // lado del visor en px CSS (= size-72)
const OUT = 400; // lado de la imagen final
const MAX_ZOOM = 4;
const MAX_BYTES = 5 * 1024 * 1024;

type View = { zoom: number; x: number; y: number };

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Tamaño de la imagen en el visor: zoom 1 = la imagen cubre justo el cuadrado. */
function layout(img: HTMLImageElement, zoom: number) {
  const scale = (VIEW / Math.min(img.naturalWidth, img.naturalHeight)) * zoom;
  return { scale, w: img.naturalWidth * scale, h: img.naturalHeight * scale };
}

/** La imagen siempre debe cubrir el visor por completo (sin huecos). */
const keepCovering = (x: number, y: number, w: number, h: number) => ({ x: clamp(x, VIEW - w, 0), y: clamp(y, VIEW - h, 0) });

type Props = {
  /** El formulario la llama al guardar para obtener el recorte (null si no se eligió foto nueva). */
  getPhoto: MutableRefObject<(() => Promise<File | null>) | null>;
  /** URL de la foto actual, si existe: permite reencuadrarla. */
  currentPhotoUrl?: string;
};

export default function PhotoCropper({ getPhoto, currentPhotoUrl }: Props) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [view, setView] = useState<View>({ zoom: 1, x: 0, y: 0 });
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null);

  const loadFile = useCallback((file: File) => {
    setError(null);
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return setError("La foto debe ser JPG, PNG o WebP.");
    if (file.size > MAX_BYTES) return setError("La foto supera el límite de 5 MB.");
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      const { w, h } = layout(image, 1);
      setImg(image);
      setView({ zoom: 1, x: (VIEW - w) / 2, y: (VIEW - h) / 2 }); // centrada
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      setError("No se pudo leer la imagen. Prueba con otra.");
    };
    image.src = url;
  }, []);

  function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) loadFile(file);
    else setImg(null);
  }

  function clear() {
    setImg(null);
    setError(null);
    if (input.current) input.current.value = "";
  }

  async function reframeCurrent() {
    if (!currentPhotoUrl) return;
    try {
      const blob = await (await fetch(currentPhotoUrl, { credentials: "same-origin" })).blob();
      loadFile(new File([blob], "actual.jpg", { type: "image/jpeg" }));
    } catch {
      setError("No se pudo cargar la foto actual.");
    }
  }

  /** Cambia el zoom manteniendo fijo el punto que está en el centro del visor. */
  const changeZoom = useCallback(
    (next: (z: number) => number) => {
      if (!img) return;
      setView((v) => {
        const old = layout(img, v.zoom);
        const zoom = clamp(next(v.zoom), 1, MAX_ZOOM);
        const now = layout(img, zoom);
        const cx = (VIEW / 2 - v.x) / old.scale;
        const cy = (VIEW / 2 - v.y) / old.scale;
        return { zoom, ...keepCovering(VIEW / 2 - cx * now.scale, VIEW / 2 - cy * now.scale, now.w, now.h) };
      });
    },
    [img],
  );

  // Rueda del ratón = zoom (listener no pasivo para poder evitar el scroll de la página).
  useEffect(() => {
    const el = box.current;
    if (!el || !img) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      changeZoom((z) => z - e.deltaY * 0.002);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [img, changeZoom]);

  // Dibuja el visor.
  useEffect(() => {
    const c = canvas.current;
    if (!c || !img) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const k = c.width / VIEW;
    const { w, h } = layout(img, view.zoom);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, view.x * k, view.y * k, w * k, h * k);
  }, [img, view]);

  // Recorte final: lo que se ve dentro del cuadrado, a 400×400 px.
  useEffect(() => {
    getPhoto.current = async () => {
      if (!img) return null;
      const { scale } = layout(img, view.zoom);
      const out = document.createElement("canvas");
      out.width = out.height = OUT;
      const ctx = out.getContext("2d");
      if (!ctx) return null;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, OUT, OUT);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, -view.x / scale, -view.y / scale, VIEW / scale, VIEW / scale, 0, 0, OUT, OUT);
      return new Promise<File | null>((resolve) =>
        out.toBlob((b) => resolve(b ? new File([b], "foto.jpg", { type: "image/jpeg" }) : null), "image/jpeg", 0.9),
      );
    };
    return () => {
      getPhoto.current = null;
    };
  }, [img, view, getPhoto]);

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { px: e.clientX, py: e.clientY, x: view.x, y: view.y };
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || !img) return;
    const { w, h } = layout(img, view.zoom);
    setView((v) => ({ ...v, ...keepCovering(d.x + e.clientX - d.px, d.y + e.clientY - d.py, w, h) }));
  }

  return (
    <div>
      <input
        ref={input}
        className="text-[15px]"
        id="foto"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={onFile}
        // Sin "name": lo que se envía es el recorte (getPhoto), no el archivo original.
      />
      {currentPhotoUrl && !img && (
        <button type="button" className="mt-2 block text-sm underline" onClick={() => void reframeCurrent()}>
          Reencuadrar la foto actual
        </button>
      )}
      {error && (
        <span className="field-error mt-1 block" role="alert">
          {error}
        </span>
      )}

      {img && (
        <div className="mt-3 grid justify-items-start gap-2.5">
          <div
            ref={box}
            className="relative size-72 cursor-grab touch-none overflow-hidden rounded-xl border border-line bg-white select-none active:cursor-grabbing"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
            data-testid="cropper"
          >
            <canvas ref={canvas} width={VIEW * 2} height={VIEW * 2} className="size-full" />
            {/* El círculo es lo que se verá en la tarjeta; lo de fuera se oscurece. */}
            <div className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_999px_rgb(16_24_40_/_0.55)] ring-2 ring-white" />
          </div>
          <label className="flex w-72 items-center gap-3 text-sm text-muted">
            Zoom
            <input
              className="flex-1 accent-accent"
              type="range"
              min={1}
              max={MAX_ZOOM}
              step={0.01}
              value={view.zoom}
              onChange={(e) => changeZoom(() => Number(e.target.value))}
              aria-label="Zoom de la foto"
            />
          </label>
          <p className="hint max-w-72">Arrastra la foto para encuadrarla y usa el zoom para acercar. El círculo es lo que verá la persona.</p>
          <button type="button" className="btn btn-secondary btn-sm" onClick={clear}>
            Descartar
          </button>
        </div>
      )}
    </div>
  );
}
