import type { CSSProperties } from "react";

export type BudgetNodeData = {
  id: string;
  name: string;
  level: string;
  meta?: {
    codigo_presupuestario?: string | null;
    programa_id?: string | number | null;
    sub_programa_id?: string | number | null;
    proyecto_id?: string | number | null;
    actividad_id?: string | number | null;
    obra_id?: string | number | null;
    contexto_cxp?: string | null;
    fuente?: string | number | null;
    tipo_inversion?: string | number | null;
    objeto?: string | number | null;
    descripcion_objeto?: string | null;
    ejercicio_fiscal?: string | number | null;
  };
  kpis?: {
    presupuesto_inicial?: number;
    ampliacion?: number;
    disminucion?: number;
    vigente?: number;
    ejecutado?: number;
    comprometido?: number;
  };
  children?: Map<string, BudgetNodeData>;
  expandedBySearch?: boolean;
  matchedBySearch?: boolean;
  expandedByEmergency?: boolean;
};

export function formatMoney(value: number) {
  return Number(value ?? 0).toLocaleString("es-HN", {
    style: "currency",
    currency: "HNL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatCompactMoney(value: number) {
  return `L ${Number(value ?? 0).toLocaleString("es-HN", {
    notation: "compact",
    maximumFractionDigits: 1,
  })}`;
}

export function formatPercent(value: number | null) {
  if (value === null) return "N/D";

  return `${value.toLocaleString("es-HN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}%`;
}

function getNodeSortKey(node: BudgetNodeData) {
  return String(node.meta?.codigo_presupuestario ?? node.id ?? node.name ?? "");
}

export function sortBudgetNodes(nodes: BudgetNodeData[]) {
  return [...nodes].sort((a, b) =>
    getNodeSortKey(a).localeCompare(getNodeSortKey(b), "es-HN", {
      numeric: true,
      sensitivity: "base",
    })
  );
}

export function getFinancials(node: BudgetNodeData) {
  const vigente = Number(node.kpis?.vigente ?? 0);
  const ejecutado = Number(node.kpis?.ejecutado ?? 0);
  const comprometido = Number(node.kpis?.comprometido ?? 0);
  const saldo = vigente - ejecutado - comprometido;

  return {
    vigente,
    ejecutado,
    comprometido,
    saldo,
  };
}

export function getPorcentajeDisponible({
  saldo,
  vigente,
}: {
  saldo: number;
  vigente: number;
}) {
  if (!vigente || vigente <= 0) return null;

  return (saldo / vigente) * 100;
}

export function isEmergencyNode(node: BudgetNodeData) {
  const { saldo } = getFinancials(node);
  const isCodigo = node.level === "codigo";

  if (!isCodigo) return false;

  return saldo < 0;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function mixColor(
  colorA: [number, number, number],
  colorB: [number, number, number],
  weight: number
) {
  const w = clamp(weight, 0, 1);

  const r = Math.round(colorA[0] + (colorB[0] - colorA[0]) * w);
  const g = Math.round(colorA[1] + (colorB[1] - colorA[1]) * w);
  const b = Math.round(colorA[2] + (colorB[2] - colorA[2]) * w);

  return `rgb(${r}, ${g}, ${b})`;
}

function rgbToRgba(rgb: string, alpha: number) {
  return rgb.replace("rgb", "rgba").replace(")", `, ${alpha})`);
}

export function getDisponibleStyle(porcentaje: number | null): CSSProperties {
  if (porcentaje === null) {
    return {
      backgroundColor: "rgba(148, 163, 184, 0.14)",
      borderColor: "rgba(148, 163, 184, 0.45)",
      color: "rgb(71, 85, 105)",
    };
  }

  if (porcentaje < 0) {
    return {
      backgroundColor: "rgba(225, 29, 72, 0.14)",
      borderColor: "rgba(225, 29, 72, 0.55)",
      color: "rgb(159, 18, 57)",
    };
  }

  const normalized = clamp(porcentaje, 0, 100) / 100;

  const red: [number, number, number] = [225, 29, 72];
  const green: [number, number, number] = [0, 190, 135];

  const color = mixColor(red, green, normalized);

  return {
    backgroundColor: rgbToRgba(color, 0.14),
    borderColor: rgbToRgba(color, 0.55),
    color,
  };
}

export const LEVEL_LABELS: Record<string, string> = {
  total: "Total",
  programa: "Programa",
  subprograma: "Subprograma",
  proyecto: "Proyecto",
  actividad: "Actividad",
  obra: "Obra",
  codigo: "C?digo presupuestario",
};
