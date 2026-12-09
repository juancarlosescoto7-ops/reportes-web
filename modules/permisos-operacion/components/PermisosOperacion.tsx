"use client";

import {
  AlertTriangle,
  Ban,
  Eye,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Settings,
  Store,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import ConfiguracionPermisos from "@/modules/permisos-operacion/components/ConfiguracionPermisos";
import FormularioPermiso from "@/modules/permisos-operacion/components/FormularioPermiso";
import {
  coincideBusquedaPermiso,
  datosVaciosPermiso,
  esUrlLocal,
  estadoVigenciaPermiso,
  fechaLocalIso,
  formatearFechaPermiso,
  formatearNumeroPermiso,
  type ConfigPermisosOperacion,
  type DatosPermisoOperacion,
  type EstadoVigenciaPermiso,
  type PermisoOperacion,
} from "@/modules/permisos-operacion/domain/permisos-operacion";
import {
  abrirPestanaImpresion,
  contenidoImpreso,
  mostrarPermisosPdf,
  urlBaseVerificacion,
  type ModoImpresion,
} from "@/modules/permisos-operacion/services/impresion-permisos";
import {
  actualizarPermisoOperacion,
  anularPermisoOperacion,
  emitirPermisoOperacion,
  guardarConfigPermisosOperacion,
  listarPermisosOperacion,
  mensajeErrorPermisos,
  obtenerConfigPermisosOperacion,
  registrarImpresionPermisoOperacion,
} from "@/modules/permisos-operacion/services/permisos-operacion.service";

type Edicion = { tipo: "nuevo" } | { tipo: "editar"; permiso: PermisoOperacion } | null;

const ESTILO_ESTADO: Record<EstadoVigenciaPermiso, string> = {
  VIGENTE: "border-emerald-200 bg-emerald-50 text-emerald-800",
  VENCIDO: "border-amber-200 bg-amber-50 text-amber-800",
  ANULADO: "border-red-200 bg-red-50 text-red-700",
};

const EJEMPLO_HOJA_PRUEBA = {
  numero_formateado: "",
  nombre_negocio: "Nombre del negocio de prueba",
  propietario: "Nombre del propietario de prueba",
  ubicacion: "Barrio El Centro, una cuadra al sur del parque central, Talanga, Francisco Morazán",
  clase_negocio: "Comercial",
  actividad_principal: "Venta de productos varios",
  rtn_rtm: "08011990123456",
  codigo_verificacion: "00000000000000000000",
};

export default function PermisosOperacion() {
  const [permisos, setPermisos] = useState<PermisoOperacion[]>([]);
  const [config, setConfig] = useState<ConfigPermisosOperacion | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [edicion, setEdicion] = useState<Edicion>(null);
  const [configAbierta, setConfigAbierta] = useState(false);
  const [anulando, setAnulando] = useState<PermisoOperacion | null>(null);
  const [motivo, setMotivo] = useState("");
  const [procesando, setProcesando] = useState("");
  const hoy = fechaLocalIso();

  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let activo = true;
    Promise.all([listarPermisosOperacion(), obtenerConfigPermisosOperacion()]).then(
      ([lista, configuracion]) => {
        if (!activo) return;
        setPermisos(lista);
        setConfig(configuracion);
        setCargando(false);
      },
      (causa) => {
        if (!activo) return;
        setError(mensajeErrorPermisos(causa));
        setCargando(false);
      }
    );
    return () => {
      activo = false;
    };
  }, [revision]);

  function cargar() {
    setCargando(true);
    setError("");
    setRevision((valor) => valor + 1);
  }

  const filtrados = useMemo(
    () => permisos.filter((permiso) => coincideBusquedaPermiso(permiso, busqueda)),
    [permisos, busqueda]
  );

  const sugerencias = useMemo(() => {
    const distintos = (campo: keyof DatosPermisoOperacion) =>
      Array.from(new Set(permisos.map((permiso) => permiso[campo]).filter(Boolean))).sort().slice(0, 50);
    return { clase_negocio: distintos("clase_negocio"), actividad_principal: distintos("actividad_principal") };
  }, [permisos]);

  const resumen = useMemo(() => {
    const conteo = { VIGENTE: 0, VENCIDO: 0, ANULADO: 0 };
    permisos.forEach((permiso) => (conteo[estadoVigenciaPermiso(permiso, hoy)] += 1));
    return conteo;
  }, [permisos, hoy]);

  function reemplazar(actualizado: PermisoOperacion) {
    setPermisos((lista) => {
      const existe = lista.some((permiso) => permiso.id === actualizado.id);
      return existe
        ? lista.map((permiso) => (permiso.id === actualizado.id ? actualizado : permiso))
        : [actualizado, ...lista];
    });
  }

  async function imprimir(permiso: PermisoOperacion, modo: ModoImpresion, ventana = abrirPestanaImpresion()) {
    if (!config) {
      ventana?.close();
      return;
    }
    setProcesando(`${modo}:${permiso.id}`);
    setError("");
    try {
      await mostrarPermisosPdf(ventana, [contenidoImpreso(permiso, urlBaseVerificacion(config))], config, modo);
      if (modo === "imprimir") reemplazar(await registrarImpresionPermisoOperacion(permiso.id));
    } catch (causa) {
      setError(mensajeErrorPermisos(causa));
    } finally {
      setProcesando("");
    }
  }

  async function guardarPermiso(datos: DatosPermisoOperacion, imprimirAlGuardar: boolean) {
    // La pestaña se abre antes de cualquier espera para que el navegador no la bloquee.
    const ventana = imprimirAlGuardar ? abrirPestanaImpresion() : null;
    try {
      if (edicion?.tipo === "editar") {
        const actualizado = await actualizarPermisoOperacion(edicion.permiso.id, datos);
        reemplazar(actualizado);
        setAviso(`Se corrigió el permiso ${actualizado.numero_formateado}. Vuelva a imprimirlo si ya lo había entregado.`);
      } else {
        const emitido = await emitirPermisoOperacion(datos);
        reemplazar(emitido);
        setConfig((actual) => (actual ? { ...actual, siguiente_numero: emitido.numero + 1 } : actual));
        setAviso(`Se emitió el permiso ${emitido.numero_formateado} para ${emitido.nombre_negocio}.`);
        if (imprimirAlGuardar) void imprimir(emitido, "imprimir", ventana);
      }
      setEdicion(null);
    } catch (causa) {
      ventana?.close();
      throw new Error(mensajeErrorPermisos(causa));
    }
  }

  async function confirmarAnulacion() {
    if (!anulando) return;
    setProcesando(`anular:${anulando.id}`);
    setError("");
    try {
      const anulado = await anularPermisoOperacion(anulando.id, motivo);
      reemplazar(anulado);
      setAviso(`El permiso ${anulado.numero_formateado} quedó anulado. Su QR mostrará «Anulado».`);
      setAnulando(null);
      setMotivo("");
    } catch (causa) {
      setError(mensajeErrorPermisos(causa));
    } finally {
      setProcesando("");
    }
  }

  async function guardarConfig(valores: ConfigPermisosOperacion) {
    try {
      setConfig(await guardarConfigPermisosOperacion(valores));
      setConfigAbierta(false);
      setAviso("Configuración guardada.");
    } catch (causa) {
      throw new Error(mensajeErrorPermisos(causa));
    }
  }

  function imprimirHojaPrueba(valores: ConfigPermisosOperacion) {
    const ventana = abrirPestanaImpresion();
    const ejemplo = {
      ...EJEMPLO_HOJA_PRUEBA,
      numero_formateado: formatearNumeroPermiso(valores.prefijo, valores.digitos, valores.siguiente_numero),
      fecha_expedicion: hoy,
    };
    mostrarPermisosPdf(ventana, [contenidoImpreso(ejemplo, urlBaseVerificacion(valores))], valores, "imprimir").catch(
      (causa) => setError(mensajeErrorPermisos(causa))
    );
  }

  const siguiente = config
    ? formatearNumeroPermiso(config.prefijo, config.digitos, config.siguiente_numero)
    : "…";
  const urlLocal = config ? esUrlLocal(urlBaseVerificacion(config)) : false;

  return (
    <div className="mx-auto max-w-7xl space-y-4 pb-8">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#003331] text-white">
            <Store className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-lg font-semibold text-slate-950">Permisos de operación</h1>
            <p className="text-sm text-slate-500">
              Válidos para {config?.anio_vigencia ?? "…"} · Siguiente correlativo{" "}
              <strong className="text-red-700">{siguiente}</strong>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button data-shortcut="513"
            type="button"
            onClick={cargar}
            disabled={cargando}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${cargando ? "animate-spin" : ""}`} aria-hidden="true" />
            Actualizar
          </button>
          <button data-shortcut="514"
            type="button"
            onClick={() => setConfigAbierta(true)}
            disabled={!config}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Settings className="h-4 w-4" aria-hidden="true" />
            Configuración
          </button>
          <button data-shortcut="515"
            type="button"
            onClick={() => {
              setAviso("");
              setEdicion({ tipo: "nuevo" });
            }}
            disabled={!config}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#003331] px-4 text-sm font-semibold text-white hover:bg-[#004d49] disabled:opacity-50"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nuevo permiso
          </button>
        </div>
      </header>

      {urlLocal && (
        <p className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
          El QR apuntará a una dirección local que no funciona desde los teléfonos. Configure la dirección pública del sistema antes de imprimir permisos.
        </p>
      )}
      {aviso && (
        <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {aviso}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </p>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3">
          <label className="relative w-full max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <span className="sr-only">Buscar permisos</span>
            <input
              value={busqueda}
              onChange={(evento) => setBusqueda(evento.target.value)}
              placeholder="Buscar por número, negocio, propietario o RTN"
              className="h-10 w-full rounded-lg border border-slate-300 pl-9 pr-3 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
            />
          </label>
          <div className="flex gap-2 text-xs">
            {(Object.keys(resumen) as EstadoVigenciaPermiso[]).map((estado) => (
              <span key={estado} className={`rounded-full border px-2.5 py-1 font-semibold ${ESTILO_ESTADO[estado]}`}>
                {resumen[estado]} {estado.toLowerCase()}s
              </span>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-left text-sm">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Número</th>
                <th className="px-4 py-2.5 font-semibold">Negocio</th>
                <th className="px-4 py-2.5 font-semibold">Propietario</th>
                <th className="px-4 py-2.5 font-semibold">RTN/RTM</th>
                <th className="px-4 py-2.5 font-semibold">Expedición</th>
                <th className="px-4 py-2.5 font-semibold">Estado</th>
                <th className="px-4 py-2.5 text-right font-semibold">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {cargando && permisos.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">Cargando permisos…</td>
                </tr>
              ) : filtrados.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    {permisos.length === 0 ? "Aún no se han emitido permisos." : "Ningún permiso coincide con la búsqueda."}
                  </td>
                </tr>
              ) : (
                filtrados.map((permiso) => {
                  const estado = estadoVigenciaPermiso(permiso, hoy);
                  const anulado = permiso.estado === "ANULADO";
                  return (
                    <tr key={permiso.id} className={anulado ? "bg-slate-50/60 text-slate-400" : "text-slate-700"}>
                      <td className="whitespace-nowrap px-4 py-3 font-semibold text-red-700">{permiso.numero_formateado}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{permiso.nombre_negocio}</div>
                        <div className="text-xs text-slate-500">
                          {permiso.clase_negocio} · {permiso.actividad_principal}
                        </div>
                      </td>
                      <td className="px-4 py-3">{permiso.propietario}</td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">{permiso.rtn_rtm}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs">{formatearFechaPermiso(permiso.fecha_expedicion)}</td>
                      <td className="px-4 py-3">
                        <span
                          title={anulado ? permiso.motivo_anulacion ?? undefined : undefined}
                          className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${ESTILO_ESTADO[estado]}`}
                        >
                          {estado}
                        </span>
                        <div className="mt-1 text-[11px] text-slate-400">
                          {permiso.impresiones === 0 ? "Sin imprimir" : `${permiso.impresiones} impresión${permiso.impresiones === 1 ? "" : "es"}`}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1">
                          <button data-shortcut="516"
                            type="button"
                            disabled={anulado || Boolean(procesando)}
                            onClick={() => void imprimir(permiso, "imprimir")}
                            title="Imprimir sobre el formato preimpreso"
                            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#003331] px-2.5 text-xs font-semibold text-white hover:bg-[#004d49] disabled:opacity-30"
                          >
                            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                            {procesando === `imprimir:${permiso.id}` ? "Preparando…" : "Imprimir"}
                          </button>
                          <button data-shortcut="517"
                            type="button"
                            disabled={Boolean(procesando)}
                            onClick={() => void imprimir(permiso, "vista-previa")}
                            aria-label={`Vista previa del permiso ${permiso.numero_formateado}`}
                            title="Vista previa con el diseño"
                            className="grid h-8 w-8 place-items-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-30"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button data-shortcut="518"
                            type="button"
                            disabled={anulado}
                            onClick={() => {
                              setAviso("");
                              setEdicion({ tipo: "editar", permiso });
                            }}
                            aria-label={`Corregir el permiso ${permiso.numero_formateado}`}
                            title="Corregir datos"
                            className="grid h-8 w-8 place-items-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-30"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button data-shortcut="519"
                            type="button"
                            disabled={anulado}
                            onClick={() => {
                              setMotivo("");
                              setAnulando(permiso);
                            }}
                            aria-label={`Anular el permiso ${permiso.numero_formateado}`}
                            title="Anular"
                            className="grid h-8 w-8 place-items-center rounded-md border border-slate-200 text-red-600 hover:bg-red-50 disabled:opacity-30"
                          >
                            <Ban className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <p className="text-xs text-slate-500">
        Al imprimir, use tamaño real (100 %), papel carta en orientación horizontal y desactive «Ajustar a la página». Si los datos no caen en su lugar, ajuste la calibración en Configuración.
      </p>

      {edicion && config && (
        <FormularioPermiso
          key={edicion.tipo === "editar" ? edicion.permiso.id : "nuevo"}
          titulo={edicion.tipo === "editar" ? "Corregir permiso de operación" : "Nuevo permiso de operación"}
          numero={edicion.tipo === "editar" ? edicion.permiso.numero_formateado : siguiente}
          esNuevo={edicion.tipo === "nuevo"}
          inicial={
            edicion.tipo === "editar"
              ? {
                  nombre_negocio: edicion.permiso.nombre_negocio,
                  propietario: edicion.permiso.propietario,
                  ubicacion: edicion.permiso.ubicacion,
                  clase_negocio: edicion.permiso.clase_negocio,
                  actividad_principal: edicion.permiso.actividad_principal,
                  rtn_rtm: edicion.permiso.rtn_rtm,
                  fecha_expedicion: edicion.permiso.fecha_expedicion,
                }
              : datosVaciosPermiso(hoy)
          }
          sugerencias={sugerencias}
          onGuardar={guardarPermiso}
          onCerrar={() => setEdicion(null)}
        />
      )}

      {configAbierta && config && (
        <ConfiguracionPermisos
          config={config}
          onGuardar={guardarConfig}
          onHojaPrueba={imprimirHojaPrueba}
          onCerrar={() => setConfigAbierta(false)}
        />
      )}

      {anulando && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-[2px]">
          <section
            role="dialog"
            aria-labelledby="titulo-anular-permiso"
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <h2 id="titulo-anular-permiso" className="text-lg font-semibold text-slate-950">
              Anular permiso {anulando.numero_formateado}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {anulando.nombre_negocio}. El número no se reutiliza y el QR mostrará que el permiso está anulado.
            </p>
            <label className="mt-4 grid gap-1.5 text-sm">
              <span className="font-medium text-slate-700">Motivo de la anulación</span>
              <textarea
                value={motivo}
                rows={3}
                maxLength={500}
                autoFocus
                onChange={(evento) => setMotivo(evento.target.value)}
                className="resize-none rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100"
              />
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button data-shortcut="520"
                type="button"
                onClick={() => setAnulando(null)}
                className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                Cancelar
              </button>
              <button data-shortcut="521"
                type="button"
                disabled={motivo.trim().length < 5 || Boolean(procesando)}
                onClick={() => void confirmarAnulacion()}
                className="h-10 rounded-lg bg-red-700 px-4 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-40"
              >
                {procesando ? "Anulando…" : "Anular permiso"}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
