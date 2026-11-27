// Ejecuciones presupuestarias de una orden de pago, cada una con su
// estructura completa (Programa > Subprograma > Proyecto > Actividad > Obra).
// Cada ejecución se presenta como un bloque independiente; las que comparten
// estructura y código presupuestario se suman en una sola.

export const NIVELES_ESTRUCTURA = ["programa", "subprograma", "proyecto", "actividad", "obra"] as const;

export type NivelEstructura = (typeof NIVELES_ESTRUCTURA)[number];

export type NivelPartida = { codigo?: string | null; nombre?: string | null };

export type PartidaEjecutadaOrden = {
  codigoPresupuestario: string;
  niveles: Partial<Record<NivelEstructura, NivelPartida>>;
  objeto: string;
  descripcionObjeto: string;
  monto: number | string | null;
};

export type NivelEjecucion = {
  nivel: NivelEstructura;
  codigo: string;
  /** Códigos de la ruta desde el programa hasta este nivel, p. ej. "11-01-001". */
  codigoRuta: string;
  nombre: string;
};

export type EjecucionOrden = {
  /** Estable entre aperturas del editor: sirve para recordar ediciones. */
  id: string;
  /** Solo los niveles que la ejecución tiene registrados. */
  niveles: NivelEjecucion[];
  codigoPresupuestario: string;
  objeto: string;
  descripcion: string;
  monto: number;
};

/** Partes del documento que el usuario puede quitar antes de imprimir. */
export type SeccionesResumenRenglones = {
  descripcion: boolean;
  beneficiarios: boolean;
  codigos: boolean;
  conciliacion: boolean;
  firma: boolean;
};

export type OpcionesResumenRenglones = {
  /** Niveles visibles en las ejecuciones que no tienen una selección propia. */
  niveles: NivelEstructura[];
  secciones: SeccionesResumenRenglones;
};

export const OPCIONES_RESUMEN_PREDETERMINADAS: OpcionesResumenRenglones = {
  niveles: [...NIVELES_ESTRUCTURA],
  secciones: {
    descripcion: true,
    beneficiarios: true,
    codigos: true,
    conciliacion: true,
    firma: true,
  },
};

/** Conserva solo niveles conocidos, sin repetir y en el orden de la estructura. */
export function normalizarNiveles(valor: unknown): NivelEstructura[] | null {
  if (!Array.isArray(valor)) return null;
  const elegidos = new Set(valor);
  return NIVELES_ESTRUCTURA.filter((nivel) => elegidos.has(nivel));
}

/** Recupera opciones guardadas, ignorando valores desconocidos o dañados. */
export function normalizarOpcionesResumen(valor: unknown): OpcionesResumenRenglones {
  const base = OPCIONES_RESUMEN_PREDETERMINADAS;
  const guardado = valor && typeof valor === "object" ? (valor as Record<string, unknown>) : {};
  const secciones =
    guardado.secciones && typeof guardado.secciones === "object"
      ? (guardado.secciones as Record<string, unknown>)
      : {};

  return {
    niveles: normalizarNiveles(guardado.niveles) ?? [...base.niveles],
    secciones: Object.fromEntries(
      Object.entries(base.secciones).map(([clave, predeterminado]) => [
        clave,
        typeof secciones[clave] === "boolean" ? secciones[clave] : predeterminado,
      ])
    ) as SeccionesResumenRenglones,
  };
}

function texto(valor: unknown) {
  return String(valor ?? "").replace(/\s+/g, " ").trim();
}

function llave(valor: string) {
  return valor.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("es-HN");
}

function centavos(valor: PartidaEjecutadaOrden["monto"]) {
  const monto = Number(valor ?? 0);
  if (!Number.isFinite(monto)) throw new Error("Una ejecución presupuestaria tiene un monto inválido.");
  return Math.round(monto * 100);
}

function compararTexto(a: string, b: string) {
  return a.localeCompare(b, "es-HN", { numeric: true, sensitivity: "base" });
}

/**
 * Agrupa las partidas de la orden en ejecuciones: se suman las que comparten
 * la misma estructura y el mismo código presupuestario. Las que suman cero se
 * omiten. El orden sigue al código presupuestario.
 */
export function construirEjecucionesOrden(partidas: PartidaEjecutadaOrden[]): EjecucionOrden[] {
  const acumuladas = new Map<string, Omit<EjecucionOrden, "monto"> & { centavos: number }>();

  for (const partida of partidas) {
    const niveles: NivelEjecucion[] = [];
    const codigos: string[] = [];
    for (const nivel of NIVELES_ESTRUCTURA) {
      const codigo = texto(partida.niveles[nivel]?.codigo);
      const nombre = texto(partida.niveles[nivel]?.nombre);
      if (!codigo && !nombre) continue;
      if (codigo) codigos.push(codigo);
      // Si la fila solo trae el código, no se repite como nombre.
      niveles.push({ nivel, codigo, codigoRuta: codigos.join("-"), nombre: nombre !== codigo ? nombre : "" });
    }

    const codigoPresupuestario = texto(partida.codigoPresupuestario);
    const objeto = texto(partida.objeto);
    const descripcion = texto(partida.descripcionObjeto) || (objeto ? "" : "Renglón sin identificar");
    const ruta = niveles.map((n) => n.codigo || n.nombre).join("/");
    const id = `ejecucion::${llave(ruta)}::${llave(codigoPresupuestario || `${objeto} ${descripcion}`)}`;

    const existente = acumuladas.get(id);
    if (existente) {
      existente.centavos += centavos(partida.monto);
      // Completa nombres que una fila trae y otra no.
      existente.niveles.forEach((n, i) => { if (!n.nombre && niveles[i]?.nombre) n.nombre = niveles[i].nombre; });
    } else {
      acumuladas.set(id, { id, niveles, codigoPresupuestario, objeto, descripcion, centavos: centavos(partida.monto) });
    }
  }

  return Array.from(acumuladas.values())
    .filter((ejecucion) => ejecucion.centavos !== 0)
    .sort((a, b) =>
      compararTexto(a.codigoPresupuestario, b.codigoPresupuestario) ||
      compararTexto(a.niveles.map((n) => n.codigoRuta).join(" "), b.niveles.map((n) => n.codigoRuta).join(" ")) ||
      compararTexto(a.objeto, b.objeto)
    )
    .map(({ centavos: monto, ...ejecucion }) => ({ ...ejecucion, monto: monto / 100 }));
}
