import { createRoot } from 'react-dom/client';
import NotFound from './NotFound';
import PublicProfile from './PublicProfile';
import './index.css';

// Sustituye la tarjeta que el servicio ya dejó pintada en /c/{slug} (idéntica) por la versión de React.
const match = location.pathname.match(/^\/c\/([^/]+)\/?$/);
createRoot(document.getElementById('root')!).render(
  match ? <PublicProfile slug={decodeURIComponent(match[1])} /> : <NotFound />
);
