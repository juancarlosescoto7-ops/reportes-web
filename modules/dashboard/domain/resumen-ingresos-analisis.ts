// Condensa los depósitos en totales para el resumen financiero con IA.
// Se envían agregados (no las filas) para mantener el prompt acotado.

export type IngresoParaAnalisis = {
  monto?: number | string | null;
  tipo_ingreso?: string | null;
  cuenta?: string | null;
  fecha_deposito?: string | null;
  fecha_arqueo?: string | null;
  fecha?: string | null;
};

type Agrupado = { monto: number; depositos: number };

export type ResumenIngresosAnalisis = {
  seccion: "ingresos_recaudados";
  fecha_corte: string | null;
  cantidad_depositos: number;
  total_recaudado: number;
  fecha_primer_deposito: string | null;
  fecha_ultimo_deposito: string | null;
  por_tipo_ingreso: ({ tipo_ingreso: string } & Agrupado)[];
  por_cuenta: ({ cuenta: string } & Agrupado)[];
  por_mes: ({ mes: string } & Agrupado)[];
};

const MAXIMO_TIPOS = 15;
const MAXIMO_CUENTAS = 10;

function numero(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function redondear(value: number) {
  return Math.round(value * 100) / 100;
}

function fechaIso(item: IngresoParaAnalisis) {
  const texto = String(
    item.fecha_deposito ?? item.fecha_arqueo ?? item.fecha ?? ""
  ).trim();
  const soloFecha = texto.split("T")[0].split(" ")[0];
  const iso = soloFecha.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  }
  const local = soloFecha.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (local) {
    return `${local[3]}-${local[2].padStart(2, "0")}-${local[1].padStart(2, "0")}`;
  }
  return null;
}

function acumular(mapa: Map<string, Agrupado>, clave: string, monto: number) {
  const actual = mapa.get(clave) ?? { monto: 0, depositos: 0 };
  actual.monto += monto;
  actual.depositos += 1;
  mapa.set(clave, actual);
}

function ordenarPorMonto(mapa: Map<string, Agrupado>) {
  return Array.from(mapa.entries())
    .map(([clave, valor]) => ({
      clave,
      monto: redondear(valor.monto),
      depositos: valor.depositos,
    }))
    .sort((a, b) => b.monto - a.monto);
}

export function resumirIngresosParaAnalisis(
  ingresos: IngresoParaAnalisis[],
  fechaCorte: string | null = null
): ResumenIngresosAnalisis | null {
  if (ingresos.length === 0) return null;

  const porTipo = new Map<string, Agrupado>();
  const porCuenta = new Map<string, Agrupado>();
  const porMes = new Map<string, Agrupado>();
  let total = 0;
  let primera: string | null = null;
  let ultima: string | null = null;

  for (const item of ingresos) {
    const monto = numero(item.monto);
    total += monto;

    acumular(porTipo, item.tipo_ingreso?.trim() || "Sin tipo", monto);
    acumular(porCuenta, item.cuenta?.trim() || "Sin cuenta", monto);

    const fecha = fechaIso(item);
    acumular(porMes, fecha ? fecha.slice(0, 7) : "Sin fecha", monto);

    if (fecha) {
      if (!primera || fecha < primera) primera = fecha;
      if (!ultima || fecha > ultima) ultima = fecha;
    }
  }

  return {
    seccion: "ingresos_recaudados",
    fecha_corte: fechaCorte,
    cantidad_depositos: ingresos.length,
    total_recaudado: redondear(total),
    fecha_primer_deposito: primera,
    fecha_ultimo_deposito: ultima,
    por_tipo_ingreso: ordenarPorMonto(porTipo)
      .slice(0, MAXIMO_TIPOS)
      .map(({ clave, ...resto }) => ({ tipo_ingreso: clave, ...resto })),
    por_cuenta: ordenarPorMonto(porCuenta)
      .slice(0, MAXIMO_CUENTAS)
      .map(({ clave, ...resto }) => ({ cuenta: clave, ...resto })),
    por_mes: ordenarPorMonto(porMes)
      .map(({ clave, ...resto }) => ({ mes: clave, ...resto }))
      .sort((a, b) => a.mes.localeCompare(b.mes)),
  };
}
