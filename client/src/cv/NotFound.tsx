import { useEffect } from "react";

// Misma página para "no existe" y "desactivado": no se revela cuál de los dos es.
export default function NotFound() {
  useEffect(() => {
    document.title = "Perfil no disponible";
  }, []);
  return (
    <main className="center-page">
      <div className="notice">
        <h1>Perfil no disponible</h1>
        <p>Este enlace no está activo o ya no existe.</p>
      </div>
    </main>
  );
}
