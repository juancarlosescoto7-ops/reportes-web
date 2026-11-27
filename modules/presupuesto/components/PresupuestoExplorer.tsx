"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { buildHierarchy } from "@/modules/presupuesto/domain/buildHierarchy";
import { obtenerPresupuesto } from "@/modules/presupuesto/services/presupuesto";
import PresupuestoTree from "./PresupuestoTree";
import { searchTree } from "@/modules/presupuesto/domain/searchTree";
import ControlTechoFuente from "./ControlTechoFuente";
import FormularioNivelesPresupuesto from "./FormularioNivelesPresupuesto";
import ModificacionesPresupuestoPanel from "./ModificacionesPresupuestoPanel";
import ResumenModificacionesPresupuesto from "./ResumenModificacionesPresupuesto";
import ContextualizadorPresupuesto from "./ContextualizadorPresupuesto";
import type { SolicitudModificacionPresupuesto } from "./PresupuestoTree";

type ScreenId =
  | "arbol"
  | "control"
  | "creacion"
  | "modificaciones"
  | "resumenModificaciones"
  | "contextos";

type Props = {
  data: Record<string, unknown>[];
  codigoObra?: string | null;
  initialSearch?: string;
  initialModification?: SolicitudModificacionPresupuesto | null;
};

const SCREENS: { id: ScreenId; label: string }[] = [
  { id: "arbol", label: "Árbol" },
  { id: "contextos", label: "Contextos IA" },
  { id: "control", label: "Control techo" },
  { id: "creacion", label: "Crear estructura" },
  { id: "modificaciones", label: "Modificaciones" },
  { id: "resumenModificaciones", label: "Resumen mods" },
];

export default function PresupuestoExplorer({
  data,
  initialSearch = "",
  initialModification = null,
}: Props) {
  const [activeScreen, setActiveScreen] = useState<ScreenId>(
    initialModification ? "modificaciones" : "arbol"
  );
  const [mountedScreens, setMountedScreens] = useState<Set<ScreenId>>(
    () => new Set(initialModification ? ["arbol", "modificaciones"] : ["arbol"])
  );
  const [search, setSearch] = useState(initialSearch);
  const [fechaDesde, setFechaDesde] = useState("");
  const [fechaHasta, setFechaHasta] = useState("");
  const [presupuestoData, setPresupuestoData] = useState(data);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState("");
  const [toolsTarget, setToolsTarget] = useState<HTMLElement | null>(null);
  const [solicitudModificacion, setSolicitudModificacion] =
    useState<SolicitudModificacionPresupuesto | null>(initialModification);

  const baseTree = useMemo(() => buildHierarchy(presupuestoData), [presupuestoData]);

  const filteredTree = useMemo(() => {
    if (!search) return baseTree;
    return searchTree(baseTree, search);
  }, [search, baseTree]);

  async function refrescarPresupuesto() {
    await cargarPresupuesto({ fechaDesde, fechaHasta });
  }

  async function cargarPresupuesto({
    fechaDesde: fechaDesdeFiltro,
    fechaHasta: fechaHastaFiltro,
  }: {
    fechaDesde: string;
    fechaHasta: string;
  }) {
    if (
      fechaDesdeFiltro &&
      fechaHastaFiltro &&
      fechaDesdeFiltro > fechaHastaFiltro
    ) {
      setRefreshError("La fecha desde no puede ser posterior a la fecha hasta.");
      return;
    }

    setRefreshing(true);
    setRefreshError("");

    try {
      const nuevoPresupuesto = await obtenerPresupuesto({
        fechaDesde: fechaDesdeFiltro,
        fechaHasta: fechaHastaFiltro,
      });
      setPresupuestoData(Array.isArray(nuevoPresupuesto) ? nuevoPresupuesto : []);
    } catch (error) {
      setRefreshError(
        error instanceof Error
          ? error.message
          : "No se pudo refrescar el presupuesto."
      );
    } finally {
      setRefreshing(false);
    }
  }

  function limpiarFiltrosFecha() {
    setFechaDesde("");
    setFechaHasta("");
    void cargarPresupuesto({ fechaDesde: "", fechaHasta: "" });
  }

  function activarPantalla(screen: ScreenId) {
    setMountedScreens((current) => {
      if (current.has(screen)) return current;

      const next = new Set(current);
      next.add(screen);
      return next;
    });
    setActiveScreen(screen);
  }

  function registrarContextoGuardado(codigo: string, contexto: string) {
    setPresupuestoData((current) =>
      current.map((row) => {
        const codigoFila = String(
          row.codigo ?? row.codigo_presupuestario ?? ""
        ).trim();

        return codigoFila === codigo ? { ...row, contexto_cxp: contexto } : row;
      })
    );
  }

  return (
    <div className="flex min-h-0 touch-pan-y flex-col overflow-visible bg-white/80 text-slate-800 xl:h-[calc(100vh-8rem)] xl:overflow-hidden xl:border xl:border-slate-300">
      <nav aria-label="Vistas del presupuesto" className="relative z-30 shrink-0 border-b border-slate-200 bg-slate-50/95 px-3 py-2">
        <div className="mb-1.5 text-[9px] font-bold uppercase tracking-[0.16em] text-slate-400">Cambiar vista</div>
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {SCREENS.map((screen) => (
            <button data-shortcut="234"
              key={screen.id}
              type="button"
              onClick={() => activarPantalla(screen.id)}
              aria-current={activeScreen === screen.id ? "page" : undefined}
              className={[
                "h-9 shrink-0 rounded-lg border px-3 text-[11px] font-semibold transition",
                activeScreen === screen.id
                  ? "border-[#005f48] bg-[#005f48] text-white shadow-sm"
                  : "border-slate-200 bg-white text-slate-700 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800",
              ].join(" ")}
            >
              {screen.label}
            </button>
          ))}
          <Link data-shortcut="470"
            href="/reportes/borrador-presupuesto"
            title="Abrir el borrador 2027 a pantalla completa"
            className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-[11px] font-semibold text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800"
          >
            Borrador 2027
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </nav>

      <div
        className={[
          "flex min-h-0 flex-1 flex-col",
          activeScreen === "arbol"
            ? "xl:grid xl:grid-cols-[264px_minmax(0,1fr)] xl:grid-rows-[minmax(0,1fr)]"
            : "",
        ].join(" ")}
      >
      {/* COLUMNA DE CONTROLES DEL ÁRBOL */}
      <aside
        aria-label="Controles del árbol presupuestario"
        className={
          activeScreen === "arbol"
            ? "relative z-20 shrink-0 space-y-4 border-b border-slate-200 bg-slate-50/95 px-3 py-3 xl:min-h-0 xl:overflow-y-auto xl:border-b-0 xl:border-r xl:border-slate-300"
            : "hidden"
        }
      >
        {activeScreen === "arbol" && (
          <>
            <PanelSection title="Buscar">
              <input
                type="search"
                aria-label="Buscar código o descripción"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Código, objeto o descripción"
                className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-[16px] text-slate-800 outline-none focus:border-[#00be87] lg:h-9 lg:rounded-md lg:text-[12px]"
              />
            </PanelSection>

            <PanelSection title="Período de ejecución">
              <div className="grid grid-cols-2 gap-2 xl:grid-cols-1">
                <DateFilterInput label="Desde" value={fechaDesde} onChange={setFechaDesde} />
                <DateFilterInput label="Hasta" value={fechaHasta} onChange={setFechaHasta} />
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button data-shortcut="241" type="button" onClick={refrescarPresupuesto} disabled={refreshing} className="h-9 rounded-lg bg-[#005f48] px-3 text-[11px] font-semibold text-white hover:bg-[#003331] disabled:cursor-not-allowed disabled:opacity-60">
                  {refreshing ? "Consultando" : "Consultar"}
                </button>
                <button data-shortcut="242" type="button" onClick={limpiarFiltrosFecha} disabled={refreshing || (!fechaDesde && !fechaHasta)} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">
                  Limpiar fechas
                </button>
              </div>
              {refreshError && (
                <div className="mt-2 border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] font-medium text-rose-700">
                  {refreshError}
                </div>
              )}
            </PanelSection>
          </>
        )}

        {/* El árbol inserta aquí sus herramientas en escritorio. */}
        <div className={activeScreen === "arbol" ? "hidden xl:block" : "hidden"}>
          <PanelSection title="Estructura programática">
            <div ref={setToolsTarget} />
          </PanelSection>
        </div>
      </aside>

      <div className="min-h-0 flex-1 overflow-visible xl:overflow-hidden">
        {mountedScreens.has("arbol") && (
          <Screen active={activeScreen === "arbol"}>
            <PresupuestoTree
              tree={filteredTree}
              toolsTarget={toolsTarget}
              onSolicitarModificacion={(solicitud) => {
                setSolicitudModificacion(solicitud);
                activarPantalla("modificaciones");
              }}
              onSolicitarCreacion={() => {
                activarPantalla("creacion");
              }}
              onContextoActualizado={refrescarPresupuesto}
            />
          </Screen>
        )}

        {mountedScreens.has("control") && (
          <Screen active={activeScreen === "control"}>
            <ControlTechoFuente />
          </Screen>
        )}

        {mountedScreens.has("creacion") && (
          <Screen active={activeScreen === "creacion"}>
            <FormularioNivelesPresupuesto />
          </Screen>
        )}

        {mountedScreens.has("modificaciones") && (
          <Screen active={activeScreen === "modificaciones"}>
            <ModificacionesPresupuestoPanel
              solicitud={solicitudModificacion}
              onRefreshData={refrescarPresupuesto}
            />
          </Screen>
        )}

        {mountedScreens.has("resumenModificaciones") && (
          <Screen active={activeScreen === "resumenModificaciones"}>
            <ResumenModificacionesPresupuesto />
          </Screen>
        )}

        {mountedScreens.has("contextos") && (
          <Screen active={activeScreen === "contextos"}>
            <ContextualizadorPresupuesto
              data={presupuestoData}
              onContextoGuardado={registrarContextoGuardado}
              onVolverAlArbol={() => activarPantalla("arbol")}
            />
          </Screen>
        )}
      </div>
      </div>
    </div>
  );
}

function DateFilterInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="relative block">
      <span className="pointer-events-none absolute left-3 top-1 text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-500">
        {label}
      </span>
      <input
        type="date"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 pb-1 pt-4 text-[16px] text-slate-800 outline-none focus:border-[#00be87] lg:h-9 lg:rounded-md lg:text-[12px]"
      />
    </label>
  );
}

function Screen({
  active,
  children,
}: {
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <section
      className={active ? "block overflow-visible xl:h-full xl:overflow-hidden" : "hidden"}
    >
      {children}
    </section>
  );
}

function PanelSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h2 className="mb-1.5 text-[9px] font-bold uppercase tracking-[0.16em] text-slate-400">
        {title}
      </h2>
      {children}
    </section>
  );
}
