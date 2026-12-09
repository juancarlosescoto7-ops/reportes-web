"use client";

import { Printer, Save, X } from "lucide-react";
import { useState, type FormEvent } from "react";

import {
  CAMPOS_PERMISO_OPERACION,
  formatearFechaPermiso,
  limpiarTextoPermiso,
  validarDatosPermiso,
  type DatosPermisoOperacion,
} from "@/modules/permisos-operacion/domain/permisos-operacion";

type Props = {
  titulo: string;
  /** Número que tendrá o tiene el permiso, solo informativo. */
  numero: string;
  inicial: DatosPermisoOperacion;
  sugerencias: Partial<Record<keyof DatosPermisoOperacion, string[]>>;
  esNuevo: boolean;
  onGuardar: (datos: DatosPermisoOperacion, imprimir: boolean) => Promise<void>;
  onCerrar: () => void;
};

const AYUDAS: Partial<Record<keyof DatosPermisoOperacion, string>> = {
  ubicacion: "Se imprime en dos líneas como máximo.",
  rtn_rtm: "Registro Tributario Nacional o Municipal.",
};

export default function FormularioPermiso({
  titulo,
  numero,
  inicial,
  sugerencias,
  esNuevo,
  onGuardar,
  onCerrar,
}: Props) {
  const [datos, setDatos] = useState<DatosPermisoOperacion>(inicial);
  const [errores, setErrores] = useState<Partial<Record<keyof DatosPermisoOperacion, string>>>({});
  const [errorGeneral, setErrorGeneral] = useState("");
  const [guardando, setGuardando] = useState(false);

  function cambiar(campo: keyof DatosPermisoOperacion, valor: string) {
    setDatos((actual) => ({ ...actual, [campo]: valor }));
    setErrores((actual) => ({ ...actual, [campo]: undefined }));
  }

  // onGuardar se invoca sin esperas previas para que pueda abrir la pestaña
  // de impresión dentro del mismo clic.
  async function enviar(imprimir: boolean) {
    const limpios: DatosPermisoOperacion = {
      ...datos,
      ...Object.fromEntries(
        CAMPOS_PERMISO_OPERACION.map(({ campo }) => [campo, limpiarTextoPermiso(datos[campo])])
      ),
    };
    const encontrados = validarDatosPermiso(limpios);
    setErrores(encontrados);
    if (Object.keys(encontrados).length > 0) return;

    setGuardando(true);
    setErrorGeneral("");
    try {
      await onGuardar(limpios, imprimir);
    } catch (error) {
      setErrorGeneral(error instanceof Error ? error.message : "No se pudo guardar el permiso.");
      setGuardando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto bg-slate-950/40 p-4 backdrop-blur-[2px]">
      <form
        onSubmit={(evento: FormEvent<HTMLFormElement>) => {
          evento.preventDefault();
          void enviar(esNuevo);
        }}
        className="my-6 w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-xl"
        aria-labelledby="titulo-formulario-permiso"
      >
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div>
            <h2 id="titulo-formulario-permiso" className="text-lg font-semibold text-slate-950">
              {titulo}
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">
              Correlativo <span className="font-semibold text-red-700">{numero}</span>
              {esNuevo && " (se asigna al guardar)"}
            </p>
          </div>
          <button data-shortcut="509"
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar formulario"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="grid gap-4 px-6 py-5 sm:grid-cols-2">
          {CAMPOS_PERMISO_OPERACION.map(({ campo, etiqueta, maximo }) => {
            const ancho = ["nombre_negocio", "propietario", "ubicacion"].includes(campo);
            const lista = sugerencias[campo]?.length ? `sugerencias-${campo}` : undefined;
            return (
              <label key={campo} className={`grid gap-1.5 text-sm ${ancho ? "sm:col-span-2" : ""}`}>
                <span className="font-medium text-slate-700">{etiqueta}</span>
                {campo === "ubicacion" ? (
                  <textarea
                    value={datos[campo]}
                    maxLength={maximo}
                    rows={2}
                    onChange={(evento) => cambiar(campo, evento.target.value)}
                    className="resize-none rounded-lg border border-slate-300 px-3 py-2 uppercase outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
                  />
                ) : (
                  <input
                    value={datos[campo]}
                    maxLength={maximo}
                    list={lista}
                    autoFocus={campo === "nombre_negocio"}
                    onChange={(evento) => cambiar(campo, evento.target.value)}
                    className="h-10 rounded-lg border border-slate-300 px-3 uppercase outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
                  />
                )}
                {lista && (
                  <datalist id={lista}>
                    {sugerencias[campo]?.map((valor) => <option key={valor} value={valor} />)}
                  </datalist>
                )}
                {errores[campo] ? (
                  <span className="text-xs text-red-700">{errores[campo]}</span>
                ) : (
                  AYUDAS[campo] && <span className="text-xs text-slate-500">{AYUDAS[campo]}</span>
                )}
              </label>
            );
          })}

          <label className="grid gap-1.5 text-sm">
            <span className="font-medium text-slate-700">Fecha de expedición</span>
            <input
              type="date"
              value={datos.fecha_expedicion}
              onChange={(evento) => cambiar("fecha_expedicion", evento.target.value)}
              className="h-10 rounded-lg border border-slate-300 px-3 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
            />
            <span className={`text-xs ${errores.fecha_expedicion ? "text-red-700" : "text-slate-500"}`}>
              {errores.fecha_expedicion ?? `Se imprime: ${formatearFechaPermiso(datos.fecha_expedicion)}`}
            </span>
          </label>
        </div>

        {errorGeneral && (
          <p role="alert" className="mx-6 mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {errorGeneral}
          </p>
        )}

        <footer className="flex flex-wrap justify-end gap-2 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <button data-shortcut="510"
            type="button"
            onClick={onCerrar}
            className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            Cancelar
          </button>
          {esNuevo && (
            <button data-shortcut="511"
              type="button"
              disabled={guardando}
              onClick={() => void enviar(false)}
              className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              <Save className="mr-1.5 inline h-4 w-4" aria-hidden="true" />
              Solo guardar
            </button>
          )}
          <button data-shortcut="512"
            type="submit"
            disabled={guardando}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#003331] px-4 text-sm font-semibold text-white hover:bg-[#004d49] disabled:opacity-50"
          >
            {esNuevo ? <Printer className="h-4 w-4" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
            {guardando ? "Guardando…" : esNuevo ? "Emitir e imprimir" : "Guardar corrección"}
          </button>
        </footer>
      </form>
    </div>
  );
}
