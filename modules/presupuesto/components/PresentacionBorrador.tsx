"use client";

import { ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, Maximize, Printer } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";

import type { RespuestaBorrador } from "@/modules/presupuesto/services/borradorPresupuesto";
import { construirPresentacionBorrador, FUENTE_PROPIOS, idsDesplegables, type NodoPresentacion } from "@/modules/presupuesto/domain/presentacion-borrador";
import { distribuirFondos } from "@/modules/presupuesto/domain/distribucion-fondos";
import { claseBotonFlotante } from "./BorradorPresupuestoLayout";
import DistribucionFondos from "./DistribucionFondos";
import { useTecladoPresentacion } from "./teclado-presentacion";
import styles from "./PresentacionBorrador.module.css";

const money = (value: number | null) => value === null ? "Pendiente" : value.toLocaleString("es-HN", { style: "currency", currency: "HNL", minimumFractionDigits: 2 });
const sangria = (depth: number) => 8 + depth * 22;
const claseAncla = "rounded-full px-3 py-1.5 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-[#003331] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600";

type Despliegue = { abiertos: Set<string>; alternar: (id: string) => void };

// El borrador tal como se formula (total y árbol), solo de lectura. Se imprime lo que está desplegado.
export default function PresentacionBorrador({ data }: { data: RespuestaBorrador }) {
  const modelo = useMemo(() => construirPresentacionBorrador(data), [data]);
  const fondos = useMemo(() => distribuirFondos(modelo.ingresos, modelo.gastos, data.codigos, FUENTE_PROPIOS), [modelo, data.codigos]);
  // Al abrir se ve lo mismo que en el borrador: cada programa (y fuente) con su primer nivel.
  const [abiertos, setAbiertos] = useState(() => new Set([...modelo.ingresos, ...modelo.gastos].map((nodo) => nodo.id)));
  const [imprimiendo, setImprimiendo] = useState(false);
  const [error, setError] = useState("");
  const contenedor = useRef<HTMLDivElement>(null);

  const alternar = (id: string) => setAbiertos((actual) => {
    const siguiente = new Set(actual);
    if (!siguiente.delete(id)) siguiente.add(id);
    return siguiente;
  });

  function irA(seccion: string) {
    const destino = contenedor.current?.querySelector(`[data-seccion="${seccion}"]`);
    // El teclado continúa desde el inicio de la sección.
    destino?.querySelector<HTMLElement>("[data-fila]")?.focus({ preventScroll: true });
    contenedor.current?.setAttribute("data-modo", "teclado");
    destino?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function imprimir() {
    setError("");
    flushSync(() => setImprimiendo(true));
    const limpiar = () => setImprimiendo(false);
    window.addEventListener("afterprint", limpiar, { once: true });
    try { window.print(); }
    catch {
      window.removeEventListener("afterprint", limpiar);
      limpiar();
      setError("No se pudo abrir la impresión. Intenta nuevamente desde el navegador.");
    }
  }

  async function pantallaCompleta() {
    setError("");
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await contenedor.current?.requestFullscreen();
    } catch { setError("El navegador no permite abrir la presentación en pantalla completa."); }
  }

  // La fila elegida no se pierde de vista cuando cambia lo que hay por encima de ella.
  function cambiarDespliegue(ids: string[]) {
    flushSync(() => setAbiertos(new Set(ids)));
    const elegida = document.activeElement?.closest("[data-fila]");
    if (elegida && contenedor.current?.contains(elegida)) elegida.scrollIntoView({ block: "center", behavior: "instant" });
  }
  const contraerTodo = () => cambiarDespliegue([]);
  const desplegarTodo = () => cambiarDespliegue(idsDesplegables([...fondos.flatMap((item) => item.programas), ...modelo.ingresos, ...modelo.gastos]));

  useTecladoPresentacion(contenedor, {
    d: () => irA("distribucion"), i: () => irA("ingresos"), g: () => irA("gastos"),
    "+": desplegarTodo, "-": contraerTodo, f: () => void pantallaCompleta(),
  });

  const contenido = (
    <>
      <header className="mb-10">
        <p className="text-xs text-slate-400">Municipalidad de Talanga</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[#003331]">Presupuesto {data.borrador?.anio}</h1>
      </header>
      <div data-seccion="distribucion" className={`mb-16 scroll-mt-6 ${styles.seccion}`}>
        <DistribucionFondos fuentes={fondos} abiertos={abiertos} alternar={alternar} />
      </div>
      <Seccion id="ingresos" titulo="Total de ingresos" columna="Fuentes" total={modelo.totalIngresos} nodos={modelo.ingresos} vacio="Aún no hay ingresos registrados." abiertos={abiertos} alternar={alternar} />
      <Seccion id="gastos" titulo="Total de gastos" columna="Programas" total={modelo.totalGastos} nodos={modelo.gastos} vacio="Aún no hay programas registrados." abiertos={abiertos} alternar={alternar} />
    </>
  );

  return (
    <div ref={contenedor}
      // Se ilumina la fila señalada con el ratón; si no se mueve sobre una, la última elegida. El
      // desplazamiento por teclado no cuenta como movimiento del ratón.
      onPointerMove={(event) => {
        if (event.pointerType !== "mouse" || (!event.movementX && !event.movementY)) return;
        event.currentTarget.dataset.modo = (event.target as Element).closest("[data-fila]") ? "puntero" : "teclado";
      }}
      onPointerLeave={(event) => { event.currentTarget.dataset.modo = "teclado"; }}
      className={`relative flex h-full min-h-[420px] flex-col overflow-hidden bg-white ${styles.presentacion}`}>
      {error ? <p role="alert" className="shrink-0 px-4 py-2 text-xs text-rose-700 sm:px-10">{error}</p> : null}
      {modelo.ramasSinPadre ? <p role="alert" className="shrink-0 px-4 py-2 text-xs text-amber-700 sm:px-10">{modelo.ramasSinPadre} elementos no tienen una rama superior y no aparecen aquí.</p> : null}
      <div className="min-h-0 flex-1 overflow-auto">
        <div className={`mx-auto w-full max-w-6xl px-4 pb-32 pt-8 sm:px-10 ${styles.hoja}`}>{contenido}</div>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-5 z-30 flex justify-center px-4">
        <nav aria-label="Herramientas de la presentación" className="pointer-events-auto flex items-center gap-0.5 rounded-full border border-slate-200/80 bg-white/85 p-1 opacity-60 shadow-lg shadow-slate-900/5 backdrop-blur transition-opacity hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100">
          <button data-shortcut="499" type="button" onClick={() => irA("distribucion")} title="Ir a la distribución · D" className={claseAncla}>Distribución</button>
          <button data-shortcut="350" type="button" onClick={() => irA("ingresos")} title="Ir a los ingresos · I" className={claseAncla}>Ingresos</button>
          <button data-shortcut="351" type="button" onClick={() => irA("gastos")} title="Ir a los gastos · G" className={claseAncla}>Gastos</button>
          <span className="mx-1 h-5 w-px bg-slate-200" aria-hidden="true" />
          <button data-shortcut="496" type="button" onClick={contraerTodo} title="Contraer todo · −" aria-label="Contraer todo" className={claseBotonFlotante}><ChevronsDownUp className="h-4 w-4" aria-hidden="true" /></button>
          <button data-shortcut="497" type="button" onClick={desplegarTodo} title="Desplegar todo · +" aria-label="Desplegar todo" className={claseBotonFlotante}><ChevronsUpDown className="h-4 w-4" aria-hidden="true" /></button>
          <span className="mx-1 h-5 w-px bg-slate-200" aria-hidden="true" />
          <button data-shortcut="353" type="button" onClick={() => void pantallaCompleta()} title="Alternar pantalla completa · F" aria-label="Alternar pantalla completa" className={claseBotonFlotante}><Maximize className="h-4 w-4" aria-hidden="true" /></button>
          <button data-shortcut="354" type="button" onClick={imprimir} title="Imprimir / PDF de lo desplegado" aria-label="Imprimir / PDF de lo desplegado" className={claseBotonFlotante}><Printer className="h-4 w-4" aria-hidden="true" /></button>
        </nav>
      </div>

      {imprimiendo ? createPortal(<div id="borrador-presupuesto-impresion" className={styles.impresion}>{contenido}</div>, document.body) : null}
    </div>
  );
}

function Seccion({ id, titulo, columna, total, nodos, vacio, ...despliegue }: Despliegue & { id: string; titulo: string; columna: string; total: number | null; nodos: NodoPresentacion[]; vacio: string }) {
  return (
    <div data-seccion={id} className={`mb-16 scroll-mt-6 ${styles.seccion}`}>
      <p className="text-xs text-slate-400">{titulo}</p>
      <p className="mb-8 mt-1 text-4xl font-semibold tracking-tight tabular-nums text-[#003331]">{money(total)}</p>
      <div className="flex justify-between border-b border-slate-100 px-2 pb-2 text-[11px] text-slate-400"><span>{columna}</span><span>Monto</span></div>
      <div className={`mt-2 ${styles.arbol}`}>
        {nodos.length ? nodos.map((nodo) => <Fila key={nodo.id} nodo={nodo} depth={0} {...despliegue} />) : <p className="py-16 text-center text-sm text-slate-400">{vacio}</p>}
      </div>
    </div>
  );
}

function claseNombre(depth: number, esHoja: boolean) {
  if (depth === 0) return "text-[15px] font-semibold text-slate-900";
  if (esHoja) return "text-sm text-slate-600";
  return depth === 1 ? "text-sm font-medium text-slate-800" : "text-sm text-slate-700";
}

function Fila({ nodo, depth, ...despliegue }: Despliegue & { nodo: NodoPresentacion; depth: number }) {
  const { abiertos, alternar } = despliegue;
  const desplegable = nodo.hijos.length > 0;
  const open = desplegable && abiertos.has(nodo.id);
  const Icono = open ? ChevronDown : ChevronRight;
  const clase = `flex w-full scroll-mb-24 scroll-mt-4 items-center gap-x-4 pr-2 text-left ${depth === 0 ? "min-h-12" : "min-h-10"} ${styles.fila} ${open ? styles.filaAbierta : ""}`;
  const contenido = (
    <>
      <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 sm:flex-nowrap">
        <span className={`grid h-6 w-6 shrink-0 place-items-center text-slate-300 ${styles.flecha}`} aria-hidden="true">{desplegable ? <Icono className="h-4 w-4" /> : null}</span>
        {nodo.codigo ? <span className={`shrink-0 font-mono text-[11px] tabular-nums text-slate-400 ${styles.codigo}`}>{nodo.codigo}</span> : null}
        <span className={`min-w-0 ${styles.nombre} ${claseNombre(depth, !desplegable)}`}>{nodo.nombre}</span>
      </span>
      <span className={`shrink-0 whitespace-nowrap tabular-nums ${styles.monto} ${depth === 0 ? "text-[15px] font-semibold text-[#003331]" : "text-sm text-slate-600"}`}>{money(nodo.monto)}</span>
    </>
  );
  return (
    <div data-rama data-nivel={nodo.nivel} className={styles.rama}>
      {desplegable
        ? <button data-shortcut="498" type="button" data-fila={nodo.id} data-principal={depth === 0 ? "" : undefined} data-shortcut-label="Desplegar o contraer fila de la presentación" aria-expanded={open} onClick={(event) => { event.currentTarget.focus(); alternar(nodo.id); }} className={clase} style={{ paddingLeft: sangria(depth) }}>{contenido}</button>
        : <div data-fila={nodo.id} data-principal={depth === 0 ? "" : undefined} tabIndex={-1} className={clase} style={{ paddingLeft: sangria(depth) }}>{contenido}</div>}
      {open ? <div className={styles.hijos}><span className={styles.guia} style={{ left: sangria(depth) + 11 }} aria-hidden="true" />{nodo.hijos.map((hijo) => <Fila key={hijo.id} nodo={hijo} depth={depth + 1} {...despliegue} />)}</div> : null}
    </div>
  );
}
