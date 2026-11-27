"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  LEVEL_LABELS,
  formatCompactMoney,
  formatMoney,
  formatPercent,
  getDisponibleStyle,
  getFinancials,
  getPorcentajeDisponible,
  isEmergencyNode,
  sortBudgetNodes,
  type BudgetNodeData,
} from "@/modules/presupuesto/domain/arbol-presupuesto";

const CHILD_LABELS: Record<string, string> = {
  total: "programas",
  programa: "subprogramas",
  subprograma: "proyectos",
  proyecto: "actividades",
  actividad: "obras",
  obra: "códigos presupuestarios",
};

type SortKey =
  | "codigo"
  | "vigente"
  | "ejecutado"
  | "comprometido"
  | "saldo"
  | "disponible";

const SORT_COLUMNS: { key: Exclude<SortKey, "codigo">; label: string }[] = [
  { key: "vigente", label: "Vigente" },
  { key: "ejecutado", label: "Ejecutado" },
  { key: "comprometido", label: "Comprometido" },
  { key: "saldo", label: "Saldo" },
  { key: "disponible", label: "Disponible" },
];

export type MigaPresupuesto = {
  label: string;
  trail: string[];
};

export type AccionesNodoPresupuesto = {
  onAmpliar?: () => void;
  onDisminuir?: () => void;
  onEditarContexto?: () => void;
  crear?: { label: string; onClick: () => void };
};

type ContextCoverage = {
  configured: number;
  total: number;
};

function getSortValue(node: BudgetNodeData, key: SortKey) {
  const financials = getFinancials(node);
  if (key === "disponible") {
    return getPorcentajeDisponible(financials) ?? Number.NEGATIVE_INFINITY;
  }
  if (key === "codigo") return 0;
  return financials[key];
}

export default function DetallePresupuesto({
  node,
  trail,
  migas,
  contextCoverage,
  emergencyMode,
  acciones,
  onSelect,
}: {
  node: BudgetNodeData;
  trail: string[];
  migas: MigaPresupuesto[];
  contextCoverage?: ContextCoverage;
  emergencyMode: boolean;
  acciones: AccionesNodoPresupuesto;
  onSelect: (trail: string[]) => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({
    key: "codigo",
    desc: false,
  });

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [node.id, node.level]);

  const { vigente, ejecutado, comprometido, saldo } = getFinancials(node);
  const porcentajeDisponible = getPorcentajeDisponible({ saldo, vigente });
  const disponibleStyle = getDisponibleStyle(porcentajeDisponible);
  const isCodigo = node.level === "codigo";
  const isTotal = node.level === "total";
  const codigoPresupuestario = String(node.meta?.codigo_presupuestario ?? "").trim();
  const inicial = Number(node.kpis?.presupuesto_inicial ?? 0);
  const ampliacion = Number(node.kpis?.ampliacion ?? 0);
  const disminucion = Number(node.kpis?.disminucion ?? 0);

  const children = useMemo(() => {
    const ordered = sortBudgetNodes(Array.from(node.children?.values?.() ?? []));
    if (sort.key === "codigo") return sort.desc ? ordered.reverse() : ordered;

    return ordered.sort((a, b) => {
      const diff = getSortValue(a, sort.key) - getSortValue(b, sort.key);
      return sort.desc ? -diff : diff;
    });
  }, [node, sort]);

  const clasificacion = [
    { label: "Fuente", value: node.meta?.fuente },
    { label: "Tipo de inversión", value: node.meta?.tipo_inversion },
    { label: "Objeto", value: node.meta?.objeto },
  ].filter((item) => String(item.value ?? "").trim());

  function ordenarPor(key: SortKey) {
    setSort((current) =>
      current.key === key
        ? { key, desc: !current.desc }
        : { key, desc: key !== "codigo" }
    );
  }

  return (
    <div ref={scrollRef} className="min-h-0 flex-1 overflow-auto overscroll-contain">
      {/* ENCABEZADO DEL NODO */}
      <header className="border-b border-slate-200 bg-white px-6 pb-5 pt-4">
        <nav aria-label="Ruta presupuestaria" className="flex flex-wrap items-center gap-1 text-[11px] text-slate-500">
          {migas.map((miga, index) => {
            const actual = index === migas.length - 1;
            return (
              <span key={miga.trail.join("/") || "total"} className="flex min-w-0 items-center gap-1">
                {index > 0 && <span className="text-slate-300">/</span>}
                {actual ? (
                  <span className="max-w-[260px] truncate font-semibold text-slate-700" title={miga.label}>
                    {miga.label}
                  </span>
                ) : (
                  <button data-shortcut="407" data-shortcut-label="Ir a un nivel de la ruta presupuestaria"
                    type="button"
                    onClick={() => onSelect(miga.trail)}
                    className="max-w-[220px] truncate rounded px-1 py-0.5 hover:bg-emerald-50 hover:text-[#006b55]"
                    title={miga.label}
                  >
                    {miga.label}
                  </button>
                )}
              </span>
            );
          })}
        </nav>

        <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-full bg-[#003331] px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.14em] text-white">
                {LEVEL_LABELS[node.level] ?? node.level}
              </span>
              {node.matchedBySearch && (
                <span className="rounded-full bg-teal-700 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.1em] text-white">
                  Coincidencia
                </span>
              )}
              {isEmergencyNode(node) && (
                <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.1em] text-rose-700">
                  Saldo negativo
                </span>
              )}
              {isCodigo ? (
                <span className="ai-badge rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.08em]">
                  {node.meta?.contexto_cxp ? "Contexto IA listo" : "Sin contexto IA"}
                </span>
              ) : contextCoverage && contextCoverage.total > 0 ? (
                <span className="ai-badge rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.08em]">
                  IA {contextCoverage.configured}/{contextCoverage.total} códigos
                </span>
              ) : null}
            </div>

            <h2 className="mt-2 break-words text-[20px] font-semibold leading-tight text-slate-950">
              {node.name}
            </h2>

            {isCodigo && codigoPresupuestario && (
              <div className="mt-1 break-all font-mono text-[11px] font-semibold text-slate-500">
                {codigoPresupuestario}
              </div>
            )}

            {isTotal && emergencyMode && (
              <div className="mt-1 text-[11px] font-medium text-rose-700">
                Totales limitados a los grupos con códigos en saldo negativo.
              </div>
            )}
          </div>

          <AccionesDetalle acciones={acciones} tieneContexto={Boolean(node.meta?.contexto_cxp)} />
        </div>
      </header>

      <div className="space-y-5 px-6 py-5">
        {/* CIFRAS PRINCIPALES */}
        <section className="grid gap-3 2xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">
              Presupuesto vigente
            </div>
            <div className="mt-1 break-all text-[32px] font-black leading-none tracking-tight text-slate-950 tabular-nums">
              {formatMoney(vigente)}
            </div>

            <div className="mt-4 grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200">
              <FormacionCifra label="Inicial" value={inicial} />
              <FormacionCifra label="+ Ampliaciones" value={ampliacion} tone="text-emerald-700" />
              <FormacionCifra label="− Disminuciones" value={disminucion} tone="text-rose-700" />
            </div>
          </div>

          <div
            style={disponibleStyle}
            className="flex flex-col justify-between rounded-xl border p-5"
          >
            <div className="text-[10px] font-bold uppercase tracking-[0.16em] opacity-80">
              Disponible
            </div>
            <div className="mt-1 text-[40px] font-black leading-none tracking-tight tabular-nums">
              {formatPercent(porcentajeDisponible)}
            </div>
            <div className="mt-4 flex items-baseline justify-between gap-2 border-t pt-3" style={{ borderColor: disponibleStyle.borderColor }}>
              <span className="text-[10px] font-bold uppercase tracking-[0.14em] opacity-80">Saldo</span>
              <span className="text-[15px] font-bold tabular-nums">{formatMoney(saldo)}</span>
            </div>
          </div>
        </section>

        {/* COMPOSICIÓN */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="text-[12px] font-semibold text-slate-900">Uso del presupuesto vigente</h3>
            {saldo < 0 && (
              <span className="text-[11px] font-semibold text-rose-700">
                Sobregiro de {formatMoney(Math.abs(saldo))}
              </span>
            )}
          </div>
          <ComposicionBarra
            vigente={vigente}
            ejecutado={ejecutado}
            comprometido={comprometido}
            saldo={saldo}
          />
        </section>

        {/* CLASIFICACIÓN Y CONTEXTO DEL CÓDIGO */}
        {isCodigo && (
          <section className="grid gap-3 2xl:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="text-[12px] font-semibold text-slate-900">Clasificación</h3>
              {clasificacion.length > 0 ? (
                <dl className="mt-3 space-y-2">
                  {clasificacion.map((item) => (
                    <div key={item.label} className="flex justify-between gap-4 border-b border-slate-100 pb-2 text-[12px] last:border-0">
                      <dt className="text-slate-500">{item.label}</dt>
                      <dd className="text-right font-semibold text-slate-800">{String(item.value)}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="mt-3 text-[12px] text-slate-400">Sin clasificación registrada.</p>
              )}
            </div>

            <div className="ai-surface rounded-xl border p-5">
              <h3 className="text-[12px] font-semibold">Contexto para recomendaciones IA</h3>
              <p className="mt-2 whitespace-pre-line text-[12px] leading-5">
                {node.meta?.contexto_cxp || "Este código aún no describe qué cuentas por pagar le corresponden."}
              </p>
            </div>
          </section>
        )}

        {/* DESGLOSE */}
        {children.length > 0 && (
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-baseline justify-between gap-3 border-b border-slate-200 px-5 py-3">
              <h3 className="text-[12px] font-semibold text-slate-900">
                Desglose por {CHILD_LABELS[node.level] ?? "subniveles"}
              </h3>
              <span className="text-[11px] text-slate-500">
                {children.length} {children.length === 1 ? "elemento" : "elementos"}
              </span>
            </div>

            <table className="w-full table-fixed text-[12px]">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-[0.1em] text-slate-500">
                <tr>
                  <th className="px-4 py-2 text-left font-semibold">
                    <SortButton label="Nombre" active={sort.key === "codigo"} desc={sort.desc} onClick={() => ordenarPor("codigo")} />
                  </th>
                  {SORT_COLUMNS.map((column) => (
                    <th key={column.key} className={["w-[12%] px-2 py-2 text-right font-semibold", column.key === "comprometido" ? "hidden 2xl:table-cell" : ""].join(" ")}>
                      <SortButton
                        label={column.label}
                        active={sort.key === column.key}
                        desc={sort.desc}
                        onClick={() => ordenarPor(column.key)}
                        alignRight
                      />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {children.map((child) => (
                  <FilaDesglose
                    key={child.id}
                    node={child}
                    parentVigente={vigente}
                    onSelect={() => onSelect([...trail, child.id])}
                  />
                ))}
              </tbody>
            </table>
          </section>
        )}
      </div>
    </div>
  );
}

function AccionesDetalle({
  acciones,
  tieneContexto,
}: {
  acciones: AccionesNodoPresupuesto;
  tieneContexto: boolean;
}) {
  const { onAmpliar, onDisminuir, onEditarContexto, crear } = acciones;

  if (!onAmpliar && !onDisminuir && !onEditarContexto && !crear) return null;

  return (
    <div className="flex shrink-0 flex-wrap gap-2">
      {onAmpliar && (
        <button data-shortcut="410"
          type="button"
          onClick={onAmpliar}
          className="h-9 rounded-lg bg-[#005f48] px-4 text-[11px] font-semibold text-white transition hover:bg-[#003331]"
        >
          Ampliar
        </button>
      )}
      {onDisminuir && (
        <button data-shortcut="411"
          type="button"
          onClick={onDisminuir}
          className="h-9 rounded-lg border border-rose-200 bg-rose-50 px-4 text-[11px] font-semibold text-rose-700 transition hover:bg-rose-100"
        >
          Disminuir
        </button>
      )}
      {onEditarContexto && (
        <button data-shortcut="412"
          type="button"
          onClick={onEditarContexto}
          className="ai-action h-9 rounded-lg border px-4 text-[11px] font-semibold transition"
        >
          {tieneContexto ? "Editar IA" : "Añadir IA"}
        </button>
      )}
      {crear && (
        <button data-shortcut="413"
          type="button"
          onClick={crear.onClick}
          className="h-9 rounded-lg border border-emerald-200 bg-emerald-50 px-4 text-[11px] font-semibold text-[#006b55] transition hover:bg-emerald-100"
        >
          Crear {crear.label}
        </button>
      )}
    </div>
  );
}

function FormacionCifra({
  label,
  value,
  tone = "text-slate-800",
}: {
  label: string;
  value: number;
  tone?: string;
}) {
  return (
    <div className="min-w-0 bg-slate-50 px-3 py-2" title={formatMoney(value)}>
      <div className="truncate text-[9px] font-bold uppercase tracking-[0.1em] text-slate-500">{label}</div>
      <div className={`mt-0.5 truncate text-[13px] font-semibold tabular-nums ${tone}`}>
        <Money value={value} />
      </div>
    </div>
  );
}

function ComposicionBarra({
  vigente,
  ejecutado,
  comprometido,
  saldo,
}: {
  vigente: number;
  ejecutado: number;
  comprometido: number;
  saldo: number;
}) {
  // Si hay sobregiro, la barra se escala al total consumido para que no desborde.
  const base = Math.max(vigente, ejecutado + comprometido, 0);
  const segmentos = [
    { label: "Ejecutado", value: ejecutado, color: "#005f48" },
    { label: "Comprometido", value: comprometido, color: "#f59e0b" },
    { label: "Saldo disponible", value: Math.max(saldo, 0), color: "#a7e3cf" },
  ];

  function porcentaje(value: number) {
    return vigente > 0 ? formatPercent((value / vigente) * 100) : "N/D";
  }

  return (
    <>
      <div className="mt-3 flex h-4 overflow-hidden rounded-full bg-slate-100">
        {base > 0 &&
          segmentos.map((segmento) =>
            segmento.value > 0 ? (
              <div
                key={segmento.label}
                style={{ width: `${(segmento.value / base) * 100}%`, backgroundColor: segmento.color }}
                title={`${segmento.label}: ${formatMoney(segmento.value)}`}
              />
            ) : null
          )}
      </div>

      <div className="mt-4 grid grid-cols-3 gap-3">
        {segmentos.map((segmento, index) => {
          const value = index === 2 ? saldo : segmento.value;
          return (
            <div key={segmento.label} className="min-w-0">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500">
                <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: segmento.color }} />
                <span className="truncate">{segmento.label}</span>
              </div>
              <div className={`mt-1 truncate text-[15px] font-bold tabular-nums ${value < 0 ? "text-rose-700" : "text-slate-900"}`} title={formatMoney(value)}>
                <Money value={value} />
              </div>
              <div className="text-[11px] tabular-nums text-slate-500">{porcentaje(value)} del vigente</div>
            </div>
          );
        })}
      </div>
    </>
  );
}

function FilaDesglose({
  node,
  parentVigente,
  onSelect,
}: {
  node: BudgetNodeData;
  parentVigente: number;
  onSelect: () => void;
}) {
  const { vigente, ejecutado, comprometido, saldo } = getFinancials(node);
  const disponible = getPorcentajeDisponible({ saldo, vigente });
  const style = getDisponibleStyle(disponible);
  const participacion = parentVigente > 0 ? (vigente / parentVigente) * 100 : 0;
  const hijos = node.children?.size ?? 0;

  return (
    <tr data-shortcut="408" data-shortcut-label="Ver detalle del subnivel presupuestario"
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect();
        }
      }}
      tabIndex={0}
      className="cursor-pointer border-t border-slate-100 align-top transition hover:bg-emerald-50/60 focus-visible:bg-emerald-50 focus-visible:outline-none"
    >
      <td className="px-4 py-2.5">
        <div className="line-clamp-2 break-words font-semibold leading-snug text-slate-900" title={node.name}>
          {node.name}
        </div>
        <div className="mt-1 flex items-center gap-2 text-[10px] text-slate-500">
          <span className="h-1 w-16 shrink-0 overflow-hidden rounded-full bg-slate-100">
            <span className="block h-full bg-slate-400" style={{ width: `${Math.min(participacion, 100)}%` }} />
          </span>
          <span className="tabular-nums">{formatPercent(participacion)} del total</span>
          {hijos > 0 && <span>· {hijos} subniveles</span>}
          {isEmergencyNode(node) && <span className="font-semibold text-rose-700">· Saldo negativo</span>}
        </div>
      </td>
      <td className="px-2 py-2.5 text-right font-semibold tabular-nums text-slate-900">
        <Money value={vigente} />
      </td>
      <td className="px-2 py-2.5 text-right tabular-nums text-slate-700">
        <Money value={ejecutado} />
      </td>
      <td className="hidden px-2 py-2.5 text-right tabular-nums text-slate-700 2xl:table-cell">
        <Money value={comprometido} />
      </td>
      <td className={`px-2 py-2.5 text-right tabular-nums ${saldo < 0 ? "font-semibold text-rose-700" : "text-slate-900"}`}>
        <Money value={saldo} />
      </td>
      <td className="px-2 py-2.5 pr-4 text-right">
        <span
          style={style}
          className="inline-block min-w-[64px] rounded-md border px-1.5 py-0.5 text-[11px] font-bold tabular-nums"
        >
          {formatPercent(disponible)}
        </span>
      </td>
    </tr>
  );
}

function SortButton({
  label,
  active,
  desc,
  alignRight = false,
  onClick,
}: {
  label: string;
  active: boolean;
  desc: boolean;
  alignRight?: boolean;
  onClick: () => void;
}) {
  return (
    <button data-shortcut="409" data-shortcut-label="Ordenar desglose presupuestario"
      type="button"
      onClick={onClick}
      aria-label={`Ordenar por ${label.toLowerCase()}`}
      className={[
        "inline-flex items-center gap-1 uppercase tracking-[0.1em] transition hover:text-[#006b55]",
        alignRight ? "justify-end" : "",
        active ? "text-[#006b55]" : "",
      ].join(" ")}
    >
      {label}
      <span aria-hidden="true" className={active ? "opacity-100" : "opacity-0"}>
        {desc ? "↓" : "↑"}
      </span>
    </button>
  );
}

/** Monto compacto en pantallas medianas y completo en pantallas anchas. */
function Money({ value }: { value: number }) {
  return (
    <span title={formatMoney(value)}>
      <span className="2xl:hidden">{formatCompactMoney(value)}</span>
      <span className="hidden 2xl:inline">{formatMoney(value)}</span>
    </span>
  );
}
