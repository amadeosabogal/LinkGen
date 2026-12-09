export type Me = { email: string; csrf: string; totpEnabled: boolean };

export type ProfileRow = {
  id: number;
  slug: string;
  nombre: string;
  titulo: string;
  activo: boolean;
  created_at: string;
  visitas: number;
  cv_vistos: number;
  descargas: number;
  url: string;
};

export type ListResponse = {
  rows: ProfileRow[];
  total: number;
  page: number;
  pages: number;
  totals: { total: number; activos: number };
};

export type VisitType = "perfil" | "ver" | "descargar" | "contacto";
export type Visit = { fecha: string; tipo: VisitType; user_agent: string | null; pais: string | null };

export type ProfileDetail = {
  profile: {
    id: number;
    slug: string;
    nombre: string;
    titulo: string;
    telefono: string | null;
    whatsapp: string | null;
    email: string | null;
    linkedin: string | null;
    color_acento: string | null;
    tiene_foto: boolean;
    foto_version: string | null;
    activo: boolean;
    created_at: string;
    updated_at: string;
  };
  url: string;
  stats: { perfil: number; ver: number; descargar: number; contacto: number };
  recent: Visit[];
  qr: { svg: string; png: string };
};

export type SecurityInfo = { email: string; totpEnabled: boolean; pending: { secret: string; svg: string } | null };
