"use client";

import { ShieldAlert } from "lucide-react";

import { usePermisosSistema } from "@/modules/autenticacion/hooks/usePermisosSistema";
import PermisosOperacion from "@/modules/permisos-operacion/components/PermisosOperacion";
import { puedeGestionarPermisosOperacion } from "@/modules/permisos-operacion/domain/permisos-operacion";

export default function PermisosOperacionPage() {
  const { cargandoPermisos, permisos, rolCodigo } = usePermisosSistema();

  if (cargandoPermisos) {
    return (
      <div
        className="flex min-h-56 items-center justify-center border border-slate-200 bg-white text-sm text-slate-500"
        role="status"
      >
        Verificando acceso a permisos de operación...
      </div>
    );
  }

  if (!puedeGestionarPermisosOperacion(permisos, rolCodigo)) {
    return (
      <section className="mx-auto max-w-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950">
        <ShieldAlert className="h-8 w-8" />
        <h1 className="mt-4 text-xl font-semibold">Acceso restringido</h1>
        <p className="mt-2 text-sm leading-6">
          La emisión de permisos de operación está disponible para Tributación.
        </p>
      </section>
    );
  }

  return <PermisosOperacion />;
}
