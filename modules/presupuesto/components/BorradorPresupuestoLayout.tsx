"use client";

import { Gauge, OctagonAlert, Shapes, X } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { RespuestaBorrador } from "@/modules/presupuesto/services/borradorPresupuesto";
import { normalizarPrograma, type TechoAnalisis } from "@/modules/presupuesto/domain/recomendaciones-borrador";

const money = (value: unknown) => (Number(value) || 0).toLocaleString("es-HN", {
  style: "currency", currency: "HNL", minimumFractionDigits: 2,
});

// Botón redondo de la barra flotante. aria-pressed marca el panel abierto.
export const claseBotonFlotante = "relative grid h-9 w-9 place-items-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-[#003331] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 disabled:opacity-40 aria-pressed:bg-[#003331] aria-pressed:text-white";

// Velo que difumina todo lo de atrás cuando se abre un elemento flotante.
export const claseVeloFlotante = "bg-slate-900/10 backdrop-blur-md";

type Panel = "techos" | "piezas";

// El contenido ocupa todo el espacio; techos y piezas se abren al centro, justo sobre una barra
// discreta en la parte inferior, para que la atención quede en el árbol.
export default function BorradorPresupuestoLayout({ data, techosAnalisis, herramientas, acciones, children }: {
  data: RespuestaBorrador;
  /** Techos tras las sugerencias pendientes; sin él se muestran solo los montos registrados. */
  techosAnalisis?: TechoAnalisis[];
  herramientas?: ReactNode;
  acciones?: ReactNode;
  children: ReactNode;
}) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const [arrastrando, setArrastrando] = useState(false);
  const filasTechos = useMemo(() => combinarTechos(data, techosAnalisis), [data, techosAnalisis]);
  const excedidos = filasTechos.filter((techo) => techo.queda < 0).length;
  const alternar = (siguiente: Panel) => setPanel((actual) => actual === siguiente ? null : siguiente);

  useEffect(() => {
    if (!panel) return;
    const cerrar = (event: KeyboardEvent) => { if (event.key === "Escape") setPanel(null); };
    window.addEventListener("keydown", cerrar);
    return () => window.removeEventListener("keydown", cerrar);
  }, [panel]);

  // Mientras se arrastra una pieza, el panel se atenúa y deja pasar el puntero hacia el árbol.
  // Se escucha en captura: los destinos detienen la propagación del drop y, si la fila arrastrada
  // desaparece o su botón se desactiva al insertar, su dragend no llega. El clic siguiente también
  // lo libera, por si acaso: el panel nunca queda bloqueado.
  useEffect(() => {
    const iniciar = () => setArrastrando(true);
    const terminar = () => setArrastrando(false);
    window.addEventListener("dragstart", iniciar);
    window.addEventListener("dragend", terminar, true);
    window.addEventListener("drop", terminar, true);
    window.addEventListener("pointerdown", terminar, true);
    return () => {
      window.removeEventListener("dragstart", iniciar);
      window.removeEventListener("dragend", terminar, true);
      window.removeEventListener("drop", terminar, true);
      window.removeEventListener("pointerdown", terminar, true);
    };
  }, []);

  return (
    <div className="relative flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-white">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">{children}</div>

      {/* Con un panel abierto, lo demás se difumina (un clic fuera lo cierra). Al arrastrar una
          pieza el velo se retira para ver el árbol donde se suelta. */}
      <div data-shortcut="478" aria-hidden="true" onClick={() => setPanel(null)} className={`fixed inset-0 z-20 transition-[opacity,visibility] duration-200 motion-reduce:transition-none ${claseVeloFlotante} ${panel && !arrastrando ? "visible opacity-100" : "pointer-events-none invisible opacity-0"}`} />

      {/* Las piezas se mantienen montadas para no perder lo que se está escribiendo en la bandeja. */}
      {herramientas ? (
        <PanelFlotante titulo="Piezas" ancho="w-[min(24rem,calc(100%-2rem))]" abierto={panel === "piezas"} atenuado={arrastrando} onCerrar={() => setPanel(null)}>
          {herramientas}
        </PanelFlotante>
      ) : null}
      <PanelFlotante titulo="Lo que queda en cada techo" ancho="w-[min(40rem,calc(100%-2rem))]" abierto={panel === "techos"} atenuado={arrastrando} onCerrar={() => setPanel(null)}>
        <Techos filas={filasTechos} />
      </PanelFlotante>

      <div className="pointer-events-none absolute inset-x-0 bottom-5 z-30 flex justify-center px-4">
        <nav aria-label="Herramientas del borrador" className={`pointer-events-auto flex items-center gap-0.5 rounded-full border border-slate-200/80 bg-white/85 p-1 ${panel ? "opacity-100" : "opacity-60"} shadow-lg shadow-slate-900/5 backdrop-blur transition-opacity hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100`}>
          {acciones}
          {acciones ? <span className="mx-1 h-5 w-px bg-slate-200" aria-hidden="true" /> : null}
          {herramientas ? (
            <button data-shortcut="467" type="button" aria-pressed={panel === "piezas"} onClick={() => alternar("piezas")} title="Piezas reutilizables" aria-label="Mostrar piezas reutilizables" className={claseBotonFlotante}>
              <Shapes className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}
          <button data-shortcut="468" type="button" aria-pressed={panel === "techos"} onClick={() => alternar("techos")} title={excedidos ? `${excedidos} techo(s) excedido(s)` : "Techos disponibles"} aria-label="Mostrar techos disponibles" className={claseBotonFlotante}>
            <Gauge className="h-4 w-4" aria-hidden="true" />
            {excedidos ? <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white" aria-hidden="true" /> : null}
          </button>
        </nav>
      </div>
    </div>
  );
}

function PanelFlotante({ titulo, ancho, abierto, atenuado, onCerrar, children }: {
  titulo: string; ancho: string; abierto: boolean; atenuado: boolean; onCerrar: () => void; children: ReactNode;
}) {
  return (
    <aside hidden={!abierto} aria-label={titulo} className={`absolute bottom-20 left-1/2 z-30 flex max-h-[min(62vh,640px)] -translate-x-1/2 flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white/95 shadow-2xl shadow-slate-900/15 backdrop-blur transition-opacity ${ancho} ${atenuado ? "pointer-events-none opacity-20" : ""}`}>
      <header className="flex shrink-0 items-center justify-between px-5 pb-1 pt-4">
        <h2 className="text-sm font-semibold text-[#003331]">{titulo}</h2>
        <button data-shortcut="469" type="button" onClick={onCerrar} title="Cerrar · Esc" aria-label={`Cerrar ${titulo.toLocaleLowerCase("es")}`} className="grid h-7 w-7 place-items-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">
          <X className="h-3.5 w-3.5" />
        </button>
      </header>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 pb-4">{children}</div>
    </aside>
  );
}

type FilaTecho = {
  clave: string; fuente: string; ambito: string;
  permitido: number; asignado: number; sugerido: number; queda: number;
};

// Une cada techo con lo que consumirían las sugerencias pendientes (misma clave que el análisis).
function combinarTechos(data: RespuestaBorrador, analisis?: TechoAnalisis[]): FilaTecho[] {
  const porClave = new Map((analisis ?? []).map((techo) => [techo.clave, techo]));
  return data.controlTechos.map((row) => {
    const nivel = row.nivel_aplicacion === "programa" ? "programa" : "tipo_inversion";
    const idNivel = nivel === "programa" ? normalizarPrograma(row.id_nivel) : row.id_nivel.trim();
    const clave = `${row.fuente}|${nivel}|${idNivel}`;
    const permitido = Number(row.monto_permitido) || 0;
    const disponible = Number(row.monto_disponible) || 0;
    const techo = porClave.get(clave);
    return {
      clave,
      fuente: row.fuente,
      ambito: `${nivel === "programa" ? "Programa" : "Tipo"} ${row.id_nivel}`,
      permitido,
      asignado: permitido - disponible,
      sugerido: techo?.sugerido ?? 0,
      queda: techo ? techo.quedaria : disponible,
    };
  });
}

// Un techo por fila: nombre y monto que queda arriba, una sola barra debajo. La barra llena es el
// techo completo y lo verde es lo que queda (ya descontadas las sugerencias pendientes, si se ven).
// Ámbar con menos del 15 %; roja y con alerta si se excede. El detalle va en el tooltip.
function Techos({ filas }: { filas: FilaTecho[] }) {
  if (!filas.length) return <p className="py-8 text-center text-sm text-slate-400">Sin techos</p>;
  return (
    <ul className="space-y-5 pt-2">
      {filas.map((fila) => <FilaTechoBarra key={fila.clave} fila={fila} />)}
    </ul>
  );
}

function FilaTechoBarra({ fila }: { fila: FilaTecho }) {
  const { permitido, asignado, sugerido, queda } = fila;
  const excedido = queda < 0;
  const porcentaje = permitido > 0 ? Math.min(100, Math.max(0, (queda / permitido) * 100)) : 0;
  const escaso = !excedido && porcentaje < 15;
  const detalle = [
    `${fila.fuente} · ${fila.ambito}`,
    `Techo: ${money(permitido)}`,
    `Asignado: ${money(asignado)}`,
    sugerido > 0 ? `Sugerido por aprobar: ${money(sugerido)}` : "",
    excedido ? `Excedido por: ${money(-queda)}` : `Queda: ${money(queda)}`,
  ].filter(Boolean).join("\n");

  return (
    <li title={detalle}>
      <div className="flex items-baseline justify-between gap-4">
        <p className="min-w-0 truncate text-sm text-slate-600">
          {fila.fuente} <span className="text-slate-400">· {fila.ambito}</span>
        </p>
        <p className={`shrink-0 text-lg font-semibold tabular-nums ${excedido ? "text-rose-700" : "text-slate-900"}`}>
          {excedido ? <OctagonAlert className="mr-1 inline h-4 w-4 -translate-y-px text-rose-600" aria-hidden="true" /> : null}
          {money(excedido ? -queda : queda)}
        </p>
      </div>
      <div className={`mt-1.5 h-3 overflow-hidden rounded-full ${excedido ? "bg-rose-500" : escaso ? "bg-amber-100" : "bg-emerald-100"}`} role="img" aria-label={excedido ? `Excedido por ${money(-queda)}` : `Queda el ${Math.round(porcentaje)} % del techo`}>
        {excedido ? null : <div className={`h-full rounded-full transition-[width] duration-700 ease-out ${escaso ? "bg-amber-500" : "bg-[#2fae68]"}`} style={{ width: `${porcentaje}%` }} />}
      </div>
      <p className={`mt-1 text-right text-[11px] tabular-nums ${excedido ? "text-rose-600" : "text-slate-400"}`}>
        {excedido ? "excedido" : `${Math.round(porcentaje)} %`} de {money(permitido)}
      </p>
    </li>
  );
}
