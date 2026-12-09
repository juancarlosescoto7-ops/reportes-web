import { ejecutarRPC } from "@/shared/infrastructure/supabase";
import type {
  ConfigPermisosOperacion,
  DatosPermisoOperacion,
  PermisoOperacion,
} from "@/modules/permisos-operacion/domain/permisos-operacion";

const opciones = { lanzarError: true } as const;

function primero<T>(filas: T[] | T | null): T {
  const fila = Array.isArray(filas) ? filas[0] : filas;
  if (!fila) throw new Error("Supabase no devolvió el registro esperado.");
  return fila;
}

/** Quita el prefijo técnico "Error en RPC x: 400 - " para mostrar el motivo. */
export function mensajeErrorPermisos(error: unknown): string {
  const texto = error instanceof Error ? error.message : String(error ?? "");
  return texto.replace(/^Error en RPC [^:]+: \d+ - /, "") || "Ocurrió un error inesperado.";
}

function normalizarConfig(fila: ConfigPermisosOperacion): ConfigPermisosOperacion {
  return {
    ...fila,
    digitos: Number(fila.digitos),
    siguiente_numero: Number(fila.siguiente_numero),
    anio_vigencia: Number(fila.anio_vigencia),
    ajuste_horizontal_mm: Number(fila.ajuste_horizontal_mm),
    ajuste_vertical_mm: Number(fila.ajuste_vertical_mm),
  };
}

export async function listarPermisosOperacion(): Promise<PermisoOperacion[]> {
  return ejecutarRPC<PermisoOperacion[]>("listar_permisos_operacion", {}, opciones);
}

export async function obtenerConfigPermisosOperacion(): Promise<ConfigPermisosOperacion> {
  const filas = await ejecutarRPC<ConfigPermisosOperacion[]>(
    "obtener_config_permisos_operacion",
    {},
    opciones
  );
  return normalizarConfig(primero(filas));
}

export async function guardarConfigPermisosOperacion(
  config: ConfigPermisosOperacion
): Promise<ConfigPermisosOperacion> {
  const filas = await ejecutarRPC<ConfigPermisosOperacion[]>(
    "guardar_config_permisos_operacion",
    { p_config: config },
    opciones
  );
  return normalizarConfig(primero(filas));
}

export async function emitirPermisoOperacion(
  datos: DatosPermisoOperacion
): Promise<PermisoOperacion> {
  const filas = await ejecutarRPC<PermisoOperacion[]>(
    "emitir_permiso_operacion",
    { p_datos: datos },
    opciones
  );
  return primero(filas);
}

export async function actualizarPermisoOperacion(
  id: string,
  datos: DatosPermisoOperacion
): Promise<PermisoOperacion> {
  const filas = await ejecutarRPC<PermisoOperacion[]>(
    "actualizar_permiso_operacion",
    { p_id: id, p_datos: datos },
    opciones
  );
  return primero(filas);
}

export async function anularPermisoOperacion(
  id: string,
  motivo: string
): Promise<PermisoOperacion> {
  const filas = await ejecutarRPC<PermisoOperacion[]>(
    "anular_permiso_operacion",
    { p_id: id, p_motivo: motivo },
    opciones
  );
  return primero(filas);
}

export async function registrarImpresionPermisoOperacion(
  id: string
): Promise<PermisoOperacion> {
  const filas = await ejecutarRPC<PermisoOperacion[]>(
    "registrar_impresion_permiso_operacion",
    { p_id: id },
    opciones
  );
  return primero(filas);
}
