// Documento del resumen de ejecuciones tal como se imprime, con las ediciones
// del usuario aplicadas. Cada ejecución es independiente: tiene sus propios
// niveles visibles, textos y monto. Los cambios afectan solo al documento
// impreso, no a la ejecución registrada.

import type {
  EjecucionOrden,
  NivelEstructura,
  SeccionesResumenRenglones,
} from "./resumen-renglones-orden";

export type IdCampoDocumento = "fecha" | "descripcion" | "beneficiarios" | "monto";

export type CampoDocumento = {
  id: IdCampoDocumento;
  etiqueta: string;
  valor: string;
  destacado: boolean;
};

export type NivelDocumento = {
  nivel: NivelEstructura;
  etiqueta: string;
  codigo: string;
  nombre: string;
};

export type EjecucionDocumento = {
  id: string;
  /** Niveles que se imprimen en esta ejecución, ya editados. */
  niveles: NivelDocumento[];
  /** Niveles que la ejecución tiene registrados y pueden mostrarse. */
  nivelesDisponibles: NivelEstructura[];
  /** true si el usuario eligió niveles propios para esta ejecución. */
  nivelesPropios: boolean;
  codigo: string;
  objeto: string;
  descripcion: string;
  monto: number;
};

/** Datos de partida del documento, antes de las ediciones del usuario. */
export type BaseDocumentoResumen = {
  noOrden: string;
  encabezado: string;
  titulo: string;
  campos: CampoDocumento[];
  ejecuciones: EjecucionOrden[];
  montoEgreso: number;
  firmante: string;
  cargo: string;
  pie: string;
  fechaEmision: string;
};

export type DocumentoResumenEditable = Omit<BaseDocumentoResumen, "ejecuciones"> & {
  ejecuciones: EjecucionDocumento[];
  observacion: string;
  secciones: SeccionesResumenRenglones;
  totalEjecutado: number;
};

export type EdicionesDocumento = {
  /** Clave `${id}.${campo}` → texto que reemplaza al original. */
  textos: Record<string, string>;
  /** Monto que reemplaza al de cada ejecución (id → monto). */
  montos: Record<string, number>;
  /** Niveles visibles elegidos para una ejecución concreta (id → niveles). */
  niveles: Record<string, NivelEstructura[]>;
  /** Ejecuciones quitadas del documento. */
  eliminados: string[];
  observacion: string;
};

export const ETIQUETA_NIVEL: Record<NivelEstructura, string> = {
  programa: "Programa",
  subprograma: "Subprograma",
  proyecto: "Proyecto",
  actividad: "Actividad",
  obra: "Obra",
};

// Copia de NIVELES_ESTRUCTURA: los módulos de dominio solo se importan tipos
// entre sí para poder probarse directamente con `node --test`.
const NIVELES: NivelEstructura[] = ["programa", "subprograma", "proyecto", "actividad", "obra"];

export function sinEdiciones(): EdicionesDocumento {
  return { textos: {}, montos: {}, niveles: {}, eliminados: [], observacion: "" };
}

export const claveTexto = (id: string, campo: string) => `${id}.${campo}`;

/** Clave de texto de un nivel dentro de una ejecución. */
export const claveNivel = (id: string, nivel: NivelEstructura, campo: "codigo" | "etiqueta" | "nombre") =>
  claveTexto(`${id}/${nivel}`, campo);

export const formatearLempiras = (valor: number) =>
  `L ${valor.toLocaleString("es-HN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function aplicarEdiciones(
  base: BaseDocumentoResumen,
  ediciones: EdicionesDocumento,
  nivelesPredeterminados: readonly NivelEstructura[],
  secciones: SeccionesResumenRenglones
): DocumentoResumenEditable {
  const texto = (clave: string, original: string) => {
    const editado = ediciones.textos[clave];
    return typeof editado === "string" ? editado : original;
  };
  const eliminados = new Set(ediciones.eliminados);

  const ejecuciones = base.ejecuciones
    .filter((ejecucion) => !eliminados.has(ejecucion.id))
    .map((ejecucion): EjecucionDocumento => {
      const propios = ediciones.niveles[ejecucion.id];
      const visibles = new Set(propios ?? nivelesPredeterminados);
      const monto = ediciones.montos[ejecucion.id];
      return {
        id: ejecucion.id,
        niveles: ejecucion.niveles
          .filter((n) => visibles.has(n.nivel))
          .map((n) => ({
            nivel: n.nivel,
            etiqueta: texto(claveNivel(ejecucion.id, n.nivel, "etiqueta"), ETIQUETA_NIVEL[n.nivel]),
            codigo: texto(claveNivel(ejecucion.id, n.nivel, "codigo"), n.codigoRuta),
            nombre: texto(claveNivel(ejecucion.id, n.nivel, "nombre"), n.nombre),
          })),
        nivelesDisponibles: ejecucion.niveles.map((n) => n.nivel),
        nivelesPropios: Boolean(propios),
        codigo: texto(claveTexto(ejecucion.id, "codigo"), ejecucion.codigoPresupuestario),
        objeto: texto(claveTexto(ejecucion.id, "objeto"), ejecucion.objeto),
        descripcion: texto(claveTexto(ejecucion.id, "descripcion"), ejecucion.descripcion),
        monto: typeof monto === "number" ? monto : ejecucion.monto,
      };
    });

  return {
    ...base,
    encabezado: texto(claveTexto("documento", "encabezado"), base.encabezado),
    titulo: texto(claveTexto("documento", "titulo"), base.titulo),
    campos: base.campos.map((campo) => ({
      ...campo,
      etiqueta: texto(claveTexto(`campo-${campo.id}`, "etiqueta"), campo.etiqueta),
      valor: texto(claveTexto(`campo-${campo.id}`, "valor"), campo.valor),
    })),
    ejecuciones,
    totalEjecutado: ejecuciones.reduce((suma, e) => suma + Math.round(e.monto * 100), 0) / 100,
    observacion: ediciones.observacion,
    secciones,
    firmante: texto(claveTexto("documento", "firmante"), base.firmante),
    cargo: texto(claveTexto("documento", "cargo"), base.cargo),
    pie: texto(claveTexto("documento", "pie"), base.pie),
  };
}

/** Recupera ediciones guardadas, ignorando valores desconocidos o dañados. */
export function normalizarEdiciones(valor: unknown): EdicionesDocumento {
  if (!valor || typeof valor !== "object") return sinEdiciones();
  const { textos, montos, niveles, eliminados, observacion } = valor as Record<string, unknown>;
  const objeto = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? Object.entries(v) : []);

  return {
    textos: Object.fromEntries(objeto(textos).filter(([, v]) => typeof v === "string")) as Record<string, string>,
    montos: Object.fromEntries(
      objeto(montos).filter(([, v]) => typeof v === "number" && Number.isFinite(v))
    ) as Record<string, number>,
    niveles: Object.fromEntries(
      objeto(niveles)
        .filter(([, v]) => Array.isArray(v))
        .map(([id, v]) => [id, NIVELES.filter((nivel) => (v as unknown[]).includes(nivel))])
    ),
    eliminados: Array.isArray(eliminados) ? eliminados.filter((id): id is string => typeof id === "string") : [],
    observacion: typeof observacion === "string" ? observacion : "",
  };
}

export function contarEdiciones(ediciones: EdicionesDocumento) {
  return (
    Object.keys(ediciones.textos).length +
    Object.keys(ediciones.montos).length +
    Object.keys(ediciones.niveles).length +
    ediciones.eliminados.length +
    (ediciones.observacion.trim() ? 1 : 0)
  );
}

/** Convierte lo escrito por el usuario ("L 1,234.50", "1234.5") en un monto; null si no es válido. */
export function interpretarMonto(texto: string): number | null {
  const limpio = texto.replace(/[Ll\s,]/g, "");
  if (!/^-?(\d+(\.\d+)?|\.\d+)$/.test(limpio)) return null;
  const monto = Math.round(Number(limpio) * 100) / 100;
  return Number.isFinite(monto) ? monto : null;
}
