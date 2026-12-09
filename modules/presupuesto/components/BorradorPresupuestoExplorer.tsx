"use client";

import { ArrowLeft, Plus, RefreshCw } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import BorradorGastosWorkspace from "@/modules/presupuesto/components/BorradorGastosWorkspace";
import {
  generarBorradorPresupuesto,
  obtenerBorradorPresupuesto,
  type RespuestaBorrador,
} from "@/modules/presupuesto/services/borradorPresupuesto";

const BorradorIngresosWorkspace = dynamic(
  () => import("@/modules/presupuesto/components/BorradorIngresosWorkspace"),
  {
    loading: () => (
      <div className="p-6 text-sm text-slate-400">
        Cargando catálogo de ingresos…
      </div>
    ),
  },
);

const PresentacionBorrador = dynamic(() => import("./PresentacionBorrador"), {
  loading: () => <div className="p-6 text-sm text-slate-400">Preparando presentación…</div>,
});

const DocumentosBorrador = dynamic(() => import("./DocumentosBorrador"), {
  loading: () => <div className="p-6 text-sm text-slate-400">Preparando documentos…</div>,
});

type Props = { anio: number; ejercicioBase: number };
type Area = "gastos" | "ingresos" | "presentacion" | "documentos";

const EMPTY: RespuestaBorrador = {
  borrador: null,
  programas: [],
  subprogramas: [],
  proyectos: [],
  actividades: [],
  obras: [],
  codigos: [],
  topes: [],
  fuentes: [],
  controlTechos: [],
  objetosGasto: [],
  rubrosIngresos: [],
  ingresos: [],
};

export default function BorradorPresupuestoExplorer({ anio, ejercicioBase }: Props) {
  const [data, setData] = useState<RespuestaBorrador>(EMPTY);
  const [area, setArea] = useState<Area>("gastos");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async (showInitialLoading = false) => {
    if (showInitialLoading) setLoading(true);
    setError("");
    try {
      setData(await obtenerBorradorPresupuesto(anio));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "No se pudo cargar el borrador.");
    } finally {
      if (showInitialLoading) setLoading(false);
    }
  }, [anio]);

  useEffect(() => {
    void load(true);
  }, [load]);

  async function initialize() {
    setBusy(true);
    setError("");
    try {
      await generarBorradorPresupuesto({ anio, ejercicioBase });
      await load();
    } catch (generationError) {
      setError(generationError instanceof Error ? generationError.message : "No se pudo iniciar el presupuesto.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <div className="grid h-full place-items-center text-sm text-slate-400">Cargando presupuesto {anio}…</div>;
  }

  if (!data.borrador) {
    return (
      <div className="relative grid h-full place-items-center p-6">
        <VolverAPresupuesto className="absolute left-4 top-3" />
        <section className="w-full max-w-xl space-y-4">
          {error ? <ErrorBanner text={error} /> : null}
          <h1 className="text-2xl font-semibold tracking-tight text-[#003331]">Presupuesto {anio}</h1>
          <p className="text-sm leading-6 text-slate-500">
            Inicia vacíos los presupuestos de gastos e ingresos. Se conservan las reglas de techo, pero la estructura y las proyecciones se formulan desde cero.
          </p>
          <button data-shortcut="218" type="button" onClick={() => void initialize()} disabled={busy} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#005f48] px-4 text-sm font-semibold text-white disabled:opacity-60">
            <Plus className="h-4 w-4" />
            {busy ? "Iniciando…" : `Iniciar presupuesto ${anio}`}
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 px-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2 sm:w-56">
          <VolverAPresupuesto />
          <h1 className="truncate text-sm font-semibold text-[#003331]">Presupuesto {anio}</h1>
          <span className="hidden text-xs text-slate-400 sm:inline">{data.borrador.estado.toLocaleLowerCase("es-HN")}</span>
        </div>
        <nav aria-label="Áreas del borrador" className="flex items-center gap-4 sm:gap-7">
          <AreaButton active={area === "gastos"} onClick={() => setArea("gastos")} label="Gastos" />
          <AreaButton active={area === "ingresos"} onClick={() => setArea("ingresos")} label="Ingresos" />
          <button data-shortcut="355" type="button" aria-pressed={area === "presentacion"} onClick={() => setArea("presentacion")} className={claseArea(area === "presentacion")}>Presentación</button>
          <button data-shortcut="501" type="button" aria-pressed={area === "documentos"} onClick={() => setArea("documentos")} title="Informe impreso y texto para el acta" className={claseArea(area === "documentos")}>Documentos</button>
        </nav>
        <div className="flex justify-end sm:w-56">
          <button data-shortcut="219" type="button" onClick={() => void load()} className="grid h-8 w-8 place-items-center rounded-full text-slate-300 transition hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600" title="Recargar borrador" aria-label="Recargar borrador">
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </header>
      {error ? <div className="px-3 pb-2 sm:px-5"><ErrorBanner text={error} /></div> : null}

      <div className="min-h-0 flex-1">
        {area === "gastos" ? (
          <BorradorGastosWorkspace data={data} onChanged={load} />
        ) : area === "ingresos" ? (
          <BorradorIngresosWorkspace data={data} onChanged={load} />
        ) : area === "presentacion" ? (
          <PresentacionBorrador data={data} />
        ) : (
          <DocumentosBorrador data={data} />
        )}
      </div>
    </div>
  );
}

function claseArea(active: boolean) {
  return `relative py-1 text-[13px] transition focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-600 after:absolute after:inset-x-0 after:-bottom-0.5 after:h-0.5 after:rounded-full after:transition ${active ? "font-semibold text-[#003331] after:bg-[#2fae68]" : "text-slate-400 after:bg-transparent hover:text-slate-700"}`;
}

function AreaButton({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button data-shortcut="220" type="button" onClick={onClick} aria-pressed={active} className={claseArea(active)}>
      {label}
    </button>
  );
}

function VolverAPresupuesto({ className = "" }: { className?: string }) {
  return (
    <Link data-shortcut="466" href="/reportes/presupuesto" title="Volver a Presupuesto" aria-label="Volver a Presupuesto" className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 ${className}`}>
      <ArrowLeft className="h-4 w-4" />
    </Link>
  );
}

function ErrorBanner({ text }: { text: string }) {
  return <div role="alert" className="rounded-lg bg-rose-50 px-4 py-2 text-xs font-medium text-rose-700">{text}</div>;
}
