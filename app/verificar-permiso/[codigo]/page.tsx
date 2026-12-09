import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Verificación de permiso de operación · Municipalidad de Talanga",
  robots: { index: false, follow: false },
};

export { default } from "@/modules/permisos-operacion/pages/VerificarPermisoPage";
