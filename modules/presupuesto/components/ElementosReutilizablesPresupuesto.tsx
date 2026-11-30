"use client";

import { Check, ClipboardPaste, Copy, GripVertical, Pencil, Plus, Shapes, Trash2, X } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import type { NivelBorrador } from "@/modules/presupuesto/services/borradorPresupuesto";
import { claseBotonFlotante, claseVeloFlotante } from "./BorradorPresupuestoLayout";
import {
  ELEMENTO_SIN, NOMBRES_NIVEL, nivelHijo, nombreEnDestino, nombreEsSin, recuperarElementos,
  type ElementoPresupuesto, type ElementoParaInsertar, type ElementoInsertado,
} from "@/modules/presupuesto/domain/elementos-presupuesto";
export const ELEMENTO_PRESUPUESTO_DRAG_TYPE = "application/x-elemento-presupuesto";
const DRAG_TYPE = ELEMENTO_PRESUPUESTO_DRAG_TYPE;

type Pieza = { nombre: string };
type Destino = { id?: string; nivel: NivelBorrador | null; nombre: string };
type ElementosContextValue = {
  elementos: ElementoPresupuesto[];
  activo: ElementoPresupuesto | null;
  ocupado: boolean;
  seleccionar: (id: string | null) => void;
  /** Devuelve el id de la pieza guardada (o de SIN…), o null si no se pudo. */
  guardar: (pieza: Pieza, id?: string) => string | null;
  eliminar: (id: string) => void;
  insertar: (destino: Destino, pieza?: ElementoPresupuesto) => Promise<boolean>;
  iniciarArrastre: (id: string) => void;
  terminarArrastre: () => void;
  arrastrando: string | null;
  mensaje: string;
  error: string;
  creadorAbierto: boolean;
  /** Sube con cada apertura: el cuadro vuelve a su estado inicial aunque ya estuviera abierto. */
  aperturas: number;
  abrirCreador: () => void;
  cerrarCreador: () => void;
};
const ElementosContext = createContext<ElementosContextValue | null>(null);

function useElementos() {
  const context = useContext(ElementosContext);
  if (!context) throw new Error("Los elementos requieren su proveedor de presupuesto.");
  return context;
}

export function ElementosPresupuestoProvider({ storageKey, onInsertar, children }: {
  storageKey: string;
  onInsertar: (pieza: ElementoParaInsertar, parentId?: string) => Promise<ElementoInsertado>;
  children: ReactNode;
}) {
  const [elementos, setElementos] = useState<ElementoPresupuesto[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [arrastrando, setArrastrando] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [error, setError] = useState("");
  const [avisoLocal, setAvisoLocal] = useState("");
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [creadorAbierto, setCreadorAbierto] = useState(false);
  const [aperturas, setAperturas] = useState(0);
  const lock = useRef(false);
  const activo = selectedId === ELEMENTO_SIN.id ? ELEMENTO_SIN : elementos.find((item) => item.id === selectedId) ?? null;

  useEffect(() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
      setElementos(recuperarElementos(stored));
    } catch {
      setElementos([]);
      setAvisoLocal("No se pudo recuperar la bandeja guardada en este navegador.");
    }
    setSelectedId(null);
    setLoadedKey(storageKey);
  }, [storageKey]);

  useEffect(() => {
    if (loadedKey !== storageKey) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(elementos));
    } catch {
      setAvisoLocal("La bandeja está disponible durante esta sesión; el navegador no permite guardarla.");
    }
  }, [elementos, loadedKey, storageKey]);

  // Se guarda en el navegador en el momento, sin esperar al efecto, para no perder nada si la
  // pantalla se cierra o se cambia de área enseguida.
  function persistir(lista: ElementoPresupuesto[]) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(lista));
    } catch {
      setAvisoLocal("La bandeja está disponible durante esta sesión; el navegador no permite guardarla.");
    }
  }

  function guardar(pieza: Pieza, id?: string) {
    if (lock.current || !pieza.nombre.trim()) return null;
    if (nombreEsSin(pieza.nombre)) {
      setSelectedId(ELEMENTO_SIN.id);
      setError("");
      setMensaje("Los «SIN…» no se guardan como pieza: usa la tarjeta SIN…, que quedó seleccionada.");
      return ELEMENTO_SIN.id;
    }
    const clean = { tipo: "normal" as const, nombre: pieza.nombre.trim() };
    const existing = elementos.find((item) => item.nombre.toLocaleLowerCase("es") === clean.nombre.toLocaleLowerCase("es"));
    const nextId = id ?? existing?.id ?? crypto.randomUUID();
    const siguiente = [...elementos.filter((item) => item.id !== nextId), { ...clean, id: nextId }];
    setElementos(siguiente);
    persistir(siguiente);
    setSelectedId(nextId);
    setError("");
    setMensaje(existing && !id ? `Ya existía la pieza «${existing.nombre}»: se usa esa.` : `Pieza guardada: ${clean.nombre}.`);
    return nextId;
  }

  async function insertar(destino: Destino, pieza = activo) {
    if (lock.current || !pieza) return false;
    const nivel = nivelHijo(destino.nivel);
    if (!nivel || (destino.nivel && !destino.id)) {
      setError("Selecciona un padre entre Programa y Actividad, o la raíz para crear un programa.");
      return false;
    }
    lock.current = true;
    setOcupado(true);
    setError("");
    setMensaje("");
    // Si se insertó arrastrando desde el cuadro de piezas, este se cierra aquí y no en el dragend
    // de la tarjeta: al insertar, la tarjeta se desactiva y el navegador ya no le envía el dragend,
    // con lo que el cuadro quedaba abierto pero invisible y el botón de piezas dejaba de abrirlo.
    setCreadorAbierto(false);
    try {
      const result = await onInsertar({ ...pieza, nivel }, destino.id);
      setMensaje(result.existente
        ? `${result.codigo} · ${result.nombre}: ya existe.`
        : `${result.codigo} · ${result.nombre}: creado.`);
      return true;
    } catch (insertError) {
      setError(insertError instanceof Error ? insertError.message : "No se pudo insertar el elemento.");
      return false;
    } finally {
      lock.current = false;
      setOcupado(false);
      setArrastrando(null);
    }
  }

  return (
    <ElementosContext.Provider value={{
      elementos, activo, ocupado, arrastrando, guardar, insertar, mensaje, error,
      creadorAbierto, aperturas, abrirCreador: () => { setCreadorAbierto(true); setAperturas((actual) => actual + 1); }, cerrarCreador: () => setCreadorAbierto(false),
      seleccionar: (id) => { if (!lock.current) { setSelectedId(id); setError(""); } },
      eliminar: (id) => {
        if (lock.current) return;
        const siguiente = elementos.filter((item) => item.id !== id);
        setElementos(siguiente);
        persistir(siguiente);
        if (selectedId === id) setSelectedId(null);
      },
      iniciarArrastre: (id) => { if (!lock.current) { setSelectedId(id); setArrastrando(id); setError(""); } },
      terminarArrastre: () => setArrastrando(null),
    }}>
      <div aria-live="polite" className="sr-only">{ocupado ? "Guardando…" : mensaje}</div>
      <div className="shrink-0">
        {avisoLocal ? <p className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-800">{avisoLocal}</p> : null}
      </div>
      {error ? <p role="alert" className="border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700">{error}</p> : null}
      {children}
      <CreadorPieza />
    </ElementosContext.Provider>
  );
}

// Piezas: un solo cuadro al centro para las guardadas y las nuevas. Se escribe para buscar o crear;
// cualquier pieza se arrastra al nivel donde va (toma el nivel del lugar donde se suelte). Mientras
// se arrastra, el cuadro se aparta para dejar ver el árbol. Un clic en la pieza la deja
// seleccionada para insertarla con ⎘ junto a cada nivel.
function CreadorPieza() {
  const { creadorAbierto, aperturas, cerrarCreador, guardar, eliminar, seleccionar, elementos, ocupado, iniciarArrastre, terminarArrastre, mensaje, error } = useElementos();
  const [texto, setTexto] = useState("");
  const [recienId, setRecienId] = useState<string | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const [nombreEditado, setNombreEditado] = useState("");
  const [oculto, setOculto] = useState(false);
  // Cada apertura empieza limpia y visible, aunque el cuadro siguiera abierto y apartado por un
  // arrastre que no terminó.
  const [aperturaVista, setAperturaVista] = useState(aperturas);
  if (aperturaVista !== aperturas) {
    setAperturaVista(aperturas);
    if (creadorAbierto) { setTexto(""); setRecienId(null); setEditando(null); setOculto(false); }
  }

  useEffect(() => {
    if (!creadorAbierto || oculto) return;
    const cerrar = (event: KeyboardEvent) => { if (event.key === "Escape" && !editando) cerrarCreador(); };
    window.addEventListener("keydown", cerrar);
    return () => window.removeEventListener("keydown", cerrar);
  }, [creadorAbierto, oculto, editando, cerrarCreador]);

  if (!creadorAbierto) return null;

  const busqueda = texto.trim().toLocaleLowerCase("es");
  const exacta = busqueda ? elementos.find((item) => item.nombre.toLocaleLowerCase("es") === busqueda) : undefined;
  const filtradas = elementos
    .filter((item) => !busqueda || item.nombre.toLocaleLowerCase("es").includes(busqueda))
    .sort((a, b) => Number(b.id === recienId) - Number(a.id === recienId) || a.nombre.localeCompare(b.nombre, "es"));
  const mostrarSin = !busqueda || "sin".includes(busqueda) || nombreEsSin(texto);
  const puedeCrear = Boolean(busqueda) && !exacta && !nombreEsSin(texto);

  function crearOElegir() {
    if (!texto.trim()) return;
    const id = guardar({ nombre: texto });
    if (id) { setRecienId(id); setTexto(""); }
  }

  function arrastrable(item: ElementoPresupuesto) {
    return {
      draggable: !ocupado,
      onDragStart: (event: DragEvent<HTMLElement>) => {
        event.dataTransfer.effectAllowed = "copy";
        event.dataTransfer.setData(DRAG_TYPE, item.id);
        iniciarArrastre(item.id);
        // Se aparta después de que el navegador toma la imagen de la tarjeta.
        window.setTimeout(() => setOculto(true), 0);
      },
      onDragEnd: (event: DragEvent<HTMLElement>) => {
        terminarArrastre();
        if (event.dataTransfer.dropEffect !== "none") cerrarCreador();
        else setOculto(false);
      },
    };
  }

  const tarjeta = (item: ElementoPresupuesto, sin = false) => {
    const recien = item.id === recienId;
    if (editando === item.id) {
      return (
        <li key={item.id}>
          <form onSubmit={(event) => { event.preventDefault(); if (guardar({ nombre: nombreEditado }, item.id)) setEditando(null); }} className="flex items-center gap-1 rounded-xl border border-emerald-300 bg-white p-1.5">
            <input autoFocus required value={nombreEditado} onChange={(event) => setNombreEditado(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); setEditando(null); } }} aria-label={`Nuevo nombre de ${item.nombre}`} className="h-9 min-w-0 flex-1 rounded-lg px-2 text-sm outline-none" />
            <button data-shortcut="486" type="submit" disabled={!nombreEditado.trim()} title="Guardar · Enter" aria-label="Guardar nombre de la pieza" className="grid h-8 w-8 place-items-center rounded-lg bg-[#005f48] text-white disabled:opacity-40"><Check className="h-3.5 w-3.5" /></button>
            <button data-shortcut="487" type="button" onClick={() => setEditando(null)} title="Cancelar · Esc" aria-label="Cancelar edición de la pieza" className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100"><X className="h-3.5 w-3.5" /></button>
          </form>
        </li>
      );
    }
    return (
      <li key={item.id} className={`group flex items-center gap-1 rounded-xl border-2 border-dashed px-1 transition ${recien ? "border-emerald-400 bg-emerald-50" : sin ? "border-emerald-200 bg-emerald-50/40 hover:border-emerald-300" : "border-slate-200 bg-white hover:border-emerald-300 hover:bg-emerald-50/40"}`}>
        <button data-shortcut="488" type="button" {...arrastrable(item)} onClick={() => { seleccionar(item.id); cerrarCreador(); }} title="Arrástrala al nivel donde va · clic: seleccionarla para insertarla con ⎘" className="flex min-w-0 flex-1 cursor-grab items-center gap-2 px-2 py-2.5 text-left active:cursor-grabbing disabled:opacity-50" disabled={ocupado}>
          <GripVertical className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
          <span className={`min-w-0 flex-1 truncate text-sm ${sin ? "font-semibold text-emerald-900" : "font-medium text-slate-800"}`}>{item.nombre}</span>
          {sin ? <span className="shrink-0 text-[10px] font-semibold text-emerald-700">código 0</span> : null}
          {recien ? <span className="shrink-0 text-[10px] font-medium text-emerald-700">Nueva · arrástrala</span> : null}
        </button>
        {sin ? null : (
          <span className="flex shrink-0 items-center opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100">
            <button data-shortcut="489" type="button" disabled={ocupado} onClick={() => { setEditando(item.id); setNombreEditado(item.nombre); }} title="Cambiar nombre" aria-label={`Cambiar nombre de ${item.nombre}`} className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"><Pencil className="h-3.5 w-3.5" /></button>
            <button data-shortcut="490" type="button" disabled={ocupado} onClick={() => eliminar(item.id)} title="Quitar de las piezas" aria-label={`Quitar ${item.nombre}`} className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 className="h-3.5 w-3.5" /></button>
          </span>
        )}
      </li>
    );
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Piezas" className={`fixed inset-0 z-50 grid place-items-center p-4 transition-opacity duration-150 motion-reduce:transition-none ${claseVeloFlotante} ${oculto ? "pointer-events-none opacity-0" : ""}`}>
      <button data-shortcut="479" type="button" tabIndex={-1} onClick={cerrarCreador} aria-label="Cerrar piezas" className="absolute inset-0 cursor-default" />
      <section className="relative flex max-h-[min(80vh,680px)] w-full max-w-lg flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl shadow-slate-900/15">
        <header className="flex shrink-0 items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#003331]">Piezas</h2>
            <p className="mt-1 text-xs leading-5 text-slate-500">Escribe para buscar o crear una. Arrastra cualquier pieza al nivel donde va: toma el nivel del lugar donde la sueltes.</p>
          </div>
          <button data-shortcut="480" type="button" onClick={cerrarCreador} title="Cerrar · Esc" aria-label="Cerrar" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"><X className="h-4 w-4" /></button>
        </header>

        <form onSubmit={(event) => { event.preventDefault(); crearOElegir(); }} className="mt-5 flex shrink-0 items-center gap-2">
          <input autoFocus value={texto} onChange={(event) => setTexto(event.target.value)} disabled={ocupado} placeholder="Buscar o crear pieza, p. ej. «Mejoramiento de calles»" aria-label="Buscar o crear pieza" className="h-11 min-w-0 flex-1 rounded-xl border border-slate-200 px-3 text-sm outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100" />
          {puedeCrear ? <button data-shortcut="484" type="submit" disabled={ocupado} className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-[#005f48] px-4 text-sm font-semibold text-white transition hover:bg-[#003331] disabled:opacity-40"><Plus className="h-4 w-4" aria-hidden="true" />Crear</button> : null}
        </form>

        {ocupado
          ? <p role="status" className="mt-2 shrink-0 text-[11px] text-slate-500">Insertando… las piezas se habilitan al terminar.</p>
          : error ? <p role="alert" className="mt-2 shrink-0 rounded-md bg-rose-50 px-2 py-1 text-[11px] text-rose-700">{error}</p>
            : mensaje ? <p role="status" className="mt-2 shrink-0 text-[11px] text-emerald-700">{mensaje}</p> : null}

        <ul className="mt-4 min-h-0 flex-1 space-y-1.5 overflow-y-auto">
          {mostrarSin ? tarjeta(ELEMENTO_SIN, true) : null}
          {filtradas.map((item) => tarjeta(item))}
          {busqueda && !filtradas.length && !mostrarSin ? <li className="py-4 text-center text-xs text-slate-400">No hay piezas con ese nombre: pulsa Crear o Enter.</li> : null}
          {!busqueda && !elementos.length ? <li className="py-4 text-center text-xs text-slate-400">Aún no hay piezas guardadas. Escribe un nombre arriba para crear la primera.</li> : null}
        </ul>
      </section>
    </div>
  );
}

/** Botón de la barra flotante: abre las piezas (guardadas y nuevas) desde cualquier parte del borrador. */
export function BotonNuevaPieza() {
  const { abrirCreador, ocupado } = useElementos();
  return (
    <button data-shortcut="485" type="button" onClick={abrirCreador} disabled={ocupado} title="Piezas: buscar, crear y arrastrar al árbol" aria-label="Abrir piezas" className={claseBotonFlotante}>
      <Shapes className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}

export function BandejaElementosPresupuesto({ integrada = false }: { integrada?: boolean }) {
  const { elementos, activo, ocupado, seleccionar, guardar, eliminar, iniciarArrastre, terminarArrastre, mensaje, error, abrirCreador } = useElementos();
  const [editing, setEditing] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [nombre, setNombre] = useState("");
  const [filtro, setFiltro] = useState("");

  function abrir(pieza?: Pieza, id?: string) {
    setEditing(id ?? null);
    setNombre(pieza?.nombre ?? "");
    setFormOpen(true);
  }

  return (
    <section aria-label="Elementos reutilizables" className={integrada ? "flex min-h-0 flex-1 flex-col" : "z-20 m-2 flex max-h-[35vh] shrink-0 flex-col rounded-xl border border-slate-200/80 bg-white shadow-sm lg:mr-0 lg:max-h-none lg:w-56"}>
      <header className={`flex items-center justify-between ${integrada ? "px-1 pb-1" : "border-b border-slate-100 px-3 py-2.5"}`}>
        {integrada
          ? <p className="text-[11px] text-slate-400">Arrastra una pieza al árbol</p>
          : <div className="flex items-center gap-2 text-xs font-semibold text-[#003331]"><Copy className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />Piezas<span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] tabular-nums text-slate-500">{elementos.length + 1}</span></div>}
        <div className="flex items-center gap-1">
          {activo ? <button data-shortcut="391" type="button" disabled={ocupado} onClick={() => seleccionar(null)} title="Cancelar selección" aria-label="Cancelar selección de pieza" className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100"><X className="h-3.5 w-3.5" /></button> : null}
          <button data-shortcut="392" type="button" disabled={ocupado} onClick={abrirCreador} title="Nueva pieza" aria-label="Nueva pieza" className="rounded-lg bg-[#005f48] p-1.5 text-white transition hover:bg-[#003331] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 disabled:opacity-50"><Plus className="h-3.5 w-3.5" aria-hidden="true" /></button>
        </div>
      </header>
      {/* Lo que pasó con la última acción, a la vista: en la pantalla de borrador el aviso general
          queda detrás del panel. */}
      {ocupado
        ? <p role="status" className="px-1 pb-1 text-[11px] text-slate-500">Insertando… las piezas se habilitan al terminar.</p>
        : error ? <p role="alert" className="mx-1 mb-1 rounded-md bg-rose-50 px-2 py-1 text-[11px] text-rose-700">{error}</p>
          : mensaje ? <p role="status" className="px-1 pb-1 text-[11px] text-emerald-700">{mensaje}</p> : null}
      <div className={`min-h-0 flex-1 space-y-1.5 overflow-y-auto ${integrada ? "py-1" : "p-2"}`}>
        {formOpen ? (
          <form onSubmit={(event) => {
            event.preventDefault();
            if (ocupado || !nombre.trim()) return;
            guardar({ nombre }, editing ?? undefined);
            setFormOpen(false);
            setFiltro("");
          }} className="flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50/50 p-1.5">
            <input autoFocus required aria-label={editing ? "Editar nombre de pieza" : "Nombre de pieza"} value={nombre} disabled={ocupado} onChange={(event) => setNombre(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape" && !ocupado) setFormOpen(false); }} placeholder="Nombre" className="h-8 min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2 text-xs outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100" />
            <button data-shortcut="393" type="submit" disabled={ocupado || !nombre.trim()} title="Guardar pieza" aria-label="Guardar pieza" className="rounded-md bg-[#005f48] p-1.5 text-white disabled:opacity-50"><Check className="h-3.5 w-3.5" /></button>
            <button data-shortcut="394" type="button" disabled={ocupado} onClick={() => setFormOpen(false)} aria-label="Cerrar edición de pieza" className="rounded p-1 text-slate-500"><X className="h-3.5 w-3.5" /></button>
          </form>
        ) : null}
        <TarjetaElementoSin />
        {elementos.length ? <input aria-label="Buscar piezas" value={filtro} onChange={(event) => setFiltro(event.target.value)} placeholder="Buscar…" className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50/70 px-2 text-xs outline-none focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-100" /> : null}
        {elementos.filter((item) => item.nombre.toLocaleLowerCase("es").includes(filtro.toLocaleLowerCase("es"))).map((item) => (
          <div key={item.id} className={`group flex items-center gap-1 rounded-lg border p-1 transition ${activo?.id === item.id ? "border-emerald-400 bg-emerald-50 shadow-sm" : "border-slate-200/80 bg-white hover:border-emerald-200 hover:shadow-sm"}`}>
            <button data-shortcut="395" type="button" draggable={!ocupado} disabled={ocupado} aria-pressed={activo?.id === item.id} onClick={() => seleccionar(activo?.id === item.id ? null : item.id)} onDragStart={(event) => {
              event.dataTransfer.effectAllowed = "copy";
              event.dataTransfer.setData(DRAG_TYPE, item.id);
              iniciarArrastre(item.id);
            }} onDragEnd={terminarArrastre} title={item.nombre} className="flex min-w-0 flex-1 cursor-grab items-center gap-1 rounded p-1 text-left active:cursor-grabbing disabled:opacity-50">
              <GripVertical className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              <span className="truncate text-xs font-medium text-slate-800">{item.nombre}</span>
            </button>
            <button data-shortcut="396" type="button" disabled={ocupado} onClick={() => abrir(item, item.id)} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" title="Editar" aria-label={`Editar pieza ${item.nombre}`}><Pencil className="h-3 w-3" /></button>
            <button data-shortcut="397" type="button" disabled={ocupado} onClick={() => eliminar(item.id)} className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600" title="Quitar" aria-label={`Quitar ${item.nombre} de la bandeja`}><Trash2 className="h-3 w-3" /></button>
          </div>
        ))}
      </div>
    </section>
  );
}

function TarjetaElementoSin() {
  const { activo, ocupado, seleccionar, iniciarArrastre, terminarArrastre } = useElementos();
  return (
    <div className={`rounded-lg border p-1 transition ${activo?.id === ELEMENTO_SIN.id ? "border-emerald-400 bg-emerald-50 shadow-sm" : "border-emerald-200 bg-emerald-50/40 hover:border-emerald-400"}`}>
      <button data-shortcut="398" type="button" draggable={!ocupado} disabled={ocupado} aria-pressed={activo?.id === ELEMENTO_SIN.id} onClick={() => seleccionar(activo?.id === ELEMENTO_SIN.id ? null : ELEMENTO_SIN.id)} onDragStart={(event) => {
        event.dataTransfer.effectAllowed = "copy";
        event.dataTransfer.setData(DRAG_TYPE, ELEMENTO_SIN.id);
        iniciarArrastre(ELEMENTO_SIN.id);
      }} onDragEnd={terminarArrastre} title="SIN… · código 0" className="flex w-full cursor-grab items-center gap-1 rounded p-1 text-left active:cursor-grabbing disabled:opacity-50">
        <GripVertical className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
        <span className="flex-1 text-xs font-semibold text-emerald-900">SIN…</span><span className="px-1 text-[10px] font-semibold text-emerald-700">0</span>
      </button>
    </div>
  );
}

export function ZonaInsercionPresupuesto({ nivel, id, nombre, onInserted, children, sangria = 12 }: Destino & {
  onInserted?: () => void;
  children?: ReactNode | ((acciones: ReactNode) => ReactNode);
  sangria?: number;
}) {
  const { activo, ocupado, arrastrando, insertar } = useElementos();
  const [hover, setHover] = useState(false);
  const [creando, setCreando] = useState(false);
  const [nombreNuevo, setNombreNuevo] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const hijo = nivelHijo(nivel);
  if (!hijo) return <>{typeof children === "function" ? children(null) : children}</>;
  const nombreHijo = activo ? nombreEnDestino(activo, hijo) : "";

  async function colocar() {
    setHover(false);
    if (await insertar({ nivel, id, nombre })) onInserted?.();
  }

  async function crearHijo() {
    if (ocupado || !nombreNuevo.trim()) return;
    const success = await insertar({ nivel, id, nombre }, {
      id: "hijo-directo", tipo: nombreEsSin(nombreNuevo) ? "sin" : "normal", nombre: nombreNuevo.trim(),
    });
    if (success) {
      setNombreNuevo("");
      onInserted?.();
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }

  const acciones = <span className="inline-flex shrink-0 items-center gap-0.5">
    {activo && !arrastrando ? <button data-shortcut="399" type="button" disabled={ocupado} onClick={() => void colocar()} title={`Insertar ${nombreHijo}`} aria-label={`Insertar ${nombreHijo} en ${nombre}`} className="grid h-7 w-7 place-items-center rounded text-emerald-700 hover:bg-emerald-100 disabled:opacity-40"><ClipboardPaste className="h-3.5 w-3.5" /></button> : null}
    <button data-shortcut="400" type="button" disabled={ocupado} onClick={() => setCreando(true)} title={`Añadir ${NOMBRES_NIVEL[hijo].toLocaleLowerCase("es")}`} aria-label={`Añadir hijo en ${nombre}`} className="grid h-7 w-7 place-items-center rounded text-slate-400 hover:bg-emerald-50 hover:text-emerald-700 disabled:opacity-40"><Plus className="h-3.5 w-3.5" /></button>
  </span>;

  return (
    <div onDragOver={(event) => {
      if (!activo || ocupado || arrastrando !== activo.id || !event.dataTransfer.types.includes(DRAG_TYPE)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      setHover(true);
    }} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setHover(false); }} onDrop={(event) => {
      event.preventDefault();
      event.stopPropagation();
      setHover(false);
      if (activo && !ocupado && arrastrando === activo.id && event.dataTransfer.getData(DRAG_TYPE) === activo.id) void colocar();
    }} className={`relative transition ${hover && arrastrando ? "bg-emerald-50 ring-1 ring-inset ring-emerald-500" : ""}`}>
      {typeof children === "function" ? children(acciones) : children ?? <div className="flex h-9 items-center gap-2 border-b border-slate-100 bg-slate-50/70 px-3"><span className="text-xs font-semibold text-slate-600">Programas</span>{acciones}</div>}
      {hover && arrastrando ? <span className="pointer-events-none absolute right-52 top-1 max-w-48 truncate rounded bg-emerald-700 px-2 py-1 text-[10px] font-medium text-white">{nombreHijo}</span> : null}
      {creando ? <form style={{ paddingLeft: sangria }} className="flex items-center gap-1 py-1 pr-3" onSubmit={(event) => { event.preventDefault(); void crearHijo(); }}>
        <input ref={inputRef} autoFocus required aria-label={`Nombre del nuevo ${NOMBRES_NIVEL[hijo].toLocaleLowerCase("es")}`} disabled={ocupado} value={nombreNuevo} onChange={(event) => setNombreNuevo(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape" && !ocupado) { setCreando(false); setNombreNuevo(""); } }} placeholder={`Nuevo ${NOMBRES_NIVEL[hijo].toLocaleLowerCase("es")} · Enter para añadir`} className="h-8 min-w-0 flex-1 rounded-md border border-emerald-300 bg-white px-2 text-sm outline-none ring-2 ring-emerald-100" />
        <button data-shortcut="401" type="submit" disabled={ocupado || !nombreNuevo.trim()} title="Añadir · Enter" aria-label="Añadir hijo" className="grid h-8 w-8 shrink-0 place-items-center rounded bg-[#005f48] text-white disabled:opacity-40"><Check className="h-3.5 w-3.5" /></button>
        <button data-shortcut="402" type="button" disabled={ocupado} onClick={() => { setCreando(false); setNombreNuevo(""); }} title="Cerrar · Esc" aria-label="Cerrar creación de hijo" className="grid h-8 w-8 shrink-0 place-items-center rounded text-slate-500 hover:bg-slate-100"><X className="h-3.5 w-3.5" /></button>
      </form> : null}
    </div>
  );
}

export function ReutilizarNivelPresupuesto({ nombre }: Pieza) {
  const { guardar, ocupado } = useElementos();
  return <button data-shortcut="403" type="button" disabled={ocupado} onClick={() => guardar({ nombre })} title="Guardar en piezas" aria-label={`Reutilizar ${nombre}`} className="grid h-7 w-7 shrink-0 place-items-center rounded text-slate-400 hover:bg-emerald-50 hover:text-emerald-700 disabled:opacity-50"><Copy className="h-3.5 w-3.5" /></button>;
}
