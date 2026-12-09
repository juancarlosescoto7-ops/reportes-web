export const PERMISO_EMITIR_PERMISOS_OPERACION = "EMITIR_PERMISOS_OPERACION" as const;
export const ROLES_CON_ACCESO_PERMISOS_OPERACION = ["TRIBUTACION", "ADMIN"] as const;
export const RUTA_PERMISOS_OPERACION = "/tributacion/permisos-operacion";
export const RUTA_VERIFICACION_PERMISO = "/verificar-permiso";
export const PLANTILLA_PERMISO_OPERACION = "/plantillas/permiso-operacion-2027.pdf";

export type EstadoRegistroPermiso = "EMITIDO" | "ANULADO";
export type EstadoVigenciaPermiso = "VIGENTE" | "VENCIDO" | "ANULADO";

export type DatosPermisoOperacion = {
  nombre_negocio: string;
  propietario: string;
  ubicacion: string;
  clase_negocio: string;
  actividad_principal: string;
  rtn_rtm: string;
  fecha_expedicion: string;
};

export type PermisoOperacion = DatosPermisoOperacion & {
  id: string;
  numero: number;
  numero_formateado: string;
  anio_vigencia: number;
  codigo_verificacion: string;
  fecha_vencimiento: string;
  estado: EstadoRegistroPermiso;
  motivo_anulacion: string | null;
  anulado_en: string | null;
  impresiones: number;
  ultima_impresion: string | null;
  emitido_por_nombre: string | null;
  creado_en: string;
};

export type ConfigPermisosOperacion = {
  prefijo: string;
  digitos: number;
  siguiente_numero: number;
  anio_vigencia: number;
  fecha_vencimiento: string;
  url_base_verificacion: string | null;
  ajuste_horizontal_mm: number;
  ajuste_vertical_mm: number;
};

export type PermisoVerificado = {
  numero_formateado: string;
  anio_vigencia: number;
  nombre_negocio: string;
  propietario: string;
  ubicacion: string;
  clase_negocio: string;
  actividad_principal: string;
  rtn_rtm: string;
  fecha_expedicion: string;
  fecha_vencimiento: string;
  estado: EstadoVigenciaPermiso;
  anulado_en: string | null;
};

export const CAMPOS_PERMISO_OPERACION: {
  campo: Exclude<keyof DatosPermisoOperacion, "fecha_expedicion">;
  etiqueta: string;
  maximo: number;
}[] = [
  { campo: "nombre_negocio", etiqueta: "Nombre de negocio", maximo: 120 },
  { campo: "propietario", etiqueta: "Propietario", maximo: 120 },
  { campo: "ubicacion", etiqueta: "Ubicación", maximo: 240 },
  { campo: "clase_negocio", etiqueta: "Clase de negocio", maximo: 60 },
  { campo: "actividad_principal", etiqueta: "Actividad principal", maximo: 80 },
  { campo: "rtn_rtm", etiqueta: "RTN/RTM", maximo: 40 },
];

export function puedeGestionarPermisosOperacion(
  permisos: readonly string[] | null | undefined,
  rolCodigo: string | null | undefined
): boolean {
  return Boolean(
    permisos?.includes(PERMISO_EMITIR_PERMISOS_OPERACION) ||
      ROLES_CON_ACCESO_PERMISOS_OPERACION.some((rol) => rol === rolCodigo)
  );
}

export function limpiarTextoPermiso(valor: string | null | undefined): string {
  return String(valor ?? "").replace(/\s+/g, " ").trim();
}

/** Devuelve un mensaje por campo inválido; vacío si los datos son válidos. */
export function validarDatosPermiso(
  datos: DatosPermisoOperacion
): Partial<Record<keyof DatosPermisoOperacion, string>> {
  const errores: Partial<Record<keyof DatosPermisoOperacion, string>> = {};

  for (const { campo, etiqueta, maximo } of CAMPOS_PERMISO_OPERACION) {
    const valor = limpiarTextoPermiso(datos[campo]);
    if (!valor) errores[campo] = `${etiqueta} es obligatorio.`;
    else if (valor.length > maximo) {
      errores[campo] = `${etiqueta} no puede exceder ${maximo} caracteres.`;
    }
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(datos.fecha_expedicion)) {
    errores.fecha_expedicion = "Indique la fecha de expedición.";
  }

  return errores;
}

export function formatearNumeroPermiso(
  prefijo: string,
  digitos: number,
  numero: number
): string {
  return `${prefijo ?? ""}${String(numero).padStart(Math.max(1, digitos), "0")}`;
}

const MESES = [
  "ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO",
  "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE",
];

/** "2026-12-08" -> "8 DE DICIEMBRE 2026", con el mismo estilo del vencimiento impreso. */
export function formatearFechaPermiso(fechaIso: string): string {
  const coincidencia = /^(\d{4})-(\d{2})-(\d{2})/.exec(fechaIso ?? "");
  if (!coincidencia) return "";
  const [, anio, mes, dia] = coincidencia;
  const nombreMes = MESES[Number(mes) - 1];
  if (!nombreMes) return "";
  return `${Number(dia)} DE ${nombreMes} ${anio}`;
}

export function normalizarUrlBase(url: string | null | undefined): string {
  return String(url ?? "").trim().replace(/\/+$/, "");
}

export function construirUrlVerificacion(
  urlBase: string,
  codigoVerificacion: string
): string {
  return `${normalizarUrlBase(urlBase)}${RUTA_VERIFICACION_PERMISO}/${codigoVerificacion}`;
}

export function esUrlLocal(url: string): boolean {
  return /^https?:\/\/(localhost|127\.|0\.0\.0\.0|10\.|192\.168\.|\[::1\])/i.test(
    normalizarUrlBase(url)
  );
}

export function estadoVigenciaPermiso(
  permiso: Pick<PermisoOperacion, "estado" | "fecha_vencimiento">,
  hoyIso: string
): EstadoVigenciaPermiso {
  if (permiso.estado === "ANULADO") return "ANULADO";
  return hoyIso > permiso.fecha_vencimiento ? "VENCIDO" : "VIGENTE";
}

export function fechaLocalIso(fecha = new Date()): string {
  const anio = fecha.getFullYear();
  const mes = String(fecha.getMonth() + 1).padStart(2, "0");
  const dia = String(fecha.getDate()).padStart(2, "0");
  return `${anio}-${mes}-${dia}`;
}

export function datosVaciosPermiso(hoyIso: string): DatosPermisoOperacion {
  return {
    nombre_negocio: "",
    propietario: "",
    ubicacion: "",
    clase_negocio: "",
    actividad_principal: "",
    rtn_rtm: "",
    fecha_expedicion: hoyIso,
  };
}

export function coincideBusquedaPermiso(
  permiso: PermisoOperacion,
  busqueda: string
): boolean {
  const normalizar = (texto: string) =>
    texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const termino = normalizar(busqueda.trim());
  if (!termino) return true;
  return normalizar(
    [
      permiso.numero_formateado,
      String(permiso.numero),
      permiso.nombre_negocio,
      permiso.propietario,
      permiso.rtn_rtm,
      permiso.ubicacion,
      permiso.actividad_principal,
      permiso.clase_negocio,
    ].join(" ")
  ).includes(termino);
}
