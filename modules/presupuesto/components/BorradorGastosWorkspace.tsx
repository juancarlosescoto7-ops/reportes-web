"use client";

import { Check, CheckCheck, ChevronDown, ChevronRight, ClipboardList, Eye, EyeOff, GripVertical, Merge, Pencil, Plus, RefreshCw, RotateCcw, Sparkles, Trash2, Undo2, X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import CrearObjetoGastoBorrador from "./CrearObjetoGastoBorrador";
import BorradorPresupuestoLayout, { claseBotonFlotante, claseVeloFlotante } from "./BorradorPresupuestoLayout";
import {
  BotonNuevaPieza,
  ELEMENTO_PRESUPUESTO_DRAG_TYPE,
  ElementosPresupuestoProvider,
  ReutilizarNivelPresupuesto,
  ZonaInsercionPresupuesto,
} from "./ElementosReutilizablesPresupuesto";
import {
  nombreEsSin, prepararElemento,
  type ElementoParaInsertar, type ElementoInsertado,
} from "@/modules/presupuesto/domain/elementos-presupuesto";
import {
  actualizarMontoCodigoBorrador,
  actualizarNivelBorrador,
  crearNivelBorrador,
  eliminarNivelBorrador,
  obtenerBorradorPresupuesto,
  retirarCodigoBorrador,
  type CodigoBorrador,
  type NivelBorrador,
  type RegistroNivelBorrador,
  type RespuestaBorrador,
} from "@/modules/presupuesto/services/borradorPresupuesto";
import {
  analizarRecomendaciones,
  claveReubicacion,
  codigoRuta,
  MENSAJES_REVISION,
  nombresEquivalentes,
  normalizarTexto,
  puedeReubicar,
  siguienteFragmento,
  type MotivoRevision,
  type NivelReubicable,
  type Recomendacion,
  type Reubicacion,
  type Reubicaciones,
} from "@/modules/presupuesto/domain/recomendaciones-borrador";
import {
  aprobarRecomendaciones,
  obtenerFuentesRecomendacion,
  type FuentesRecomendacion,
} from "@/modules/presupuesto/services/recomendacionesBorrador";

const LEVELS: NivelBorrador[] = ["Programa", "SubPrograma", "Proyecto", "Actividad", "Obra"];
const LABELS: Record<NivelBorrador, string> = { Programa: "Programa", SubPrograma: "Subprograma", Proyecto: "Proyecto", Actividad: "Actividad", Obra: "Obra" };
const money = (value: unknown) => (Number(value) || 0).toLocaleString("es-HN", { style: "currency", currency: "HNL", minimumFractionDigits: 2 });

// Columnas del árbol: nombre, monto y (si se muestran) sugerencias.
const COLS_CON_SUGERIDO = "grid-cols-[minmax(0,1fr)_minmax(140px,190px)_minmax(150px,190px)]";
const COLS_SIN_SUGERIDO = "grid-cols-[minmax(0,1fr)_minmax(140px,190px)]";
// Las acciones de cada fila solo aparecen al pasar el cursor o al enfocar la fila con el teclado.
const ACCIONES_OCULTAS = "inline-flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100";
const BOTON_ICONO = "grid h-7 w-7 shrink-0 place-items-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40";
const sangria = (depth: number) => 8 + depth * 22;

export default function BorradorGastosWorkspace({ data, onChanged }: { data: RespuestaBorrador; onChanged: () => Promise<void> }) {
  const [formOpen, setFormOpen] = useState(false);
  const creatingLevel = useRef(false);
  const anio = data.borrador?.anio ?? 0;
  const [fuentes, setFuentes] = useState<FuentesRecomendacion | null>(null);
  const [analizando, setAnalizando] = useState(false);
  const [avisoSugerencias, setAvisoSugerencias] = useState("");
  const [verSugerido, setVerSugerido] = useState(true);

  const claveSugerencias = `presupuesto:sugerencias:v1:${data.borrador?.id ?? ""}`;
  // Montos sugeridos cambiados a mano (por código del ejercicio anterior) y sugerencias llevadas a
  // niveles existentes; se guardan en el navegador, por borrador.
  const [ajustes, guardarAjustes] = useGuardadoLocal<Record<string, number>>(`presupuesto:sugerencias-ajustes:v1:${data.borrador?.id ?? ""}`);
  const [reubicaciones, guardarReubicaciones] = useGuardadoLocal<Reubicaciones>(`presupuesto:sugerencias-ubicaciones:v1:${data.borrador?.id ?? ""}`);
  const [confirmadas, guardarConfirmadas] = useGuardadoLocal<Record<string, boolean>>(`presupuesto:sugerencias-confirmadas:v1:${data.borrador?.id ?? ""}`);
  const [arrastre, setArrastre] = useState<ArrastreSugerencia | null>(null);

  // Respaldo por si la fila arrastrada desaparece antes de soltarla (su dragend no llegaría): se
  // limpia al terminar cualquier arrastre o con el siguiente clic. El drop va sin captura: limpiarlo
  // antes dejaría sin datos al destino que lo recibe.
  useEffect(() => {
    if (!arrastre) return;
    const terminar = () => setArrastre(null);
    window.addEventListener("dragend", terminar, true);
    window.addEventListener("drop", terminar);
    window.addEventListener("mousedown", terminar, true);
    return () => {
      window.removeEventListener("dragend", terminar, true);
      window.removeEventListener("drop", terminar);
      window.removeEventListener("mousedown", terminar, true);
    };
  }, [arrastre]);

  // Solo se analiza al presionar el botón; al volver a la pantalla se usa el último análisis guardado.
  useEffect(() => {
    try {
      const guardado = window.localStorage.getItem(claveSugerencias);
      setFuentes(guardado ? (JSON.parse(guardado) as FuentesRecomendacion) : null);
    } catch {
      setFuentes(null);
    }
  }, [claveSugerencias]);

  // Llevar sugerencias (por sus claves de origen) a un nivel existente, o devolverlas a su lugar.
  const reubicar = useCallback((claves: string[], destino: Reubicacion) => guardarReubicaciones((actual) => ({
    ...actual, ...Object.fromEntries(claves.map((clave) => [clave, destino])),
  })), [guardarReubicaciones]);
  const restaurar = useCallback((claves: string[]) => guardarReubicaciones((actual) => Object.fromEntries(
    Object.entries(actual).filter(([clave]) => !claves.includes(clave)),
  )), [guardarReubicaciones]);

  // Confirmar un renglón por revisar lo convierte en sugerencia (cuenta en los techos); quitar la
  // confirmación lo devuelve a «Por revisar».
  const confirmar = useCallback((codigos: string[], valor: boolean) => guardarConfirmadas((actual) => {
    const siguiente = { ...actual };
    for (const codigo of codigos) {
      if (valor) siguiente[codigo] = true;
      else delete siguiente[codigo];
    }
    return siguiente;
  }), [guardarConfirmadas]);

  // null vuelve al monto calculado.
  const ajustar = useCallback((codigo: string, monto: number | null) => guardarAjustes((actual) => {
    const siguiente = { ...actual };
    if (monto === null) delete siguiente[codigo];
    else siguiente[codigo] = monto;
    return siguiente;
  }), [guardarAjustes]);

  async function cargarSugerencias() {
    if (!anio || analizando) return;
    setAnalizando(true);
    setAvisoSugerencias("");
    try {
      const [nuevas] = await Promise.all([obtenerFuentesRecomendacion(anio), onChanged()]);
      setFuentes(nuevas);
      setVerSugerido(true);
      setAvisoSugerencias(nuevas.advertencias.join(" "));
      try {
        window.localStorage.setItem(claveSugerencias, JSON.stringify(nuevas));
      } catch {
        setAvisoSugerencias("El análisis no cabe en el almacenamiento del navegador: se perderá al salir de la pantalla.");
      }
    } catch (error) {
      setAvisoSugerencias(error instanceof Error ? error.message : "No se pudieron calcular las sugerencias.");
    } finally {
      setAnalizando(false);
    }
  }

  // Se recalcula con cada cambio del borrador: lo aprobado descuenta techos al instante.
  const analisis = useMemo(() => fuentes ? analizarRecomendaciones({
    renglones: fuentes.renglones,
    compromisos: fuentes.compromisos,
    borrador: data,
    parametros: { ajustePorcentaje: 0, fechaCorte: new Date(fuentes.generadoEn), ejercicioBase: fuentes.ejercicioBase },
    ajustes,
    reubicaciones,
    confirmadas,
  }) : null, [fuentes, data, ajustes, reubicaciones, confirmadas]);
  const conSugerido = Boolean(analisis) && verSugerido;
  const { programas: tree, revision } = useMemo(() => makeTree(data, conSugerido && analisis ? analisis.recomendaciones : []), [data, analisis, conSugerido]);
  const propuestaRevision = revision.reduce((sum, node) => sum + (node.propuesta ?? 0), 0);
  const renglonesRevision = revision.reduce((sum, node) => sum + contarRenglones(node), 0);
  const total = tree.reduce((sum, node) => sum + node.amount, 0);
  const totalSugerido = tree.reduce((sum, node) => sum + node.suggested, 0);
  const destelloTotal = useDestello(total);

  const aprobar = useCallback(async (recs: Recomendacion[]) => {
    if (!data.borrador || !recs.length) return "";
    const resultados = await aprobarRecomendaciones(data.borrador.id, recs);
    // Lo aprobado sale de lo sugerido: su ajuste manual ya no hace falta.
    const aprobados = new Set(resultados.filter((item) => item.ok).map((item) => item.codigo));
    if (aprobados.size) guardarAjustes((actual) => Object.fromEntries(Object.entries(actual).filter(([codigo]) => !aprobados.has(codigo))));
    await onChanged();
    const fallos = resultados.filter((item) => !item.ok);
    return fallos.length ? `${resultados.length - fallos.length} aprobado(s). ${fallos[0].error}` : "Aprobado";
  }, [data.borrador, onChanged, guardarAjustes]);

  async function insertarElemento(pieza: ElementoParaInsertar, parentId?: string): Promise<ElementoInsertado> {
    if (creatingLevel.current) throw new Error("Espera a que termine la inserción anterior.");
    if (!data.borrador) throw new Error("Primero inicia el borrador presupuestario.");
    creatingLevel.current = true;
    try {
      const actual = await obtenerBorradorPresupuesto(data.borrador.anio);
      if (actual.borrador?.id !== data.borrador.id) throw new Error("El borrador ha cambiado. Recarga antes de continuar.");
      const { fragmento, codigo, nombre, existente } = prepararElemento(actual, pieza, parentId);
      if (existente) {
        await onChanged();
        return { id: existente.id, codigo: existente.codigo, nombre: existente.nombre, existente: true };
      }
      const created = await crearNivelBorrador({
        borradorId: data.borrador.id, nivel: pieza.nivel, parentId,
        fragmento, nombre,
      });
      await onChanged();
      return { id: created.id, codigo, nombre };
    } finally {
      creatingLevel.current = false;
    }
  }

  const cols = conSugerido ? COLS_CON_SUGERIDO : COLS_SIN_SUGERIDO;
  const contexto = useMemo(() => ({ data, onChanged, aprobar, ajustar, reubicar, restaurar, confirmar, arrastre, setArrastre, conSugerido, cols }), [data, onChanged, aprobar, ajustar, reubicar, restaurar, confirmar, arrastre, conSugerido, cols]);

  const acciones = (
    <>
      <button data-shortcut="203" type="button" onClick={() => setFormOpen(true)} title="Formulario de estructura" aria-label="Abrir formulario de estructura" className={claseBotonFlotante}>
        <Plus className="h-4 w-4" aria-hidden="true" />
      </button>
      <BotonNuevaPieza />
      <button data-shortcut="455" type="button" onClick={() => void cargarSugerencias()} disabled={analizando} title={fuentes ? `Volver a calcular: lo gastado en ${fuentes.ejercicioBase} + proyección de gastos fijos + cuentas por pagar · Último análisis: ${new Date(fuentes.generadoEn).toLocaleString("es-HN")}` : `Sugerir montos: lo gastado en ${anio - 1} + proyección de gastos fijos + cuentas por pagar`} aria-label="Actualizar sugerencias" className={claseBotonFlotante}>
        {analizando ? <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Sparkles className="h-4 w-4" aria-hidden="true" />}
      </button>
      {fuentes ? (
        <button data-shortcut="464" type="button" aria-pressed={verSugerido} onClick={() => setVerSugerido((actual) => !actual)} title={verSugerido ? "Ocultar sugerencias" : "Mostrar sugerencias"} aria-label="Mostrar u ocultar sugerencias" className={claseBotonFlotante}>
          {verSugerido ? <Eye className="h-4 w-4" aria-hidden="true" /> : <EyeOff className="h-4 w-4" aria-hidden="true" />}
        </button>
      ) : null}
    </>
  );

  return (
    <div className="relative flex h-full min-h-[420px] flex-col overflow-hidden bg-white">
      <ElementosPresupuestoProvider key={data.borrador?.id} storageKey={`presupuesto:piezas:v1:${data.borrador?.id}`} onInsertar={insertarElemento}>
        <BorradorPresupuestoLayout data={data} techosAnalisis={conSugerido ? analisis?.techos : undefined} acciones={acciones}>
          <ArbolContext.Provider value={contexto}>
            <div className="min-h-0 flex-1 overflow-auto">
              <div className="mx-auto w-full min-w-[640px] max-w-6xl px-4 pb-32 pt-6 sm:px-10">
                <header className="mb-8 flex items-end justify-between gap-6">
                  <div>
                    <p className="text-xs text-slate-400">Total de gastos</p>
                    <p key={destelloTotal} className={`-mx-2 mt-1 inline-block rounded-xl px-2 text-4xl font-semibold tracking-tight tabular-nums text-[#003331] ${destelloTotal ? "destello-monto" : ""}`}>{money(total)}</p>
                  </div>
                  {conSugerido ? (
                    <div className="text-right">
                      <p className="text-xs text-slate-400">Sugerido</p>
                      <p className="mt-1 text-lg tabular-nums text-emerald-700/80">{money(totalSugerido)}</p>
                    </div>
                  ) : null}
                </header>
                {avisoSugerencias ? <p role="status" className="-mt-4 mb-6 text-xs text-amber-700">{avisoSugerencias}</p> : null}

                <ZonaInsercionPresupuesto nivel={null} nombre="la raíz del presupuesto" sangria={sangria(1)}>
                  {(accionesRaiz) => (
                    <div className={`group grid ${cols} items-center gap-x-4 border-b border-slate-100 pb-2 pl-2 pr-2 text-[11px] text-slate-400`}>
                      <span className="flex min-h-7 items-center gap-1">Programas<span className={tree.length ? ACCIONES_OCULTAS : "inline-flex items-center"}>{accionesRaiz}</span></span>
                      <span className="text-right">Monto</span>
                      {conSugerido ? <span className="pr-8 text-right">Sugerido</span> : null}
                    </div>
                  )}
                </ZonaInsercionPresupuesto>
                <div className="mt-2">
                  {tree.length
                    ? tree.map((node) => <Row key={node.id} node={node} depth={0} />)
                    : <p className="py-16 text-center text-sm text-slate-400">Aún no hay programas. Usa + junto a «Programas» para empezar.</p>}
                </div>

                {revision.length ? (
                  <section aria-labelledby="titulo-por-revisar" className="mt-16 border-t border-dashed border-slate-200 pt-6">
                    <header className="mb-3 flex items-end justify-between gap-6 px-2">
                      <div>
                        <h2 id="titulo-por-revisar" className="text-sm font-semibold text-slate-700">Por revisar</h2>
                        <p className="mt-0.5 max-w-xl text-xs leading-5 text-slate-400">No cuentan en los techos ni en lo sugerido hasta confirmarlas. Arrástralas (o usa «Unir») a un programa, subprograma… existente, o confírmalas con ✓.</p>
                      </div>
                      <p className="shrink-0 text-right text-xs text-slate-400">{renglonesRevision} renglones<br /><span className="tabular-nums text-amber-700">{money(propuestaRevision)}</span> propuestos</p>
                    </header>
                    {revision.map((node) => <Row key={node.id} node={node} depth={0} />)}
                  </section>
                ) : null}
              </div>
            </div>
          </ArbolContext.Provider>
        </BorradorPresupuestoLayout>
      </ElementosPresupuestoProvider>
      {formOpen ? <FloatingBudgetForm data={data} onChanged={onChanged} onCrearNivel={insertarElemento} onClose={() => setFormOpen(false)} /> : null}
    </div>
  );
}

type TreeNode = {
  id: string; code: string; name: string; level: NivelBorrador | "Codigo"; amount: number; children: TreeNode[]; codigo?: CodigoBorrador;
  suggested: number; rec?: Recomendacion; ghost?: boolean;
  /** Sugerencias: claves de origen con las que se lleva la fila a otro nivel al arrastrarla. */
  origenes?: string[];
  /** Sugerencias: reubicaciones que trajeron la fila aquí (para devolverla a su lugar). */
  deshacer?: string[];
  /** Por revisar sin confirmar: no cuenta en los techos ni en lo sugerido. */
  porConfirmar?: boolean;
  propuesta?: number;
};
type Aprobar = (recs: Recomendacion[]) => Promise<string>;
type ArrastreSugerencia = { nivel: NivelReubicable; nombre: string; origenes: string[] };
type Arbol = {
  data: RespuestaBorrador; onChanged: () => Promise<void>; aprobar: Aprobar; ajustar: (codigo: string, monto: number | null) => void;
  reubicar: (claves: string[], destino: Reubicacion) => void; restaurar: (claves: string[]) => void;
  confirmar: (codigos: string[], valor: boolean) => void;
  arrastre: ArrastreSugerencia | null; setArrastre: (arrastre: ArrastreSugerencia | null) => void;
  conSugerido: boolean; cols: string;
};
const SUGERENCIA_DRAG_TYPE = "application/x-sugerencia-presupuesto";
const sinRepetir = (lista: string[] | undefined, clave: string) => lista?.includes(clave) ? lista : [...(lista ?? []), clave];

// Estado guardado en el navegador bajo una clave (se vuelve a leer si la clave cambia).
// El árbol solo se muestra en el navegador, tras cargar el borrador, así que se lee al renderizar.
function leerGuardado<T extends object>(clave: string): T {
  if (typeof window === "undefined") return {} as T;
  try {
    const guardado = window.localStorage.getItem(clave);
    return guardado ? (JSON.parse(guardado) as T) : ({} as T);
  } catch {
    return {} as T;
  }
}

function useGuardadoLocal<T extends object>(clave: string) {
  const [estado, setEstado] = useState(() => ({ clave, valor: leerGuardado<T>(clave) }));
  let actual = estado;
  if (estado.clave !== clave) {
    actual = { clave, valor: leerGuardado<T>(clave) };
    setEstado(actual);
  }
  const guardar = useCallback((cambiar: (valor: T) => T) => {
    setEstado((previo) => {
      const siguiente = cambiar(previo.valor);
      try { window.localStorage.setItem(previo.clave, JSON.stringify(siguiente)); } catch { /* solo se pierde al salir */ }
      return { clave: previo.clave, valor: siguiente };
    });
  }, []);
  return [actual.valor, guardar] as const;
}

const ArbolContext = createContext<Arbol | null>(null);

function useArbol() {
  const arbol = useContext(ArbolContext);
  if (!arbol) throw new Error("Las filas del árbol requieren su proveedor.");
  return arbol;
}

// Cuenta los cambios de un monto para volver a montar su texto y reproducir el resaltado.
function useDestello(valor: number) {
  const [previo, setPrevio] = useState(valor);
  const [cambios, setCambios] = useState(0);
  if (previo !== valor) {
    setPrevio(valor);
    setCambios((actual) => actual + 1);
  }
  return cambios;
}

function makeTree(data: RespuestaBorrador, recomendaciones: Recomendacion[]) {
  const programs: TreeNode[] = data.programas.map((row) => ({ id: row.id, code: row.codigo, name: row.nombre, level: "Programa", amount: 0, suggested: 0, children: [] }));
  const nodes = new Map<string, TreeNode>(programs.map((node) => [node.id, node]));
  const add = (rows: RegistroNivelBorrador[], parentKey: keyof RegistroNivelBorrador, level: NivelBorrador) => {
    for (const row of rows) {
      const node: TreeNode = { id: row.id, code: row.codigo, name: row.nombre, level, amount: 0, suggested: 0, children: [] };
      nodes.set(row.id, node);
      nodes.get(String(row[parentKey]))?.children.push(node);
    }
  };
  add(data.subprogramas, "programa_id", "SubPrograma");
  add(data.proyectos, "subprograma_id", "Proyecto");
  add(data.actividades, "proyecto_id", "Actividad");
  add(data.obras, "actividad_id", "Obra");
  const objetos = new Map(data.objetosGasto.map((item) => [item.id, item.nombre]));
  for (const code of data.codigos) {
    const nombreObjeto = objetos.get(code.objeto) ?? code.objeto;
    const prefix = `${code.objeto} - `;
    const name = nombreObjeto.startsWith(prefix) ? nombreObjeto.slice(prefix.length) : nombreObjeto;
    nodes.get(code.obra_id)?.children.push({ id: code.id, code: code.codigo, name, level: "Codigo", amount: Number(code.monto) || 0, suggested: 0, children: [], codigo: code });
  }

  // Sugerencias: cada renglón del ejercicio anterior se cuelga de los niveles que ya existen en el
  // borrador (programa por código, demás niveles por nombre). Solo lo que falta se muestra como
  // fila por registrar, con el código que el borrador le asignará.
  const codigos = new Map<string, TreeNode>();
  for (const node of nodes.values()) for (const child of node.children) if (child.codigo) codigos.set(child.id, child);
  const porRevisar: Recomendacion[] = [];
  for (const rec of recomendaciones) {
    const existente = rec.ubicacion.codigoExistente ? codigos.get(rec.ubicacion.codigoExistente.id) : undefined;
    // Ya aprobado (registrado con monto): no se sugiere nada. Registrado en cero: la sugerencia se
    // muestra en su fila para aprobarla ahí.
    if (rec.aprobado) continue;
    // Por revisar: al final, salvo que ya se haya llevado a un nivel existente; ahí se ve, pero sin
    // contar hasta confirmarla.
    const sinConfirmar = rec.estado === "POR_CONFIRMAR";
    if (sinConfirmar && !rec.reubicacion) { porRevisar.push(rec); continue; }
    if (existente) {
      existente.rec = rec;
      existente.suggested = rec.sugerido;
      existente.propuesta = sinConfirmar ? rec.necesidad : 0;
      existente.porConfirmar = sinConfirmar;
      continue;
    }
    if (!sinConfirmar && (!rec.aprobable || (rec.sugerido <= 0 && !rec.modificado))) continue;
    let hermanos = programs;
    let codigoPadre = "";
    // La opción de devolver a su lugar va en la primera fila sugerida bajo el destino.
    let pendienteDeshacer = rec.reubicacion;
    rec.ubicacion.pasos.forEach((paso, indice) => {
      const ruta = rec.renglon.ruta[indice];
      const nivel = paso.nivel as NivelBorrador;
      let destino = paso.existente ? nodes.get(paso.existente.id) : undefined;
      destino ??= hermanos.find((node) => node.ghost && node.level === nivel && nombresEquivalentes(node.name, paso.nombre));
      if (!destino) {
        const fragmento = siguienteFragmento(hermanos.filter((node) => node.level === nivel).map((node) => ({ codigo: node.code })), ruta);
        const code = nivel === "Programa" ? fragmento : `${codigoPadre} ${fragmento}`;
        destino = { id: `sugerido:${nivel}:${code}:${paso.nombre}`, code, name: paso.nombre, level: nivel, amount: 0, suggested: 0, children: [], ghost: true };
        hermanos.push(destino);
      }
      if (destino.ghost) {
        destino.origenes = sinRepetir(destino.origenes, rec.clavesNivel[indice]);
        if (pendienteDeshacer && indice >= pendienteDeshacer.profundidad) {
          destino.deshacer = sinRepetir(destino.deshacer, pendienteDeshacer.clave);
          pendienteDeshacer = null;
        }
      }
      hermanos = destino.children;
      codigoPadre = destino.code;
    });
    const nombre = rec.renglon.descripcionObjeto || objetos.get(rec.renglon.objeto)?.replace(`${rec.renglon.objeto} - `, "") || rec.renglon.objeto;
    const code = `${codigoPadre} ${rec.renglon.objeto} ${rec.renglon.fuente} ${rec.renglon.tipo}`;
    hermanos.push({
      id: `sugerido:${rec.codigo}`, code, name: nombre, level: "Codigo", amount: 0, suggested: rec.sugerido, children: [], rec, ghost: true,
      origenes: [claveReubicacion("Codigo", rec.codigo)], deshacer: pendienteDeshacer ? [pendienteDeshacer.clave] : undefined,
      propuesta: sinConfirmar ? rec.necesidad : 0, porConfirmar: sinConfirmar,
    });
  }

  programs.forEach(totalizar);
  const revision = arbolPorRevisar(porRevisar, objetos);
  return { programas: programs.sort(porCodigo), revision };
}

const porCodigo = (a: TreeNode, b: TreeNode) => a.code.localeCompare(b.code, "es-HN", { numeric: true });

// Suma montos, sugeridos y propuestas por revisar; un nivel sugerido que solo tiene cosas por
// confirmar también queda por confirmar.
function totalizar(node: TreeNode): number {
  if (node.level === "Codigo") return node.amount;
  node.amount = node.children.reduce((sum, child) => sum + totalizar(child), 0);
  node.suggested = node.children.reduce((sum, child) => sum + child.suggested, 0);
  node.propuesta = node.children.reduce((sum, child) => sum + (child.propuesta ?? 0), 0);
  if (node.ghost && node.children.length) node.porConfirmar = node.children.every((child) => child.porConfirmar);
  node.children.sort(porCodigo);
  return node.amount;
}

// Lo que queda por revisar, con la estructura del ejercicio anterior. Cada nivel se puede llevar
// (arrastrando o con «Unir») a uno existente del borrador.
function arbolPorRevisar(recs: Recomendacion[], objetos: Map<string, string>) {
  const raiz: TreeNode[] = [];
  const porClave = new Map<string, TreeNode>();
  for (const rec of recs) {
    let hermanos = raiz;
    for (const [indice, paso] of rec.renglon.ruta.entries()) {
      const clave = rec.clavesNivel[indice];
      let nodo = porClave.get(clave);
      if (!nodo) {
        nodo = { id: `revisar:${clave}`, code: codigoRuta(rec.renglon.ruta, indice), name: paso.nombre, level: paso.nivel, amount: 0, suggested: 0, children: [], ghost: true, porConfirmar: true, origenes: [clave] };
        porClave.set(clave, nodo);
        hermanos.push(nodo);
      }
      hermanos = nodo.children;
    }
    const nombre = rec.renglon.descripcionObjeto || objetos.get(rec.renglon.objeto)?.replace(`${rec.renglon.objeto} - `, "") || rec.renglon.objeto;
    hermanos.push({
      id: `revisar:${rec.codigo}`, code: `${codigoRuta(rec.renglon.ruta, rec.renglon.ruta.length - 1)} ${rec.renglon.objeto} ${rec.renglon.fuente} ${rec.renglon.tipo}`, name: nombre, level: "Codigo",
      amount: 0, suggested: 0, propuesta: rec.necesidad, children: [], rec, ghost: true, porConfirmar: true,
      origenes: [claveReubicacion("Codigo", rec.codigo)],
    });
  }
  raiz.forEach(totalizar);
  return raiz.sort(porCodigo);
}

function claseNombre(depth: number, esCodigo: boolean) {
  if (depth === 0) return "text-[15px] font-semibold text-slate-900";
  if (esCodigo) return "text-sm text-slate-600";
  return depth === 1 ? "text-sm font-medium text-slate-800" : "text-sm text-slate-700";
}

function claseMonto(depth: number) {
  return depth === 0 ? "text-[15px] font-semibold text-[#003331]" : "text-sm text-slate-600";
}

function TreeRow({ node, depth }: { node: TreeNode; depth: number }) {
  const { data, onChanged, conSugerido, cols, arrastre, setArrastre, reubicar } = useArbol();
  // Mientras se arrastra una sugerencia, los niveles existentes de su mismo nivel o superiores la reciben.
  const recibe = Boolean(arrastre && node.level !== "Codigo" && puedeReubicar(arrastre.nivel, node.level as NivelBorrador));
  const [sobre, setSobre] = useState(false);
  if (!recibe && sobre) setSobre(false);
  const [open, setOpen] = useState(depth < 1);
  const [value, setValue] = useState(String(node.amount));
  const [editandoMonto, setEditandoMonto] = useState(false);
  const [busy, setBusy] = useState(false);
  const guardando = useRef(false);
  const [message, setMessage] = useState("");
  const [editing, setEditing] = useState(false);
  const [editedName, setEditedName] = useState(node.name);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [codeFormOpen, setCodeFormOpen] = useState(false);
  const destello = useDestello(node.amount);
  const esCodigo = node.level === "Codigo";
  useEffect(() => { if (!editandoMonto) setValue(String(node.amount)); }, [editandoMonto, node.amount]);
  useEffect(() => { if (!editing) setEditedName(node.name); }, [editing, node.name]);

  async function rename() {
    if (busy || esCodigo || !editedName.trim()) return;
    setBusy(true); setMessage("");
    try {
      await actualizarNivelBorrador({ nivel: node.level as NivelBorrador, nivelId: node.id, nombre: editedName.trim() });
      await onChanged();
      setEditing(false);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo editar");
    } finally { setBusy(false); }
  }

  // Enter o salir del campo guardan; si el monto no cambió solo se cierra el campo.
  async function guardarMonto() {
    if (!node.codigo || guardando.current) return;
    const amount = Number(value);
    if (!value.trim() || !Number.isFinite(amount) || amount < 0) return setMessage("Monto inválido");
    if (amount === node.amount) { setMessage(""); setEditandoMonto(false); return; }
    guardando.current = true;
    setBusy(true); setMessage("");
    try { await actualizarMontoCodigoBorrador({ codigoId: node.id, monto: amount }); await onChanged(); setEditandoMonto(false); }
    catch (error) { setMessage(error instanceof Error ? error.message : "No se pudo guardar"); }
    finally { guardando.current = false; setBusy(false); }
  }

  async function remove() {
    if (busy) return;
    setBusy(true); setMessage("");
    try {
      if (esCodigo) await retirarCodigoBorrador(node.id);
      else await eliminarNivelBorrador({ nivel: node.level as NivelBorrador, nivelId: node.id });
      await onChanged();
      setConfirmDelete(false);
    } catch (error) { setMessage(error instanceof Error ? error.message : "No se pudo borrar"); }
    finally { setBusy(false); }
  }

  return (
    <>
      <ZonaInsercionPresupuesto nivel={esCodigo ? "Obra" : node.level as NivelBorrador} id={node.id} nombre={`${node.code} - ${node.name}`} onInserted={() => setOpen(true)} sangria={sangria(depth + 1) + 32}>
      {(acciones) => (
      <div onDragEnter={(event) => {
        if (!node.codigo && event.dataTransfer.types.includes(ELEMENTO_PRESUPUESTO_DRAG_TYPE)) setOpen(true);
      }} onDragOver={(event) => {
        if (!recibe || !event.dataTransfer.types.includes(SUGERENCIA_DRAG_TYPE)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        if (!sobre) setSobre(true);
      }} onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setSobre(false);
      }} onDrop={(event) => {
        if (!recibe || !event.dataTransfer.types.includes(SUGERENCIA_DRAG_TYPE)) return;
        event.preventDefault();
        event.stopPropagation();
        setSobre(false);
        const origenes = event.dataTransfer.getData(SUGERENCIA_DRAG_TYPE).split("\n").filter(Boolean);
        if (origenes.length) reubicar(origenes, { nivel: node.level as NivelBorrador, id: node.id });
        setArrastre(null);
        setOpen(true);
      }} className={`group grid ${cols} items-center gap-x-4 rounded-lg pr-2 transition-colors hover:bg-slate-50 ${depth === 0 ? "min-h-12" : "min-h-10"} ${recibe ? `outline-1 -outline-offset-1 ${sobre ? "bg-emerald-50 outline-solid outline-emerald-600" : "outline-dashed outline-emerald-300"}` : ""}`} style={{ paddingLeft: sangria(depth) }}>
        <div className="flex min-w-0 items-center gap-2">
          {esCodigo ? <span className="w-6 shrink-0" aria-hidden="true" /> : <button data-shortcut="204" type="button" onClick={() => setOpen((current) => !current)} className="grid h-6 w-6 shrink-0 place-items-center rounded text-slate-300 transition hover:bg-slate-100 hover:text-slate-600 group-hover:text-slate-500" aria-expanded={open} aria-label={open ? "Contraer nivel" : "Expandir nivel"}>{open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</button>}
          <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-400" title={esCodigo ? `Fuente ${node.codigo?.fuente} · Tipo ${node.codigo?.tipo_inversion}` : LABELS[node.level as NivelBorrador]}>{node.code}</span>
          {editing ? <form onSubmit={(event) => { event.preventDefault(); void rename(); }} className="flex min-w-0 flex-1 items-center gap-1">
            <input autoFocus required aria-label="Nombre del nivel" disabled={busy} value={editedName} onChange={(event) => setEditedName(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape" && !busy) setEditing(false); }} className="h-8 min-w-0 flex-1 rounded-md border border-emerald-300 bg-white px-2 text-sm outline-none ring-2 ring-emerald-100" />
            <button data-shortcut="383" type="submit" disabled={busy || !editedName.trim()} title="Guardar · Enter" aria-label="Guardar nombre" className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-[#005f48] text-white disabled:opacity-40"><Check className="h-3.5 w-3.5" /></button>
            <button data-shortcut="384" type="button" disabled={busy} onClick={() => setEditing(false)} title="Cancelar · Esc" aria-label="Cancelar edición" className={BOTON_ICONO}><X className="h-3.5 w-3.5" /></button>
          </form> : <span onDoubleClick={() => { if (!esCodigo && !busy) { setEditedName(node.name); setEditing(true); } }} className={`min-w-0 truncate ${claseNombre(depth, esCodigo)}`} title={node.name}>{node.name}</span>}
          {!editing && !confirmDelete ? <span className={ACCIONES_OCULTAS}>
            {esCodigo ? <button data-shortcut="206" type="button" onClick={() => void remove()} disabled={busy} title="Retirar código" aria-label={`Retirar ${node.code}`} className={`${BOTON_ICONO} hover:bg-rose-50 hover:text-rose-600`}><Trash2 className="h-3.5 w-3.5" /></button> : <>
              <ReutilizarNivelPresupuesto nombre={node.name} />
              {node.level === "Obra" ? <button data-shortcut="385" type="button" disabled={busy || data.borrador?.estado !== "BORRADOR"} onClick={() => { setCodeFormOpen((current) => !current); setOpen(true); }} title="Añadir objeto del gasto" aria-label={`Añadir objeto del gasto en ${node.name}`} aria-expanded={codeFormOpen} className={`${BOTON_ICONO} hover:bg-emerald-50 hover:text-emerald-700`}><Plus className="h-3.5 w-3.5" /></button> : acciones}
              <button data-shortcut="386" type="button" disabled={busy} onClick={() => { setEditedName(node.name); setEditing(true); }} title="Editar nombre · doble clic" aria-label={`Editar ${node.name}`} className={BOTON_ICONO}><Pencil className="h-3.5 w-3.5" /></button>
              <button data-shortcut="387" type="button" disabled={busy} onClick={() => { setMessage(""); if (node.children.some((child) => !child.ghost)) setConfirmDelete(true); else void remove(); }} title="Borrar" aria-label={`Borrar ${node.name}`} className={`${BOTON_ICONO} hover:bg-rose-50 hover:text-rose-600`}><Trash2 className="h-3.5 w-3.5" /></button>
            </>}
          </span> : null}
          {sobre && arrastre ? <span className="shrink-0 rounded bg-emerald-700 px-2 py-0.5 text-[10px] font-medium text-white">{arrastre.nivel === node.level ? `Unir «${arrastre.nombre}» aquí` : `Llevar «${arrastre.nombre}» aquí`}</span> : null}
          {message ? <span role="status" title={message} className="truncate text-[11px] text-rose-600">{message}</span> : null}
        </div>
        <div className="flex justify-end">
          {esCodigo
            ? <CampoMonto texto={money(node.amount)} destello={destello} valor={value} setValor={setValue} editando={editandoMonto} onEditar={() => { setMessage(""); setEditandoMonto(true); }} onCancelar={() => { setMessage(""); setEditandoMonto(false); }} onGuardar={guardarMonto} busy={busy} etiqueta={node.code} clase="text-sm text-slate-800" />
            : <span key={destello} className={`-mr-1 rounded-md px-1 tabular-nums ${claseMonto(depth)} ${destello ? "destello-monto" : ""}`}>{money(node.amount)}</span>}
        </div>
        {conSugerido ? <CeldaSugerido node={node} /> : null}
      </div>
      )}
      </ZonaInsercionPresupuesto>
      {node.level === "Obra" && codeFormOpen && !confirmDelete ? <div style={{ marginLeft: sangria(depth + 1) + 32 }} className="my-1 mr-2 rounded-xl bg-slate-50 p-3">
        <CrearObjetoGastoBorrador key={node.id} data={data} obraId={node.id} onChanged={onChanged} onCreated={() => setOpen(true)} onClose={() => setCodeFormOpen(false)} />
      </div> : null}
      {confirmDelete ? <div style={{ paddingLeft: sangria(depth) + 32 }} className="flex items-center gap-3 py-1.5 pr-3 text-xs text-rose-700">
        <span>Borrar rama · {countNodes(node)} elementos</span>
        <button data-shortcut="388" type="button" disabled={busy} onClick={() => void remove()} className="rounded-md bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-40">Borrar</button>
        <button data-shortcut="389" type="button" disabled={busy} onClick={() => setConfirmDelete(false)} aria-label="Cancelar borrado" className="rounded-md px-2 py-1 text-[11px] text-slate-500 hover:bg-slate-100">Cancelar</button>
      </div> : null}
      {open ? node.children.map((child) => <Row key={child.id} node={child} depth={depth + 1} />) : null}
    </>
  );
}

function contarRenglones(node: TreeNode): number {
  return node.level === "Codigo" ? 1 : node.children.reduce((total, child) => total + contarRenglones(child), 0);
}

function countNodes(node: TreeNode): number {
  return 1 + node.children.reduce((total, child) => total + (child.ghost ? 0 : countNodes(child)), 0);
}

function Row(props: { node: TreeNode; depth: number }) {
  return props.node.ghost ? <GhostRow {...props} /> : <TreeRow {...props} />;
}

// Renglones por revisar que ya se pueden confirmar: tienen techo donde están y un monto.
function confirmables(node: TreeNode): Recomendacion[] {
  if (node.level === "Codigo") return node.rec && node.rec.estado === "POR_CONFIRMAR" && node.rec.aprobable && node.rec.necesidad > 0 ? [node.rec] : [];
  return node.children.flatMap(confirmables);
}

function pendientes(node: TreeNode): Recomendacion[] {
  if (node.level === "Codigo") return node.rec && !node.rec.aprobado && node.rec.aprobable && node.rec.sugerido > 0 ? [node.rec] : [];
  return node.children.flatMap(pendientes);
}

// Monto que se lee como texto y se edita con un clic: Enter o salir del campo guardan, Esc cancela.
function CampoMonto({ texto, destello, valor, setValor, editando, onEditar, onCancelar, onGuardar, busy, disabled = false, etiqueta, clase, titulo = "Editar monto · Enter guarda, Esc cancela" }: {
  texto: string; destello: number; valor: string; setValor: (valor: string) => void; editando: boolean;
  onEditar: () => void; onCancelar: () => void; onGuardar: () => Promise<void>;
  busy: boolean; disabled?: boolean; etiqueta: string; clase: string; titulo?: string;
}) {
  const cancelado = useRef(false);
  useEffect(() => { if (editando) cancelado.current = false; }, [editando]);

  if (!editando) {
    return (
      <button data-shortcut="465" type="button" disabled={disabled || busy} onClick={onEditar} title={titulo || undefined} aria-label={`Editar monto ${etiqueta}`} className={`-mr-1 rounded-md px-1 py-0.5 text-right tabular-nums transition hover:bg-white hover:ring-1 hover:ring-slate-200 disabled:cursor-default disabled:hover:bg-transparent disabled:hover:ring-0 ${busy ? "opacity-50" : ""} ${clase}`}>
        <span key={destello} className={`rounded px-0.5 ${destello ? "destello-monto" : ""}`}>{texto}</span>
      </button>
    );
  }

  return (
    <input autoFocus onFocus={(event) => event.currentTarget.select()} type="number" min="0" step="0.01" inputMode="decimal" value={valor} readOnly={busy} placeholder="0.00" aria-label={`Monto ${etiqueta}`}
      onChange={(event) => setValor(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") { event.preventDefault(); void onGuardar(); }
        else if (event.key === "Escape") { cancelado.current = true; onCancelar(); }
      }}
      onBlur={() => { if (cancelado.current) { cancelado.current = false; return; } void onGuardar(); }}
      className={`h-8 w-36 rounded-md border border-emerald-300 bg-white px-2 text-right text-sm tabular-nums outline-none ring-2 ring-emerald-100 ${busy ? "opacity-60" : ""}`} />
  );
}

// Nivel o renglón del ejercicio anterior que aún no se registra: se muestra atenuado, con monto
// vacío; al aprobar (o escribir un monto) queda registrado.
function GhostRow({ node, depth }: { node: TreeNode; depth: number }) {
  const { data, aprobar, conSugerido, cols, arrastre, setArrastre, restaurar, confirmar } = useArbol();
  const [open, setOpen] = useState(depth < 1);
  const [value, setValue] = useState("");
  const [editandoMonto, setEditandoMonto] = useState(false);
  const [busy, setBusy] = useState(false);
  const guardando = useRef(false);
  const [message, setMessage] = useState("");
  const [eligiendo, setEligiendo] = useState(false);
  const esRenglon = node.level === "Codigo";
  const editable = data.borrador?.estado === "BORRADOR";
  // Se arrastra la fila completa hasta un nivel existente para llevar allí la sugerencia.
  const arrastrable = editable && Boolean(node.origenes?.length) && !editandoMonto && !busy;
  const arrastrada = Boolean(arrastre && node.origenes?.length && arrastre.origenes.join() === node.origenes.join());

  async function guardar() {
    if (!node.rec || guardando.current) return;
    if (!value.trim()) { setMessage(""); setEditandoMonto(false); return; }
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount <= 0) return setMessage("Monto inválido");
    guardando.current = true;
    setBusy(true); setMessage("");
    try {
      const result = await aprobar([{ ...node.rec, sugerido: amount }]);
      if (result !== "Aprobado") setMessage(result);
      else setEditandoMonto(false);
    } catch (error) { setMessage(error instanceof Error ? error.message : "No se pudo guardar"); }
    finally { guardando.current = false; setBusy(false); }
  }

  return (
    <>
      <div draggable={arrastrable} onDragStart={(event) => {
        if (!arrastrable || !node.origenes) return;
        event.stopPropagation();
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData(SUGERENCIA_DRAG_TYPE, node.origenes.join("\n"));
        event.dataTransfer.setData("text/plain", node.name);
        // El árbol se vuelve a pintar (destinos marcados) justo después de empezar: hacerlo dentro
        // de dragstart puede cancelar el arrastre en algunos navegadores.
        const datos = { nivel: node.level, nombre: node.name, origenes: node.origenes };
        window.setTimeout(() => setArrastre(datos), 0);
      }} onDragEnd={() => setArrastre(null)}
        className={`group grid ${cols} items-center gap-x-4 rounded-lg pr-2 transition hover:bg-slate-50 ${depth === 0 ? "min-h-12" : "min-h-10"} ${arrastrable ? "cursor-grab active:cursor-grabbing" : ""} ${arrastrada ? "opacity-40" : ""}`} style={{ paddingLeft: sangria(depth) }}>
        <div className="flex min-w-0 items-center gap-2">
          {esRenglon ? <span className="w-6 shrink-0" aria-hidden="true" /> : <button data-shortcut="458" type="button" onClick={() => setOpen((current) => !current)} className="grid h-6 w-6 shrink-0 place-items-center rounded text-slate-300 transition hover:bg-slate-100 hover:text-slate-600" aria-expanded={open} aria-label={open ? "Contraer nivel" : "Expandir nivel"}>{open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</button>}
          <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-300" title={esRenglon ? `Fuente ${node.rec?.renglon.fuente} · Tipo ${node.rec?.renglon.tipo}` : LABELS[node.level as NivelBorrador]}>{node.code}</span>
          <span className={`min-w-0 truncate text-sm italic text-slate-400 ${depth === 0 ? "font-semibold" : ""}`} title={`${node.name} · sugerido del ejercicio anterior, aún no está en el borrador${arrastrable ? ". Arrástralo a un nivel existente para llevarlo allí" : ""}`}>{node.name}</span>
          {node.porConfirmar && esRenglon && node.rec?.revision ? <span className="shrink-0 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800" title={MENSAJES_REVISION[node.rec.revision]}>{MOTIVO_CORTO[node.rec.revision]}</span> : null}
          {arrastrable || node.deshacer?.length || node.rec?.confirmada ? <span className={ACCIONES_OCULTAS}>
            {arrastrable ? <GripVertical className="h-3.5 w-3.5 text-slate-300" aria-hidden="true" /> : null}
            {arrastrable ? <button data-shortcut="473" type="button" aria-expanded={eligiendo} onClick={() => setEligiendo((actual) => !actual)} title="Unir con un nivel que ya existe" aria-label={`Unir ${node.name} con un nivel existente`} className={`${BOTON_ICONO} hover:bg-emerald-50 hover:text-emerald-700`}><Merge className="h-3.5 w-3.5" /></button> : null}
            {node.rec?.confirmada && esRenglon && editable ? <button data-shortcut="477" type="button" onClick={() => confirmar([node.rec?.codigo ?? ""], false)} title="Quitar la confirmación: vuelve a «Por revisar»" aria-label={`Quitar la confirmación de ${node.name}`} className={BOTON_ICONO}><ClipboardList className="h-3.5 w-3.5" /></button> : null}
            {node.deshacer?.length && editable ? <button data-shortcut="472" type="button" onClick={() => restaurar(node.deshacer ?? [])} title="Devolver a su lugar sugerido" aria-label={`Devolver ${node.name} a su lugar sugerido`} className={BOTON_ICONO}><Undo2 className="h-3.5 w-3.5" /></button> : null}
          </span> : null}
          {message ?<span role="status" title={message} className="truncate text-[11px] text-rose-600">{message}</span> : null}
        </div>
        <div className="flex justify-end">
          {esRenglon && node.porConfirmar
            ? <span className="text-sm text-slate-200">—</span>
            : esRenglon
            ? <CampoMonto texto="—" destello={0} valor={value} setValor={setValue} editando={editandoMonto} onEditar={() => { setMessage(""); setEditandoMonto(true); }} onCancelar={() => { setMessage(""); setValue(""); setEditandoMonto(false); }} onGuardar={guardar} busy={busy} disabled={!editable} etiqueta={node.code} clase="text-sm text-slate-300" />
            : <span className="text-sm tabular-nums text-slate-300">{money(node.amount)}</span>}
        </div>
        {conSugerido ? <CeldaSugerido node={node} /> : null}
      </div>
      {eligiendo && node.origenes ? <UnirConExistente node={node} sangria={sangria(depth) + 32} onCerrar={() => setEligiendo(false)} /> : null}
      {open ? node.children.map((child) => <Row key={child.id} node={child} depth={depth + 1} />) : null}
    </>
  );
}

const MOTIVO_CORTO: Record<MotivoRevision, string> = {
  POR_DEFINIR: "¿Se repite?", PUNTUAL: "Puntual", SIN_GASTO: "Sin gasto", SIN_TECHO: "Sin techo",
};

const PALABRAS_VACIAS = new Set(["de", "del", "la", "las", "el", "los", "y", "e", "en", "a", "al", "para", "por", "con", "sin"]);
const raices = (nombre: string) => new Set(normalizarTexto(nombre).split(" ")
  .filter((palabra) => palabra.length > 2 && !PALABRAS_VACIAS.has(palabra))
  .map((palabra) => palabra.replace(/(es|s)$/, "")));

// Alternativa al arrastre: elegir de una lista el nivel existente con el que se une la sugerencia.
// Primero van los del mismo nivel que comparten palabras con su nombre («Mejora de viviendas» →
// «Viviendas»); también se puede llevar dentro de un nivel superior.
function UnirConExistente({ node, sangria: margen, onCerrar }: { node: TreeNode; sangria: number; onCerrar: () => void }) {
  const { data, reubicar } = useArbol();
  const [filtro, setFiltro] = useState("");
  const origen = node.level;
  const propias = useMemo(() => raices(node.name), [node.name]);
  const candidatos = useMemo(() => {
    const filas: { nivel: NivelBorrador; fila: RegistroNivelBorrador }[] = [
      ...data.programas.map((fila) => ({ nivel: "Programa" as const, fila })),
      ...data.subprogramas.map((fila) => ({ nivel: "SubPrograma" as const, fila })),
      ...data.proyectos.map((fila) => ({ nivel: "Proyecto" as const, fila })),
      ...data.actividades.map((fila) => ({ nivel: "Actividad" as const, fila })),
      ...data.obras.map((fila) => ({ nivel: "Obra" as const, fila })),
    ];
    return filas
      .filter(({ nivel }) => puedeReubicar(origen, nivel))
      .map((item) => {
        const comunes = [...raices(item.fila.nombre)].filter((raiz) => propias.has(raiz)).length;
        return { ...item, comunes, mismoNivel: item.nivel === origen };
      })
      .sort((a, b) => b.comunes - a.comunes || Number(b.mismoNivel) - Number(a.mismoNivel) || a.fila.codigo.localeCompare(b.fila.codigo, "es-HN", { numeric: true }));
  }, [data, origen, propias]);
  const busqueda = normalizarTexto(filtro);
  const visibles = (busqueda ? candidatos.filter(({ fila }) => normalizarTexto(`${fila.codigo} ${fila.nombre}`).includes(busqueda)) : candidatos).slice(0, 8);

  return (
    <div style={{ marginLeft: margen }} className="my-1 mr-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm" onKeyDown={(event) => { if (event.key === "Escape") onCerrar(); }}>
      <div className="flex items-center gap-2">
        <p className="shrink-0 text-xs text-slate-500">Unir «{node.name}» con</p>
        <input autoFocus value={filtro} onChange={(event) => setFiltro(event.target.value)} placeholder="Buscar nivel…" aria-label="Buscar nivel existente" className="h-8 min-w-0 flex-1 rounded-md border border-slate-200 px-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100" />
        <button data-shortcut="475" type="button" onClick={onCerrar} title="Cerrar · Esc" aria-label="Cerrar" className={BOTON_ICONO}><X className="h-3.5 w-3.5" /></button>
      </div>
      <ul className="mt-2 space-y-0.5">
        {visibles.length ? visibles.map(({ nivel, fila, comunes, mismoNivel }) => (
          <li key={`${nivel}:${fila.id}`}>
            <button data-shortcut="474" type="button" onClick={() => { reubicar(node.origenes ?? [], { nivel, id: fila.id }); onCerrar(); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition hover:bg-emerald-50">
              <span className="w-20 shrink-0 text-[11px] text-slate-400">{LABELS[nivel]}</span>
              <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-400">{fila.codigo}</span>
              <span className="min-w-0 flex-1 truncate text-slate-800">{fila.nombre}</span>
              <span className="shrink-0 text-[11px] text-emerald-700">{mismoNivel ? (comunes ? "Unir · parecido" : "Unir") : "Llevar dentro"}</span>
            </button>
          </li>
        )) : <li className="px-2 py-2 text-xs text-slate-400">No hay niveles {busqueda ? "con ese nombre" : "donde llevarlo"}.</li>}
      </ul>
    </div>
  );
}

// Sugerido de cada renglón: se edita con un clic (solo cambia la sugerencia, no el borrador) y se
// aprueba con el check. Vacío vuelve al monto calculado. En los niveles se suma y se aprueba todo.
function CeldaSugerido({ node }: { node: TreeNode }) {
  const { aprobar, ajustar, confirmar, data } = useArbol();
  const editable = data.borrador?.estado === "BORRADOR";
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState("");
  const porAprobar = pendientes(node);
  const porConfirmarRecs = confirmables(node);
  const rec = node.level === "Codigo" && node.rec && !node.rec.aprobado ? node.rec : undefined;
  const sinConfirmar = rec ? rec.estado === "POR_CONFIRMAR" : Boolean(node.porConfirmar);
  // Lo por revisar muestra su propuesta (no cuenta en lo sugerido hasta confirmarla).
  const monto = sinConfirmar ? (rec ? rec.necesidad : node.propuesta ?? 0) : node.suggested;
  const destello = useDestello(monto);
  const ajustable = Boolean(rec && editable && (rec.aprobable || sinConfirmar));
  const detalle = rec ? undefined
    : porAprobar.length ? `${porAprobar.length} renglón(es) sugerido(s) por aprobar.`
      : porConfirmarRecs.length ? `${porConfirmarRecs.length} renglón(es) por confirmar. No cuentan en los techos hasta confirmarlos.` : undefined;

  function confirmarTodo() {
    if (!porConfirmarRecs.length) return;
    if (porConfirmarRecs.length > 1 && !window.confirm(`¿Confirmar ${porConfirmarRecs.length} renglones por ${money(porConfirmarRecs.reduce((total, item) => total + item.necesidad, 0))}? Pasarán a sugerido y contarán en los techos.`)) return;
    confirmar(porConfirmarRecs.map((item) => item.codigo), true);
  }

  async function aprobarSugerencias() {
    if (busy || !porAprobar.length) return;
    if (porAprobar.length > 1 && !window.confirm(`¿Aprobar ${porAprobar.length} renglones sugeridos por ${money(porAprobar.reduce((total, item) => total + item.sugerido, 0))}?`)) return;
    setBusy(true);
    setMessage("");
    try { setMessage(await aprobar(porAprobar)); }
    catch (error) { setMessage(error instanceof Error ? error.message : "No se pudo aprobar"); }
    finally { setBusy(false); }
  }

  async function guardarAjuste() {
    if (!rec) return;
    const texto = valor.trim();
    const monto = Number(texto);
    if (texto && (!Number.isFinite(monto) || monto < 0)) { setMessage("Monto inválido"); return; }
    setMessage("");
    const redondeado = Math.round(monto * 100) / 100;
    ajustar(rec.codigo, !texto || redondeado === rec.calculado ? null : redondeado);
    setEditando(false);
  }

  const texto = monto > 0 ? money(monto) : "—";
  const color = sinConfirmar ? "italic text-amber-700/80" : rec?.modificado ? "font-medium text-emerald-800" : monto > 0 ? "text-emerald-700/80" : "text-slate-200";
  const subrayado = rec?.modificado ? `underline decoration-dotted underline-offset-4 ${sinConfirmar ? "decoration-amber-400" : "decoration-emerald-400"}` : "";
  const claseTexto = `text-sm ${color} ${subrayado}`;

  return (
    <div className="group/sug relative flex items-center justify-end gap-1" title={editando ? undefined : detalle}>
      {rec && !editando ? <PorQueSugerido rec={rec} anioBase={(data.borrador?.anio ?? 1) - 1} ajustable={ajustable} /> : null}
      {message && message !== "Aprobado" ? <span role="status" title={message} className="max-w-[70px] truncate text-[10px] text-rose-600">{message}</span> : null}
      {rec?.modificado && !editando ? (
        <button data-shortcut="471" type="button" onClick={() => ajustar(rec.codigo, null)} title={`Volver al cálculo: ${money(rec.calculado)}`} aria-label={`Volver al monto calculado de ${node.code}`} className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-slate-400 opacity-0 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
        </button>
      ) : null}
      {ajustable && rec ? (
        <CampoMonto texto={texto} destello={destello} valor={valor} setValor={setValor} editando={editando}
          onEditar={() => { setMessage(""); setValor(String(sinConfirmar ? rec.necesidad : rec.sugerido)); setEditando(true); }}
          onCancelar={() => { setMessage(""); setEditando(false); }}
          onGuardar={guardarAjuste} busy={busy} etiqueta={`sugerido ${node.code}`} clase={claseTexto}
          titulo="" />
      ) : (
        <span key={destello} className={`rounded px-0.5 tabular-nums ${claseTexto} ${destello ? "destello-monto" : ""}`}>{texto}</span>
      )}
      {editable && porAprobar.length && !editando ? (
        <button data-shortcut="460" type="button" onClick={() => void aprobarSugerencias()} disabled={busy} title={porAprobar.length > 1 ? `Aprobar ${porAprobar.length} sugerencias` : "Aprobar sugerencia"} aria-label={`Aprobar sugerencia ${node.code}`} className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-emerald-700 opacity-0 transition hover:bg-emerald-50 focus-visible:opacity-100 disabled:opacity-40 group-hover:opacity-100 [@media(hover:none)]:opacity-100"><Check className="h-3.5 w-3.5" /></button>
      ) : editable && porConfirmarRecs.length && !editando ? (
        <button data-shortcut="476" type="button" onClick={confirmarTodo} title={porConfirmarRecs.length > 1 ? `Confirmar ${porConfirmarRecs.length} renglones: pasan a sugerido y cuentan en los techos` : "Confirmar: pasa a sugerido y cuenta en los techos"} aria-label={`Confirmar ${node.name}`} className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-amber-700 opacity-0 transition hover:bg-amber-50 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"><CheckCheck className="h-3.5 w-3.5" /></button>
      ) : editando ? null : <span className="w-7" aria-hidden="true" />}
    </div>
  );
}

// Tarjeta al pasar el cursor por un sugerido: la cuenta que da el monto, línea por línea, y las
// notas que la explican. Aparece con una pequeña demora para no estorbar al recorrer el árbol.
function PorQueSugerido({ rec, anioBase, ajustable }: { rec: Recomendacion; anioBase: number; ajustable: boolean }) {
  const sinConfirmar = rec.estado === "POR_CONFIRMAR";
  const puntual = rec.clasificacion === "PUNTUAL" && rec.revision !== "PUNTUAL";
  const lineas: { etiqueta: string; monto: number; tachado?: boolean }[] = [];
  if (puntual) {
    if (rec.gastado > 0) lineas.push({ etiqueta: `Gastado en ${anioBase} (no se repite)`, monto: rec.gastado, tachado: true });
  } else {
    lineas.push({ etiqueta: `Gastado en ${anioBase}`, monto: rec.base - rec.proyeccion });
    if (rec.proyeccion > 0) {
      const meses = (rec.mesesProyectados ?? 0).toLocaleString("es-HN", { maximumFractionDigits: 1 });
      lineas.push({ etiqueta: `+ Proyección: faltan ${meses} meses`, monto: rec.proyeccion });
    }
  }
  if (rec.ajuste) lineas.push({ etiqueta: "+ Ajuste", monto: rec.ajuste });
  if (rec.cxpPendiente > 0) lineas.push({ etiqueta: `+ Se debe: ${rec.cxps.length} CxP sin pagar`, monto: rec.cxpPendiente });

  const notas = [
    puntual ? "Obra puntual: lo gastado no se repite, solo se arrastra lo que se debe." : "",
    rec.proyeccion > 0 ? "Gasto fijo (servicios personales): se paga cada mes, por eso se proyecta hasta el cierre del año." : "",
    !puntual && rec.gastado <= 0 ? "No se gastó nada el año anterior." : "",
    rec.recorte > 0 && !rec.modificado ? "El techo no alcanza para todo: primero se cubre lo que se debe, luego los sueldos y después lo demás." : "",
    sinConfirmar && rec.revision ? MENSAJES_REVISION[rec.revision] : "",
    sinConfirmar && !rec.aprobable && rec.revision !== "SIN_TECHO" ? "Donde está no hay techo: llévala a un programa con techo para poder confirmarla." : "",
    sinConfirmar && rec.aprobable && rec.necesidad <= 0 ? "Escribe un monto para poder confirmarla." : "",
    !sinConfirmar && !rec.aprobable ? "No hay techo para este renglón: no se puede aprobar." : "",
    rec.confirmada ? "Confirmada a mano: ya cuenta en los techos." : "",
  ].filter(Boolean);
  const final = rec.modificado ? { etiqueta: "Modificado a mano", monto: rec.sugerido } : rec.recorte > 0 ? { etiqueta: "= Sugerido", monto: rec.sugerido } : null;

  return (
    <div role="tooltip" className="pointer-events-none invisible absolute right-0 top-full z-20 mt-1 w-80 rounded-xl border border-slate-200 bg-white p-4 text-left opacity-0 shadow-xl shadow-slate-900/10 transition group-hover/sug:visible group-hover/sug:opacity-100 group-hover/sug:delay-300">
      <p className="text-[11px] text-slate-400">{sinConfirmar ? "Por qué se propone · por revisar" : "Por qué se sugiere"}</p>
      <dl className="mt-2 space-y-1 text-xs">
        {lineas.map((linea) => (
          <div key={linea.etiqueta} className="flex justify-between gap-3">
            <dt className="text-slate-500">{linea.etiqueta}</dt>
            <dd className={`tabular-nums ${linea.tachado ? "text-slate-300 line-through" : "text-slate-700"}`}>{money(linea.monto)}</dd>
          </div>
        ))}
        <div className={`flex justify-between gap-3 border-t border-slate-100 pt-1.5 font-semibold ${final ? "text-slate-400 line-through decoration-slate-300" : ""}`}>
          <dt className={final ? "" : "text-slate-700"}>= Calculado</dt>
          <dd className={`tabular-nums ${final ? "" : "text-[#003331]"}`}>{money(rec.calculado)}</dd>
        </div>
        {rec.recorte > 0 && !rec.modificado ? (
          <div className="flex justify-between gap-3 text-amber-700">
            <dt>− Recorte por techo</dt>
            <dd className="tabular-nums">{money(rec.recorte)}</dd>
          </div>
        ) : null}
        {final ? (
          <div className="flex justify-between gap-3 font-semibold text-emerald-800">
            <dt>{final.etiqueta}</dt>
            <dd className="tabular-nums">{money(final.monto)}</dd>
          </div>
        ) : null}
      </dl>
      {notas.length ? <ul className="mt-3 space-y-1 text-[11px] leading-4 text-slate-500">{notas.map((nota) => <li key={nota}>{nota}</li>)}</ul> : null}
      {ajustable ? <p className="mt-3 border-t border-slate-100 pt-2 text-[11px] text-slate-400">{["Clic en el monto para cambiarlo", rec.modificado ? "↺ vuelve al cálculo" : "", sinConfirmar ? "✓✓ confirma" : "✓ aprueba"].filter(Boolean).join(" · ")}</p> : null}
    </div>
  );
}

function FloatingBudgetForm({ data, onChanged, onCrearNivel, onClose }: {
  data: RespuestaBorrador;
  onChanged: () => Promise<void>;
  onCrearNivel: (pieza: ElementoParaInsertar, parentId?: string) => Promise<ElementoInsertado>;
  onClose: () => void;
}) {
  const [selected, setSelected] = useState<Record<NivelBorrador, string>>({ Programa: "", SubPrograma: "", Proyecto: "", Actividad: "", Obra: "" });
  const [creating, setCreating] = useState<NivelBorrador | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [notice, setNotice] = useState("");
  const rows: Record<NivelBorrador, RegistroNivelBorrador[]> = { Programa: data.programas, SubPrograma: data.subprogramas, Proyecto: data.proyectos, Actividad: data.actividades, Obra: data.obras };
  const parentField: Partial<Record<NivelBorrador, keyof RegistroNivelBorrador>> = { SubPrograma: "programa_id", Proyecto: "subprograma_id", Actividad: "proyecto_id", Obra: "actividad_id" };

  function options(level: NivelBorrador) { const index = LEVELS.indexOf(level); if (index === 0) return rows[level]; const parent = selected[LEVELS[index - 1]]; return rows[level].filter((row) => row[parentField[level]!] === parent); }
  function choose(level: NivelBorrador, value: string) { const next = { ...selected, [level]: value }; for (const child of LEVELS.slice(LEVELS.indexOf(level) + 1)) next[child] = ""; setSelected(next); setCreating(null); setError(""); }
  function startCreate(level: NivelBorrador) { const index = LEVELS.indexOf(level); if (index > 0 && !selected[LEVELS[index - 1]]) return setError(`Seleccione primero un ${LABELS[LEVELS[index - 1]].toLowerCase()}.`); setCreating(level); setName(""); setError(""); setNotice(""); }
  async function saveLevel() {
    if (busy || !creating || !data.borrador) return;
    if (!name.trim()) return setError("Ingrese el nombre.");

    const createdLevel = creating;
    const index = LEVELS.indexOf(createdLevel);
    setBusy(true);
    setError("");
    try {
      const result = await onCrearNivel({
        id: "formulario",
        tipo: nombreEsSin(name) ? "sin" : "normal",
        nivel: createdLevel,
        nombre: name,
      }, index > 0 ? selected[LEVELS[index - 1]] : undefined);
      setSelected((current) => {
        const next = { ...current, [createdLevel]: result.id };
        for (const child of LEVELS.slice(index + 1)) next[child] = "";
        return next;
      });
      setName("");
      const nextLevel = LEVELS[index + 1] ?? null;
      setCreating(nextLevel);
      setNotice(`${result.codigo} · ${result.nombre}`);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo crear el nivel.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`fixed inset-0 z-50 ${claseVeloFlotante}`} role="dialog" aria-modal="true" aria-label="Crear estructura presupuestaria">
      <button data-shortcut="207" type="button" onClick={onClose} className="absolute inset-0 cursor-default" aria-label="Cerrar formulario" />
      <aside className="absolute left-1/2 top-1/2 flex h-[min(88vh,860px)] w-[calc(100%-2rem)] max-w-5xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <header className="flex items-center justify-between border-b border-slate-200 bg-[#f7f9f8] px-4 py-3"><h2 className="text-sm font-semibold text-[#003331]">Crear estructura</h2><button data-shortcut="208" type="button" onClick={onClose} aria-label="Cerrar formulario" className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50"><X className="h-4 w-4" /></button></header>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          {error ? <div className="border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</div> : null}{notice ? <div className="border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">{notice}</div> : null}
          <div className="grid gap-2 sm:grid-cols-2">{LEVELS.map((level, index) => <div key={level} className="rounded-xl border border-slate-200 bg-white p-3"><div className="mb-1.5 flex items-center justify-between"><span className="text-[10px] font-semibold text-slate-600">{LABELS[level]}</span><button data-shortcut="209" type="button" onClick={() => startCreate(level)} disabled={index > 0 && !selected[LEVELS[index - 1]]} className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 hover:bg-emerald-50 disabled:text-slate-300">+ Nuevo</button></div><select value={selected[level]} onChange={(event) => choose(level, event.target.value)} disabled={index > 0 && !selected[LEVELS[index - 1]]} className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-[11px] outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-100"><option value="">Seleccionar…</option>{options(level).map((row) => <option key={row.id} value={row.id}>{row.codigo} - {row.nombre}</option>)}</select></div>)}</div>
          {creating ? <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3"><div className="mb-2 text-xs font-semibold text-[#003331]">Nuevo {LABELS[creating]}</div><Field label="Nombre" value={name} onChange={setName} disabled={busy} /><div className="mt-2 flex gap-2"><button data-shortcut="210" type="button" onClick={() => void saveLevel()} disabled={busy} className="h-8 rounded-lg bg-[#005f48] px-3 text-xs font-semibold text-white hover:bg-[#003331]">Crear</button><button data-shortcut="211" type="button" disabled={busy} onClick={() => setCreating(null)} className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs hover:bg-slate-50">Cancelar</button></div></div> : null}
          <div className="border-t border-slate-200 pt-4"><h3 className="mb-3 text-xs font-semibold text-[#003331]">Objeto del gasto</h3><CrearObjetoGastoBorrador key={selected.Obra} data={data} obraId={selected.Obra} onChanged={onChanged} disabled={busy} /></div>
        </div>
      </aside>
    </div>
  );
}

function Field({ label, value, onChange, type = "text", disabled = false }: { label: string; value: string; onChange: (value: string) => void; type?: string; disabled?: boolean }) { return <label><span className="mb-1 block text-[10px] font-semibold text-slate-500">{label}</span><input type={type} min={type === "number" ? 0 : undefined} step={type === "number" ? "0.01" : undefined} value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-100" /></label>; }
