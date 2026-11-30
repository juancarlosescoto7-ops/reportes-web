"use client";

import { ChevronDown, ChevronRight } from "lucide-react";
import type { DistribucionFuente } from "@/modules/presupuesto/domain/distribucion-fondos";
import { FUENTE_PROPIOS, FUENTE_TRANSFERENCIAS, type NodoPresentacion } from "@/modules/presupuesto/domain/presentacion-borrador";
import styles from "./PresentacionBorrador.module.css";

const money = (value: number | null) => value === null ? "Pendiente" : value.toLocaleString("es-HN", { style: "currency", currency: "HNL", minimumFractionDigits: 2 });
const COLORES: Record<string, string> = { [FUENTE_PROPIOS]: "#6fb597", [FUENTE_TRANSFERENCIAS]: "#2b6a58" };

type Despliegue = { abiertos: Set<string>; alternar: (id: string) => void };

// Cuánto ingresa por cada fuente y cómo se reparte en programas y subprogramas.
export default function DistribucionFondos({ fuentes, ...despliegue }: Despliegue & { fuentes: DistribucionFuente[] }) {
  return (
    <div className={styles.distribucion}>
      {fuentes.map((item) => {
        const base = item.ingreso || item.programas.reduce((total, programa) => total + (programa.monto ?? 0), 0);
        const mayor = Math.max(...item.programas.map((programa) => programa.monto ?? 0), 0);
        return (
          <div key={item.fuente} className="min-w-0">
            <p className="text-xs text-slate-400">{item.nombre}</p>
            <p className="mb-4 mt-1 text-3xl font-semibold tracking-tight tabular-nums text-[#003331]">{money(item.ingreso)}</p>
            <div className={styles.arbol}>
              {item.programas.map((programa) => <FilaFondo key={programa.id} nodo={programa} depth={0} base={base} mayor={mayor} color={COLORES[item.fuente] ?? "#b5cfc3"} {...despliegue} />)}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function FilaFondo({ nodo, depth, base, mayor, color, ...despliegue }: Despliegue & { nodo: NodoPresentacion; depth: number; base: number; mayor: number; color: string }) {
  const { abiertos, alternar } = despliegue;
  const desplegable = nodo.hijos.length > 0;
  const open = desplegable && abiertos.has(nodo.id);
  const Icono = open ? ChevronDown : ChevronRight;
  const monto = nodo.monto ?? 0;
  const clase = `block w-full scroll-mb-24 scroll-mt-4 pr-2 text-left ${styles.fila} ${open ? styles.filaAbierta : ""}`;
  const estilo = { paddingLeft: 8 + depth * 22 };
  const contenido = (
    <>
      <span className="flex items-baseline gap-2">
        <span className={`grid h-5 w-4 shrink-0 place-items-center text-slate-300 ${styles.flecha}`} aria-hidden="true">{desplegable ? <Icono className="h-4 w-4" /> : null}</span>
        <span className={`min-w-0 flex-1 ${styles.nombre} ${depth ? "text-[13px] text-slate-600" : "text-sm font-medium text-slate-800"}`}>{nodo.nombre}</span>
        <span className={`shrink-0 whitespace-nowrap tabular-nums ${styles.monto} ${depth ? "text-[13px] text-slate-600" : "text-sm font-medium text-slate-800"}`}>{money(nodo.monto)}</span>
        <span className={`w-12 shrink-0 text-right text-xs tabular-nums text-slate-400 ${styles.monto}`}>{base ? `${((monto / base) * 100).toLocaleString("es-HN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%` : ""}</span>
      </span>
      <span className={`${styles.barra} ${depth ? styles.barraMenor : ""}`} aria-hidden="true"><span style={{ width: `${mayor ? (monto / mayor) * 100 : 0}%`, background: color }} /></span>
    </>
  );
  return (
    <div data-rama data-nivel={nodo.nivel} className={styles.rama}>
      {desplegable
        ? <button data-shortcut="500" type="button" data-fila={nodo.id} data-shortcut-label="Desplegar o contraer programa de la distribución" aria-expanded={open} onClick={(event) => { event.currentTarget.focus(); alternar(nodo.id); }} className={clase} style={estilo}>{contenido}</button>
        : <div data-fila={nodo.id} tabIndex={-1} className={clase} style={estilo}>{contenido}</div>}
      {open ? <div className={styles.hijos}>{nodo.hijos.map((hijo) => <FilaFondo key={hijo.id} nodo={hijo} depth={depth + 1} base={base} mayor={mayor} color={color} {...despliegue} />)}</div> : null}
    </div>
  );
}
