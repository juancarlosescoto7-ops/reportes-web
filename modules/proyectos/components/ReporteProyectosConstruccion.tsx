"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ClipboardCopy, HardHat } from "lucide-react";

import {
  construirReporteProyectosConstruccion,
  detectarObjetosGasto,
  reporteAHtmlExcel,
  reporteATextoExcel,
  type FilaPresupuestoBase,
} from "@/modules/proyectos/domain/reporteProyectosConstruccion";

type EstadoCopia = "inactivo" | "copiando" | "copiado" | "error";

const MESES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

const formatoMoneda = (valor: number) =>
  valor.toLocaleString("es-HN", {
    style: "currency",
    currency: "HNL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const formatoPorcentaje = (valor: number | null) =>
  valor === null
    ? "N/D"
    : `${valor.toLocaleString("es-HN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;

function formatoFecha(fecha: string) {
  const [anio, mes, dia] = fecha.split("-").map(Number);
  return new Date(anio, mes - 1, dia).toLocaleDateString("es-HN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

async function copiarAlPortapapeles(texto: string, html: string) {
  if (navigator.clipboard?.write && typeof ClipboardItem !== "undefined") {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/plain": new Blob([texto], { type: "text/plain" }),
          "text/html": new Blob([html], { type: "text/html" }),
        }),
      ]);
      return;
    } catch {
      // Algunos navegadores bloquean el formato HTML del portapapeles.
    }
  }

  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(texto);
      return;
    } catch {
      // Se intenta el mecanismo compatible con navegadores antiguos.
    }
  }

  const textarea = document.createElement("textarea");
  textarea.value = texto;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.left = "-9999px";
  document.body.appendChild(textarea);
  textarea.select();
  try {
    if (!document.execCommand("copy")) {
      throw new Error("El navegador no permitió copiar la tabla.");
    }
  } finally {
    textarea.remove();
  }
}

function colorPorcentaje(valor: number | null) {
  if (valor === null) return "text-slate-500";
  if (valor > 100) return "text-rose-700";
  if (valor >= 75) return "text-emerald-700";
  if (valor >= 40) return "text-amber-700";
  return "text-slate-700";
}

export default function ReporteProyectosConstruccion({
  filas,
  mes,
  fechaHasta,
}: {
  filas: FilaPresupuestoBase[];
  mes: string;
  fechaHasta: string;
}) {
  const router = useRouter();
  const [cargandoCorte, iniciarCambioCorte] = useTransition();
  // La página remonta este componente (key={mes}) al llegar el nuevo corte.
  const [corte, setCorte] = useState(mes);
  const [anioCorte, mesCorte] = corte.split("-");
  const anios = useMemo(() => {
    const actual = new Date().getFullYear();
    const lista = new Set<string>([anioCorte]);
    for (let anio = actual + 1; anio >= actual - 5; anio -= 1) lista.add(String(anio));
    return [...lista].sort().reverse();
  }, [anioCorte]);

  function cambiarCorte(anio: string, numeroMes: string) {
    const siguiente = `${anio}-${numeroMes}`;
    setCorte(siguiente);
    iniciarCambioCorte(() => {
      router.push(`/reportes/proyectos-construccion?hasta=${siguiente}`);
    });
  }

  const objetos = useMemo(() => detectarObjetosGasto(filas), [filas]);
  const [objetosSeleccionados, setObjetosSeleccionados] = useState<Set<string>>(
    () => new Set(objetos.filter((o) => o.esConstruccionSugerido).map((o) => o.objeto))
  );
  const [soloConEjecucion, setSoloConEjecucion] = useState(true);
  const [estadoCopia, setEstadoCopia] = useState<EstadoCopia>("inactivo");

  const reporte = useMemo(
    () =>
      construirReporteProyectosConstruccion({
        filas,
        objetosConstruccion: objetosSeleccionados,
        soloConEjecucion,
      }),
    [filas, objetosSeleccionados, soloConEjecucion]
  );

  const objetosOrdenados = useMemo(
    () =>
      [...objetos].sort(
        (a, b) => Number(b.esConstruccionSugerido) - Number(a.esConstruccionSugerido)
      ),
    [objetos]
  );

  function alternarObjeto(objeto: string) {
    setObjetosSeleccionados((actual) => {
      const siguiente = new Set(actual);
      if (siguiente.has(objeto)) siguiente.delete(objeto);
      else siguiente.add(objeto);
      return siguiente;
    });
  }

  async function onCopiarExcel() {
    setEstadoCopia("copiando");
    try {
      await copiarAlPortapapeles(reporteATextoExcel(reporte), reporteAHtmlExcel(reporte));
      setEstadoCopia("copiado");
      window.setTimeout(() => setEstadoCopia("inactivo"), 2500);
    } catch {
      setEstadoCopia("error");
    }
  }

  return (
    <div className="space-y-4">
      <header className="border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-emerald-700">
              <HardHat className="h-3.5 w-3.5" />
              Obras grises · ejecución presupuestaria
            </div>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-950">
              Proyectos de construcción ejecutados
            </h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
              Ejecución acumulada al {formatoFecha(fechaHasta)}. Esquema por obra con su
              desglose por fuente de financiamiento; el monto aprobado es el presupuesto vigente
              de la obra y el porcentaje se calcula como ejecutado ÷ aprobado.
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <fieldset className="text-xs font-medium text-slate-600">
              <legend>
                Ejecutado hasta el cierre de{" "}
                {cargandoCorte ? <span className="text-emerald-700">· cargando…</span> : null}
              </legend>
              <div className="mt-1 flex gap-2">
                <select
                  aria-label="Mes de corte"
                  value={mesCorte}
                  disabled={cargandoCorte}
                  onChange={(event) => cambiarCorte(anioCorte, event.target.value)}
                  className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:opacity-60"
                >
                  {MESES.map((nombre, i) => (
                    <option key={nombre} value={String(i + 1).padStart(2, "0")}>
                      {nombre}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Año de corte"
                  value={anioCorte}
                  disabled={cargandoCorte}
                  onChange={(event) => cambiarCorte(event.target.value, mesCorte)}
                  className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:opacity-60"
                >
                  {anios.map((anio) => (
                    <option key={anio} value={anio}>
                      {anio}
                    </option>
                  ))}
                </select>
              </div>
            </fieldset>
            <label className="flex items-center gap-2 pb-2 text-xs font-medium text-slate-600">
              <input data-shortcut="461"
                type="checkbox"
                checked={soloConEjecucion}
                onChange={(event) => setSoloConEjecucion(event.target.checked)}
              />
              Solo con ejecución
            </label>
            <button data-shortcut="462"
              type="button"
              onClick={onCopiarExcel}
              disabled={estadoCopia === "copiando" || reporte.obras.length === 0}
              className={[
                "inline-flex items-center gap-2 rounded-md border px-4 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60",
                estadoCopia === "copiado"
                  ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                  : estadoCopia === "error"
                    ? "border-rose-400 bg-rose-50 text-rose-800"
                    : "border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800",
              ].join(" ")}
            >
              <ClipboardCopy className="h-4 w-4" />
              {estadoCopia === "copiando"
                ? "Copiando..."
                : estadoCopia === "copiado"
                  ? "Tabla copiada"
                  : estadoCopia === "error"
                    ? "No se pudo copiar"
                    : "Copiar para Excel"}
            </button>
          </div>
        </div>
      </header>

      <section className="grid gap-3 sm:grid-cols-4">
        <Kpi label="Proyectos" value={String(reporte.obras.length)} />
        <Kpi label="Monto aprobado" value={formatoMoneda(reporte.totalAprobado)} />
        <Kpi label="Monto ejecutado" value={formatoMoneda(reporte.totalEjecutado)} />
        <Kpi
          label="% ejecutado"
          value={formatoPorcentaje(reporte.porcentajeTotal)}
        />
      </section>

      <details className="border border-slate-200 bg-white px-4 py-3 text-sm shadow-sm">
        <summary className="cursor-pointer font-medium text-slate-800">
          Criterio de construcción: {objetosSeleccionados.size} objetos del gasto incluidos
        </summary>
        <p className="mt-2 text-xs leading-5 text-slate-500">
          Una obra entra al reporte si tiene al menos un renglón con alguno de estos
          objetos del gasto. Vienen marcados el grupo 47 (construcciones) y los objetos
          cuya descripción indica obra física; ajuste la selección si hace falta.
        </p>
        <div className="mt-3 grid max-h-72 gap-1 overflow-y-auto sm:grid-cols-2 xl:grid-cols-3">
          {objetosOrdenados.map((objeto) => (
            <label
              key={objeto.objeto}
              className="flex items-start gap-2 rounded px-2 py-1 text-xs text-slate-700 hover:bg-slate-50"
            >
              <input data-shortcut="463"
                type="checkbox"
                className="mt-0.5"
                checked={objetosSeleccionados.has(objeto.objeto)}
                onChange={() => alternarObjeto(objeto.objeto)}
              />
              <span>
                <span className="font-mono">{objeto.objeto}</span>{" "}
                {objeto.descripcion || "Sin descripción"}
              </span>
            </label>
          ))}
        </div>
      </details>

      <section className="overflow-x-auto border border-slate-200 bg-white shadow-sm">
        {reporte.obras.length === 0 ? (
          <div className="px-5 py-12 text-center text-sm text-slate-500">
            No hay obras de construcción con los criterios seleccionados.
          </div>
        ) : (
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Proyecto / Fuente de financiamiento</th>
                <th className="px-4 py-3 text-right font-semibold">Monto aprobado</th>
                <th className="px-4 py-3 text-right font-semibold">Monto ejecutado</th>
                <th className="px-4 py-3 text-right font-semibold">% ejecutado</th>
              </tr>
            </thead>
            {reporte.obras.map((obra) => (
              <tbody key={obra.codigo} className="border-t border-slate-200">
                <tr className="bg-slate-50/80 font-semibold text-slate-950">
                  <td className="px-4 py-2.5">
                    <span className="mr-2 tabular-nums text-slate-500">{obra.numero}.</span>
                    {obra.nombre}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    {formatoMoneda(obra.montoAprobado)}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    {formatoMoneda(obra.montoEjecutado)}
                  </td>
                  <td
                    className={`px-4 py-2.5 text-right tabular-nums ${colorPorcentaje(
                      obra.porcentajeEjecutado
                    )}`}
                  >
                    {formatoPorcentaje(obra.porcentajeEjecutado)}
                  </td>
                </tr>
                {obra.fuentes.map((fuente) => (
                  <tr key={fuente.numero} className="text-slate-700">
                    <td className="py-2 pl-10 pr-4">
                      <span className="mr-2 tabular-nums text-slate-400">{fuente.numero}</span>
                      {fuente.fuente}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {formatoMoneda(fuente.montoAprobado)}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {formatoMoneda(fuente.montoEjecutado)}
                    </td>
                    <td
                      className={`px-4 py-2 text-right tabular-nums ${colorPorcentaje(
                        fuente.porcentajeEjecutado
                      )}`}
                    >
                      {formatoPorcentaje(fuente.porcentajeEjecutado)}
                    </td>
                  </tr>
                ))}
              </tbody>
            ))}
            <tfoot className="border-t-2 border-slate-300 bg-slate-50 font-semibold">
              <tr>
                <td className="px-4 py-3 text-slate-950">
                  Total
                </td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {formatoMoneda(reporte.totalAprobado)}
                </td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {formatoMoneda(reporte.totalEjecutado)}
                </td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {formatoPorcentaje(reporte.porcentajeTotal)}
                </td>
              </tr>
            </tfoot>
          </table>
        )}
      </section>
    </div>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="border border-slate-200 bg-white px-4 py-3 shadow-sm">
      <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">
        {label}
      </div>
      <div className="mt-1 text-lg font-semibold tabular-nums text-slate-950">{value}</div>
    </div>
  );
}
