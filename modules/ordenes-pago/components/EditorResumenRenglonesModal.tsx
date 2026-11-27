"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import Image from "next/image";
import { FileText, LoaderCircle, RotateCcw, X } from "lucide-react";
import {
  NIVELES_ESTRUCTURA,
  OPCIONES_RESUMEN_PREDETERMINADAS,
  normalizarOpcionesResumen,
  type NivelEstructura,
  type SeccionesResumenRenglones,
} from "@/modules/ordenes-pago/domain/resumen-renglones-orden";
import {
  ETIQUETA_NIVEL,
  aplicarEdiciones,
  claveNivel,
  claveTexto,
  contarEdiciones,
  formatearLempiras,
  interpretarMonto,
  normalizarEdiciones,
  sinEdiciones,
  type BaseDocumentoResumen,
  type DocumentoResumenEditable,
  type EdicionesDocumento,
} from "@/modules/ordenes-pago/domain/documento-resumen-editable";

const CLAVE_OPCIONES = "ordenes-pago:resumen-renglones:opciones";
const claveEdiciones = (noOrden: string) => `ordenes-pago:resumen-renglones:ediciones:v2:${noOrden}`;

const SECCIONES: { clave: keyof SeccionesResumenRenglones; etiqueta: string }[] = [
  { clave: "descripcion", etiqueta: "Descripción de la orden" },
  { clave: "beneficiarios", etiqueta: "Beneficiarios" },
  { clave: "codigos", etiqueta: "Códigos presupuestarios" },
  { clave: "conciliacion", etiqueta: "Monto del egreso y diferencia" },
  { clave: "firma", etiqueta: "Firma" },
];

function leer<T>(clave: string, normalizar: (valor: unknown) => T): T {
  try {
    const guardado = window.localStorage.getItem(clave);
    return normalizar(guardado ? JSON.parse(guardado) : null);
  } catch {
    return normalizar(null);
  }
}

function guardar(clave: string, valor: unknown) {
  try {
    window.localStorage.setItem(clave, JSON.stringify(valor));
  } catch {
    // Sin almacenamiento disponible, los cambios valen solo mientras el editor esté abierto.
  }
}

const mismosNiveles = (a: readonly NivelEstructura[], b: readonly NivelEstructura[]) =>
  a.length === b.length && a.every((nivel) => b.includes(nivel));

/** Texto editable en el lugar; crece con su contenido y se resalta si fue modificado. */
function Editable({
  valor,
  editado,
  onCambiar,
  etiqueta,
  multilinea = false,
  placeholder,
  className = "",
}: {
  valor: string;
  editado: boolean;
  onCambiar: (valor: string) => void;
  etiqueta: string;
  multilinea?: boolean;
  placeholder?: string;
  className?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const campo = ref.current;
    if (!campo) return;
    campo.style.height = "auto";
    campo.style.height = `${campo.scrollHeight}px`;
  }, [valor]);

  function alPresionar(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !multilinea) {
      event.preventDefault();
      event.currentTarget.blur();
    }
  }

  return (
    <textarea
      ref={ref}
      rows={1}
      value={valor}
      aria-label={etiqueta}
      title={editado ? "Texto modificado" : "Clic para editar"}
      placeholder={placeholder}
      spellCheck
      onChange={(event) => onCambiar(multilinea ? event.target.value : event.target.value.replace(/\n/g, " "))}
      onKeyDown={alPresionar}
      className={[
        "-mx-1 block w-[calc(100%+0.5rem)] resize-none overflow-hidden rounded-[3px] bg-transparent px-1 outline-none transition placeholder:text-slate-300",
        "hover:bg-amber-50 focus:bg-amber-50 focus:ring-1 focus:ring-amber-300",
        editado ? "bg-amber-50/70 shadow-[inset_2px_0_0_0_rgb(251,191,36)]" : "",
        className,
      ].join(" ")}
    />
  );
}

/**
 * Monto editable de una ejecución. Muestra el formato de lempiras y, al
 * enfocarlo, la cifra simple para escribir. Un valor inválido se descarta.
 */
function MontoEditable({
  monto,
  registrado,
  onCambiar,
}: {
  monto: number;
  registrado: number;
  onCambiar: (monto: number) => void;
}) {
  const [borrador, setBorrador] = useState<string | null>(null);
  const cancelado = useRef(false);
  const editado = Math.abs(monto - registrado) >= 0.005;

  function confirmar() {
    const valor = borrador === null || cancelado.current ? null : interpretarMonto(borrador);
    cancelado.current = false;
    if (valor !== null) onCambiar(valor);
    setBorrador(null);
  }

  return (
    <input
      type="text"
      inputMode="decimal"
      value={borrador ?? formatearLempiras(monto)}
      aria-label="Monto de la ejecución"
      title={editado ? `Monto modificado. Registrado: ${formatearLempiras(registrado)}` : "Clic para editar el monto"}
      onFocus={(event) => {
        setBorrador(monto.toFixed(2));
        const campo = event.currentTarget;
        requestAnimationFrame(() => campo.select());
      }}
      onChange={(event) => setBorrador(event.target.value)}
      onBlur={confirmar}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") {
          event.stopPropagation();
          cancelado.current = true;
          event.currentTarget.blur();
        }
      }}
      className={[
        "-mr-1 w-[calc(100%+0.25rem)] rounded-[3px] bg-transparent px-1 text-right text-[13px] font-bold tabular-nums outline-none transition",
        "hover:bg-amber-50 focus:bg-amber-50 focus:ring-1 focus:ring-amber-300",
        editado ? "bg-amber-50/70 shadow-[inset_-2px_0_0_0_rgb(251,191,36)]" : "",
      ].join(" ")}
    />
  );
}

/** Botón de nivel: oscuro si se muestra, tachado si se oculta. */
function ChipNivel({
  nivel,
  visible,
  tamano = "normal",
  onCambiar,
}: {
  nivel: NivelEstructura;
  visible: boolean;
  tamano?: "normal" | "pequeno";
  onCambiar: () => void;
}) {
  return (
    <button data-shortcut="432"
      type="button"
      aria-pressed={visible}
      title={visible ? `Ocultar ${ETIQUETA_NIVEL[nivel].toLowerCase()}` : `Mostrar ${ETIQUETA_NIVEL[nivel].toLowerCase()}`}
      onClick={onCambiar}
      className={[
        "rounded-full border font-medium transition",
        tamano === "pequeno" ? "h-5 px-2 text-[10px]" : "h-7 px-3 text-[12px]",
        visible
          ? "border-slate-800 bg-slate-800 text-white hover:bg-slate-600"
          : "border-slate-300 bg-white text-slate-400 line-through decoration-slate-400 hover:border-slate-500 hover:text-slate-700",
      ].join(" ")}
    >
      {ETIQUETA_NIVEL[nivel]}
    </button>
  );
}

export default function EditorResumenRenglonesModal({
  base,
  generando,
  error,
  onCerrar,
  onGenerar,
}: {
  base: BaseDocumentoResumen;
  generando: boolean;
  error?: string;
  onCerrar: () => void;
  onGenerar: (documento: DocumentoResumenEditable) => void | Promise<void>;
}) {
  const { noOrden } = base;
  const [opciones, setOpciones] = useState(() => leer(CLAVE_OPCIONES, normalizarOpcionesResumen));
  const [ediciones, setEdiciones] = useState<EdicionesDocumento>(() =>
    leer(claveEdiciones(noOrden), normalizarEdiciones)
  );

  useEffect(() => guardar(CLAVE_OPCIONES, opciones), [opciones]);
  useEffect(() => guardar(claveEdiciones(noOrden), ediciones), [ediciones, noOrden]);

  useEffect(() => {
    function alPresionarEscape(event: globalThis.KeyboardEvent) {
      if (event.key !== "Escape" || generando) return;
      const activo = document.activeElement;
      // Escape primero sale del texto que se está editando.
      if (activo instanceof HTMLTextAreaElement || activo instanceof HTMLInputElement) activo.blur();
      else onCerrar();
    }
    window.addEventListener("keydown", alPresionarEscape);
    return () => window.removeEventListener("keydown", alPresionarEscape);
  }, [generando, onCerrar]);

  const documento = useMemo(
    () => aplicarEdiciones(base, ediciones, opciones.niveles, opciones.secciones),
    [base, ediciones, opciones]
  );
  const originales = useMemo(() => new Map(base.ejecuciones.map((e) => [e.id, e])), [base.ejecuciones]);
  const { secciones } = documento;
  const cambios = contarEdiciones(ediciones);
  const conNivelesPropios = Object.keys(ediciones.niveles).length;

  function editarTexto(clave: string, valor: string, original: string) {
    setEdiciones((actual) => {
      const textos = { ...actual.textos };
      if (valor === original) delete textos[clave];
      else textos[clave] = valor;
      return { ...actual, textos };
    });
  }

  /** Props de un texto editable a partir de su clave y su valor original. */
  function texto(clave: string, valor: string, original: string, etiqueta: string) {
    return {
      valor,
      editado: clave in ediciones.textos,
      etiqueta,
      onCambiar: (nuevo: string) => editarTexto(clave, nuevo, original),
    };
  }

  function editarMonto(id: string, monto: number) {
    const registrado = originales.get(id)?.monto ?? 0;
    setEdiciones((actual) => {
      const montos = { ...actual.montos };
      if (Math.abs(monto - registrado) < 0.005) delete montos[id];
      else montos[id] = monto;
      return { ...actual, montos };
    });
  }

  /** Muestra u oculta un nivel solo en una ejecución. */
  function cambiarNivelEjecucion(id: string, nivel: NivelEstructura) {
    setEdiciones((actual) => {
      const visibles = actual.niveles[id] ?? opciones.niveles;
      const siguientes = NIVELES_ESTRUCTURA.filter((n) => (n === nivel ? !visibles.includes(n) : visibles.includes(n)));
      const niveles = { ...actual.niveles };
      if (mismosNiveles(siguientes, opciones.niveles)) delete niveles[id];
      else niveles[id] = siguientes;
      return { ...actual, niveles };
    });
  }

  function usarNivelesComunes(id: string) {
    setEdiciones((actual) => {
      const niveles = { ...actual.niveles };
      delete niveles[id];
      return { ...actual, niveles };
    });
  }

  function cambiarNivelComun(nivel: NivelEstructura) {
    setOpciones((actual) => ({
      ...actual,
      niveles: NIVELES_ESTRUCTURA.filter((n) => (n === nivel ? !actual.niveles.includes(n) : actual.niveles.includes(n))),
    }));
  }

  function cambiarSeccion(clave: keyof SeccionesResumenRenglones, visible: boolean) {
    setOpciones((actual) => ({ ...actual, secciones: { ...actual.secciones, [clave]: visible } }));
  }

  function quitarEjecucion(id: string) {
    setEdiciones((actual) => ({ ...actual, eliminados: [...new Set([...actual.eliminados, id])] }));
  }

  const diferencia = Math.round((documento.montoEgreso - documento.totalEjecutado) * 100) / 100;
  const columnas = secciones.codigos
    ? "grid-cols-[132px_76px_minmax(0,1fr)_120px]"
    : "grid-cols-[76px_minmax(0,1fr)_120px]";

  return (
    <div
      className="no-print fixed inset-0 z-[120] flex bg-slate-950/55 p-2 backdrop-blur-sm sm:p-5"
      role="presentation"
      onClick={(event) => event.stopPropagation()}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-editor-resumen"
        className="mx-auto flex h-full w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-slate-300 bg-white shadow-2xl"
      >
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-3.5">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
              Resumen de ejecuciones · Orden {noOrden}
            </div>
            <h2 id="titulo-editor-resumen" className="mt-0.5 text-lg font-semibold text-slate-950">
              Editar documento
            </h2>
            <p className="mt-0.5 text-[13px] text-slate-500">
              Cada ejecución es independiente: elija sus niveles en la barra gris sobre ella y haga clic en cualquier texto o monto para corregirlo.
            </p>
          </div>
          <button data-shortcut="433"
            type="button"
            onClick={onCerrar}
            disabled={generando}
            aria-label="Cerrar editor del resumen"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-300 text-slate-500 transition hover:border-slate-500 hover:text-slate-900 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <aside className="shrink-0 space-y-5 overflow-auto border-b border-slate-200 bg-slate-50/70 px-5 py-4 lg:w-64 lg:border-b-0 lg:border-r">
            <fieldset>
              <legend className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
                Niveles comunes
              </legend>
              <p className="mt-1 text-[11px] leading-4 text-slate-500">
                Se aplican a las ejecuciones sin selección propia.
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {NIVELES_ESTRUCTURA.map((nivel) => (
                  <ChipNivel
                    key={nivel}
                    nivel={nivel}
                    visible={opciones.niveles.includes(nivel)}
                    onCambiar={() => cambiarNivelComun(nivel)}
                  />
                ))}
              </div>
              {conNivelesPropios > 0 && (
                <button data-shortcut="434"
                  type="button"
                  onClick={() => setEdiciones((actual) => ({ ...actual, niveles: {} }))}
                  className="mt-2 flex items-center gap-1.5 text-[12px] font-medium text-slate-600 hover:text-slate-950"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Aplicar a todas ({conNivelesPropios} con selección propia)
                </button>
              )}
            </fieldset>

            <fieldset>
              <legend className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
                Mostrar
              </legend>
              <div className="mt-1.5 grid gap-0.5 sm:grid-cols-2 lg:grid-cols-1">
                {SECCIONES.map(({ clave, etiqueta }) => (
                  <label
                    key={clave}
                    className="flex cursor-pointer items-center gap-2.5 rounded-md px-1.5 py-1 text-[13px] text-slate-800 transition hover:bg-white"
                  >
                    <input data-shortcut="435"
                      type="checkbox"
                      checked={opciones.secciones[clave]}
                      onChange={(event) => cambiarSeccion(clave, event.target.checked)}
                      className="h-3.5 w-3.5 shrink-0 accent-slate-900"
                    />
                    {etiqueta}
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="space-y-1.5 border-t border-slate-200 pt-4 text-[12px]">
              {ediciones.eliminados.length > 0 && (
                <button data-shortcut="436"
                  type="button"
                  onClick={() => setEdiciones((actual) => ({ ...actual, eliminados: [] }))}
                  className="flex items-center gap-1.5 font-medium text-slate-600 hover:text-slate-950"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restaurar ejecuciones quitadas ({ediciones.eliminados.length})
                </button>
              )}
              {cambios > 0 && (
                <button data-shortcut="437"
                  type="button"
                  onClick={() => setEdiciones(sinEdiciones())}
                  className="flex items-center gap-1.5 font-medium text-slate-600 hover:text-slate-950"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Deshacer todos los cambios
                </button>
              )}
              <button data-shortcut="438"
                type="button"
                onClick={() => setOpciones(normalizarOpcionesResumen(OPCIONES_RESUMEN_PREDETERMINADAS))}
                className="flex items-center gap-1.5 font-medium text-slate-600 hover:text-slate-950"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Mostrar todo
              </button>
            </div>
          </aside>

          {/* Hoja: reproduce la composición del PDF. */}
          <div className="min-h-0 flex-1 overflow-auto bg-slate-100 px-3 py-6 sm:px-10">
            <article className="mx-auto w-full max-w-[760px] bg-white px-6 py-8 text-slate-900 shadow-sm ring-1 ring-slate-200 sm:px-14">
              <Image src="/membrete.svg" alt="Membrete municipal" width={1600} height={240} className="mx-auto block h-auto w-full max-w-[600px]" />

              <div className="mt-8">
                <Editable
                  {...texto(claveTexto("documento", "encabezado"), documento.encabezado, base.encabezado, "Encabezado")}
                  className="text-[10px] font-bold uppercase tracking-[0.04em] text-slate-500"
                />
                <Editable
                  {...texto(claveTexto("documento", "titulo"), documento.titulo, base.titulo, "Título")}
                  className="mt-1 text-[24px] font-bold leading-tight text-slate-950"
                />
              </div>

              <dl className="mt-5 space-y-2">
                {documento.campos.map((campo) => {
                  if (campo.id === "descripcion" && !secciones.descripcion) return null;
                  if (campo.id === "beneficiarios" && !secciones.beneficiarios) return null;
                  const original = base.campos.find((c) => c.id === campo.id)!;
                  const id = `campo-${campo.id}`;
                  return (
                    <div key={campo.id} className="grid grid-cols-[120px_minmax(0,1fr)] gap-x-2">
                      <dt>
                        <Editable
                          {...texto(claveTexto(id, "etiqueta"), campo.etiqueta, original.etiqueta, "Etiqueta del campo")}
                          className="pt-0.5 text-[9.5px] font-bold uppercase text-slate-500"
                        />
                      </dt>
                      <dd>
                        <Editable
                          {...texto(claveTexto(id, "valor"), campo.valor, original.valor, campo.etiqueta)}
                          multilinea={campo.id === "descripcion" || campo.id === "beneficiarios"}
                          className={["text-[13px] leading-[1.45]", campo.destacado ? "font-bold" : ""].join(" ")}
                        />
                      </dd>
                    </div>
                  );
                })}
              </dl>

              <div className={["mt-6 grid gap-x-2 border-b border-slate-900 pb-2 text-[9.5px] font-bold uppercase text-slate-500", columnas].join(" ")}>
                {secciones.codigos && <div>Código</div>}
                <div className="col-span-2">Estructura presupuestaria y renglón</div>
                <div className="text-right">Monto</div>
              </div>

              {documento.ejecuciones.length === 0 && (
                <p className="py-6 text-[13px] text-slate-500">
                  No quedan ejecuciones en el documento. Use «Restaurar ejecuciones quitadas» para recuperarlas.
                </p>
              )}

              {documento.ejecuciones.map((ejecucion, indice) => {
                const original = originales.get(ejecucion.id)!;
                const visibles = ejecucion.niveles.map((n) => n.nivel);
                return (
                  <section
                    key={ejecucion.id}
                    aria-label={`Ejecución ${indice + 1}`}
                    className={indice === 0 ? "pt-2" : "mt-3 border-t border-slate-200 pt-3"}
                  >
                    {/* Barra de la ejecución: solo en el editor, no se imprime. */}
                    <div className="mb-1.5 flex flex-wrap items-center gap-1.5 rounded-md bg-slate-50 px-2 py-1 ring-1 ring-slate-200/70">
                      <span className="mr-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                        Ejecución {indice + 1}
                      </span>
                      {ejecucion.nivelesDisponibles.map((nivel) => (
                        <ChipNivel
                          key={nivel}
                          nivel={nivel}
                          tamano="pequeno"
                          visible={visibles.includes(nivel)}
                          onCambiar={() => cambiarNivelEjecucion(ejecucion.id, nivel)}
                        />
                      ))}
                      {ejecucion.nivelesDisponibles.length === 0 && (
                        <span className="text-[10px] text-slate-400">Sin estructura registrada</span>
                      )}
                      {ejecucion.nivelesPropios && (
                        <button data-shortcut="439"
                          type="button"
                          onClick={() => usarNivelesComunes(ejecucion.id)}
                          className="text-[10px] font-medium text-slate-500 underline-offset-2 hover:text-slate-900 hover:underline"
                        >
                          Usar niveles comunes
                        </button>
                      )}
                      <button data-shortcut="440"
                        type="button"
                        onClick={() => quitarEjecucion(ejecucion.id)}
                        title="Quitar esta ejecución del documento"
                        aria-label={`Quitar la ejecución ${indice + 1} del documento`}
                        className="ml-auto inline-flex h-5 w-5 items-center justify-center rounded-full text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {ejecucion.niveles.map((nivel) => {
                      const nivelOriginal = original.niveles.find((n) => n.nivel === nivel.nivel)!;
                      return (
                        <div key={nivel.nivel} className={["grid items-start gap-x-2 pt-0.5", columnas].join(" ")}>
                          {secciones.codigos && (
                            <Editable
                              {...texto(claveNivel(ejecucion.id, nivel.nivel, "codigo"), nivel.codigo, nivelOriginal.codigoRuta, "Código del nivel")}
                              className="pt-px text-[11px] tabular-nums text-slate-500"
                            />
                          )}
                          <Editable
                            {...texto(claveNivel(ejecucion.id, nivel.nivel, "etiqueta"), nivel.etiqueta, ETIQUETA_NIVEL[nivel.nivel], "Etiqueta del nivel")}
                            className="pt-1 text-[8.5px] font-bold uppercase text-slate-400"
                          />
                          <Editable
                            {...texto(claveNivel(ejecucion.id, nivel.nivel, "nombre"), nivel.nombre, nivelOriginal.nombre, nivel.etiqueta)}
                            placeholder="Sin nombre"
                            className="text-[13px] font-bold leading-snug"
                          />
                          <div />
                        </div>
                      );
                    })}

                    <div className={["grid items-start gap-x-2", ejecucion.niveles.length ? "pt-1" : "", columnas].join(" ")}>
                      {secciones.codigos && (
                        <Editable
                          {...texto(claveTexto(ejecucion.id, "codigo"), ejecucion.codigo, original.codigoPresupuestario, "Código presupuestario")}
                          className="pt-px text-[11px] tabular-nums text-slate-500"
                        />
                      )}
                      <Editable
                        {...texto(claveTexto(ejecucion.id, "objeto"), ejecucion.objeto, original.objeto, "Objeto del gasto")}
                        className="text-[11.5px] tabular-nums text-slate-500"
                      />
                      <Editable
                        {...texto(claveTexto(ejecucion.id, "descripcion"), ejecucion.descripcion, original.descripcion, "Descripción del renglón")}
                        className="text-[13px] leading-snug"
                      />
                      <MontoEditable
                        monto={ejecucion.monto}
                        registrado={original.monto}
                        onCambiar={(monto) => editarMonto(ejecucion.id, monto)}
                      />
                    </div>
                  </section>
                );
              })}

              <div className="mt-5 border-t border-slate-900 pt-3">
                <div className="ml-auto grid w-fit grid-cols-[auto_120px] gap-x-6 gap-y-1 text-right tabular-nums">
                  <span className="text-[14px] font-bold">Total ejecutado</span>
                  <span className="text-[14px] font-bold">{formatearLempiras(documento.totalEjecutado)}</span>
                  {secciones.conciliacion && Math.abs(diferencia) > 0.005 && (
                    <>
                      <span className="text-[12px] text-slate-500">Monto del egreso</span>
                      <span className="text-[12px] text-slate-500">{formatearLempiras(documento.montoEgreso)}</span>
                      <span className="text-[12px] text-slate-500">{diferencia > 0 ? "Pendiente de ejecutar" : "Ejecutado en exceso"}</span>
                      <span className="text-[12px] text-slate-500">{formatearLempiras(Math.abs(diferencia))}</span>
                    </>
                  )}
                </div>
              </div>

              <div className="mt-5">
                <div className="text-[9.5px] font-bold uppercase text-slate-500">Observaciones</div>
                <Editable
                  valor={ediciones.observacion}
                  editado={false}
                  etiqueta="Observaciones"
                  multilinea
                  placeholder="Agregar una observación (opcional; si queda vacía no se imprime)"
                  onCambiar={(observacion) => setEdiciones((actual) => ({ ...actual, observacion }))}
                  className="mt-1 min-h-[1.6em] text-[12.5px] leading-snug"
                />
              </div>

              {secciones.firma && (
                <div className="mx-auto mt-14 w-72 border-t border-slate-900 pt-2 text-center">
                  <Editable
                    {...texto(claveTexto("documento", "firmante"), documento.firmante, base.firmante, "Firmante")}
                    className="text-center text-[13.5px] font-bold"
                  />
                  <Editable
                    {...texto(claveTexto("documento", "cargo"), documento.cargo, base.cargo, "Cargo")}
                    className="text-center text-[11.5px] text-slate-500"
                  />
                </div>
              )}

              <div className="mt-10 flex items-start gap-1 border-t border-slate-200 pt-2 text-[10px] text-slate-400">
                <div className="min-w-0 max-w-[60%]">
                  <Editable {...texto(claveTexto("documento", "pie"), documento.pie, base.pie, "Pie de página")} />
                </div>
                <span className="whitespace-nowrap">· Emitido el {documento.fechaEmision}</span>
              </div>
            </article>
          </div>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3">
          <div className="text-[12px] text-slate-500" role="status" aria-live="polite">
            {error ? (
              <span className="text-rose-700">{error}</span>
            ) : cambios > 0 ? (
              `${cambios} ${cambios === 1 ? "cambio guardado" : "cambios guardados"} para esta orden. Solo afectan al documento, no a la ejecución registrada.`
            ) : (
              "Los cambios afectan solo al documento impreso, no a la ejecución registrada."
            )}
          </div>
          <div className="flex gap-2">
            <button data-shortcut="441"
              type="button"
              onClick={onCerrar}
              disabled={generando}
              className="h-8 rounded-md border border-slate-300 bg-white px-4 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-700 transition hover:border-slate-600 disabled:opacity-50"
            >
              Cerrar
            </button>
            <button data-shortcut="442"
              type="button"
              onClick={() => void onGenerar(documento)}
              disabled={generando}
              className="inline-flex h-8 items-center gap-2 rounded-md bg-slate-900 px-4 text-[11px] font-semibold uppercase tracking-[0.12em] text-white transition hover:bg-slate-700 disabled:cursor-wait disabled:opacity-70"
            >
              {generando ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
              {generando ? "Generando…" : "Generar PDF"}
            </button>
          </div>
        </footer>
      </section>
    </div>
  );
}
