import Image from "next/image";
import { CheckCircle2, Clock, ShieldX, XCircle } from "lucide-react";

import {
  formatearFechaPermiso,
  type EstadoVigenciaPermiso,
  type PermisoVerificado,
} from "@/modules/permisos-operacion/domain/permisos-operacion";
import { verificarPermisoOperacion } from "@/modules/permisos-operacion/services/verificacion-permisos.server";

const ESTADOS: Record<
  EstadoVigenciaPermiso,
  { titulo: string; detalle: string; clase: string; Icono: typeof CheckCircle2 }
> = {
  VIGENTE: {
    titulo: "Permiso vigente",
    detalle: "Este permiso fue emitido por la Municipalidad de Talanga y se encuentra vigente.",
    clase: "border-emerald-300 bg-emerald-50 text-emerald-900",
    Icono: CheckCircle2,
  },
  VENCIDO: {
    titulo: "Permiso vencido",
    detalle: "Este permiso fue emitido por la Municipalidad de Talanga, pero su vigencia ya terminó.",
    clase: "border-amber-300 bg-amber-50 text-amber-900",
    Icono: Clock,
  },
  ANULADO: {
    titulo: "Permiso anulado",
    detalle: "Este permiso fue anulado por la Municipalidad de Talanga y no autoriza la operación del negocio.",
    clase: "border-red-300 bg-red-50 text-red-900",
    Icono: XCircle,
  },
};

export default async function VerificarPermisoPage({
  params,
}: {
  params: Promise<{ codigo: string }>;
}) {
  const { codigo } = await params;
  const resultado = await verificarPermisoOperacion(codigo);

  return (
    <main className="min-h-screen bg-slate-100 px-4 py-8">
      <div className="mx-auto max-w-lg">
        <header className="flex items-center gap-3">
          <Image src="/logo.png" alt="" width={52} height={52} className="rounded-xl bg-white p-1 shadow-sm" />
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-700">Municipalidad de Talanga</p>
            <h1 className="text-lg font-bold text-slate-950">Verificación de permiso de operación</h1>
          </div>
        </header>

        {resultado.tipo === "encontrado" ? (
          <Permiso permiso={resultado.permiso} />
        ) : (
          <section
            className={`mt-6 rounded-2xl border p-5 ${
              resultado.tipo === "error"
                ? "border-slate-300 bg-white text-slate-800"
                : "border-red-300 bg-red-50 text-red-900"
            }`}
          >
            <ShieldX className="h-9 w-9" aria-hidden="true" />
            <h2 className="mt-3 text-xl font-bold">
              {resultado.tipo === "error" ? "No se pudo verificar" : "Permiso no encontrado"}
            </h2>
            <p className="mt-1 text-sm leading-6">
              {resultado.tipo === "error"
                ? "El servicio de verificación no está disponible en este momento. Intente de nuevo más tarde."
                : "Este código no corresponde a ningún permiso emitido por la Municipalidad de Talanga. El documento podría no ser auténtico."}
            </p>
          </section>
        )}

        <p className="mt-6 text-center text-xs leading-5 text-slate-500">
          Compare estos datos con los impresos en el permiso. Ante cualquier diferencia, comuníquese con el Departamento de Tributación Municipal.
        </p>
      </div>
    </main>
  );
}

function Permiso({ permiso }: { permiso: PermisoVerificado }) {
  const estado = ESTADOS[permiso.estado] ?? ESTADOS.ANULADO;
  const { Icono } = estado;
  const filas: [string, string][] = [
    ["Nombre de negocio", permiso.nombre_negocio],
    ["Propietario", permiso.propietario],
    ["Ubicación", permiso.ubicacion],
    ["Clase de negocio", permiso.clase_negocio],
    ["Actividad principal", permiso.actividad_principal],
    ["RTN/RTM", permiso.rtn_rtm],
    ["Fecha de expedición", formatearFechaPermiso(permiso.fecha_expedicion)],
    ["Vencimiento", formatearFechaPermiso(permiso.fecha_vencimiento)],
  ];

  return (
    <>
      <section className={`mt-6 rounded-2xl border p-5 ${estado.clase}`}>
        <Icono className="h-9 w-9" aria-hidden="true" />
        <h2 className="mt-3 text-xl font-bold">{estado.titulo}</h2>
        <p className="mt-1 text-sm leading-6">{estado.detalle}</p>
      </section>

      <section className="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-baseline justify-between border-b border-slate-200 px-5 py-3">
          <span className="text-sm font-medium text-slate-500">Permiso válido para {permiso.anio_vigencia}</span>
          <span className="text-lg font-bold text-red-700">{permiso.numero_formateado}</span>
        </div>
        <dl className="divide-y divide-slate-100">
          {filas.map(([etiqueta, valor]) => (
            <div key={etiqueta} className="grid gap-0.5 px-5 py-3 sm:grid-cols-[10rem_1fr] sm:gap-4">
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{etiqueta}</dt>
              <dd className="text-sm font-medium uppercase text-slate-900">{valor}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}
