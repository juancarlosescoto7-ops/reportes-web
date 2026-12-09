"use client";

import { AlertTriangle, Printer, Save, X } from "lucide-react";
import { useState } from "react";

import {
  esUrlLocal,
  formatearNumeroPermiso,
  normalizarUrlBase,
  type ConfigPermisosOperacion,
} from "@/modules/permisos-operacion/domain/permisos-operacion";

type Props = {
  config: ConfigPermisosOperacion;
  onGuardar: (config: ConfigPermisosOperacion) => Promise<void>;
  onHojaPrueba: (config: ConfigPermisosOperacion) => void;
  onCerrar: () => void;
};

const claseCampo =
  "h-10 rounded-lg border border-slate-300 px-3 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100";

export default function ConfiguracionPermisos({ config, onGuardar, onHojaPrueba, onCerrar }: Props) {
  const [valores, setValores] = useState<ConfigPermisosOperacion>(config);
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const urlEfectiva =
    normalizarUrlBase(valores.url_base_verificacion) ||
    (typeof window === "undefined" ? "" : window.location.origin);

  function cambiar<K extends keyof ConfigPermisosOperacion>(campo: K, valor: ConfigPermisosOperacion[K]) {
    setValores((actual) => ({ ...actual, [campo]: valor }));
  }

  function numero(valor: string) {
    const convertido = Number(valor);
    return Number.isFinite(convertido) ? convertido : 0;
  }

  async function guardar() {
    if (!Number.isInteger(valores.siguiente_numero) || valores.siguiente_numero < 1) {
      setError("El siguiente número debe ser un entero mayor que cero.");
      return;
    }
    if (valores.digitos < 1 || valores.digitos > 10) {
      setError("Los dígitos deben estar entre 1 y 10.");
      return;
    }
    if (Math.abs(valores.ajuste_horizontal_mm) > 30 || Math.abs(valores.ajuste_vertical_mm) > 30) {
      setError("Los ajustes de impresión no pueden superar 30 mm.");
      return;
    }
    setGuardando(true);
    setError("");
    try {
      await onGuardar({
        ...valores,
        url_base_verificacion: normalizarUrlBase(valores.url_base_verificacion) || null,
      });
    } catch (causa) {
      setError(causa instanceof Error ? causa.message : "No se pudo guardar la configuración.");
      setGuardando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto bg-slate-950/40 p-4 backdrop-blur-[2px]">
      <section
        aria-labelledby="titulo-config-permisos"
        className="my-6 w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-xl"
      >
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div>
            <h2 id="titulo-config-permisos" className="text-lg font-semibold text-slate-950">
              Configuración de permisos
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">
              Correlativo, vigencia, dirección del QR y calibración de la impresora.
            </p>
          </div>
          <button data-shortcut="505"
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar configuración"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="space-y-6 px-6 py-5">
          <fieldset className="grid gap-4 sm:grid-cols-3">
            <legend className="mb-2 text-sm font-semibold text-slate-900">Correlativo</legend>
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium text-slate-700">Prefijo</span>
              <input value={valores.prefijo} maxLength={20} onChange={(e) => cambiar("prefijo", e.target.value)} className={claseCampo} />
            </label>
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium text-slate-700">Dígitos</span>
              <input type="number" min={1} max={10} value={valores.digitos} onChange={(e) => cambiar("digitos", numero(e.target.value))} className={claseCampo} />
            </label>
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium text-slate-700">Siguiente número</span>
              <input type="number" min={1} step={1} value={valores.siguiente_numero} onChange={(e) => cambiar("siguiente_numero", numero(e.target.value))} className={claseCampo} />
            </label>
            <p className="text-sm text-slate-600 sm:col-span-3">
              El próximo permiso será{" "}
              <strong className="text-red-700">
                {formatearNumeroPermiso(valores.prefijo, valores.digitos, valores.siguiente_numero || 1)}
              </strong>
              . Los permisos ya emitidos conservan su número.
            </p>
          </fieldset>

          <fieldset className="grid gap-4 sm:grid-cols-2">
            <legend className="mb-2 text-sm font-semibold text-slate-900">Vigencia del formato</legend>
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium text-slate-700">Año de validez</span>
              <input type="number" min={2000} max={2100} value={valores.anio_vigencia} onChange={(e) => cambiar("anio_vigencia", numero(e.target.value))} className={claseCampo} />
            </label>
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium text-slate-700">Vencimiento</span>
              <input type="date" value={valores.fecha_vencimiento} onChange={(e) => cambiar("fecha_vencimiento", e.target.value)} className={claseCampo} />
            </label>
            <p className="text-xs text-slate-500 sm:col-span-2">
              Deben coincidir con lo preimpreso en el papel. El correlativo es único dentro de cada año de validez.
            </p>
          </fieldset>

          <fieldset className="grid gap-2">
            <legend className="mb-2 text-sm font-semibold text-slate-900">Dirección de verificación del QR</legend>
            <input
              value={valores.url_base_verificacion ?? ""}
              placeholder={typeof window === "undefined" ? "" : window.location.origin}
              onChange={(e) => cambiar("url_base_verificacion", e.target.value)}
              className={claseCampo}
            />
            <p className="text-xs text-slate-500">
              El QR abrirá <span className="font-mono">{urlEfectiva}/verificar-permiso/…</span>. Si se deja vacío se usa la dirección actual del sistema.
            </p>
            {esUrlLocal(urlEfectiva) && (
              <p className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                Esta dirección solo funciona en esta computadora o red. Escriba la dirección pública del sistema para que el QR funcione desde cualquier teléfono.
              </p>
            )}
          </fieldset>

          <fieldset className="grid gap-4 sm:grid-cols-2">
            <legend className="mb-2 text-sm font-semibold text-slate-900">Calibración de la impresora (mm)</legend>
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium text-slate-700">Horizontal (+ derecha, − izquierda)</span>
              <input type="number" step={0.5} min={-30} max={30} value={valores.ajuste_horizontal_mm} onChange={(e) => cambiar("ajuste_horizontal_mm", numero(e.target.value))} className={claseCampo} />
            </label>
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium text-slate-700">Vertical (+ abajo, − arriba)</span>
              <input type="number" step={0.5} min={-30} max={30} value={valores.ajuste_vertical_mm} onChange={(e) => cambiar("ajuste_vertical_mm", numero(e.target.value))} className={claseCampo} />
            </label>
            <div className="text-xs leading-5 text-slate-500 sm:col-span-2">
              Imprima una hoja de prueba en papel bond, colóquela sobre un formato preimpreso a contraluz y mida cuánto se desplazan los datos. Imprima siempre en <strong>tamaño real (100 %)</strong>, carta horizontal y sin «ajustar a la página».
              <button data-shortcut="506"
                type="button"
                onClick={() => onHojaPrueba(valores)}
                className="mt-2 flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                <Printer className="h-4 w-4" aria-hidden="true" />
                Imprimir hoja de prueba
              </button>
            </div>
          </fieldset>

          {error && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {error}
            </p>
          )}
        </div>

        <footer className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <button data-shortcut="507"
            type="button"
            onClick={onCerrar}
            className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            Cancelar
          </button>
          <button data-shortcut="508"
            type="button"
            disabled={guardando}
            onClick={() => void guardar()}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#003331] px-4 text-sm font-semibold text-white hover:bg-[#004d49] disabled:opacity-50"
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            {guardando ? "Guardando…" : "Guardar configuración"}
          </button>
        </footer>
      </section>
    </div>
  );
}
