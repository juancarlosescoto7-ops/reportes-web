import type { PermisoVerificado } from "@/modules/permisos-operacion/domain/permisos-operacion";

export type ResultadoVerificacion =
  | { tipo: "encontrado"; permiso: PermisoVerificado }
  | { tipo: "no-encontrado" }
  | { tipo: "error" };

/** Consulta pública (rol anónimo): solo devuelve lo impreso en el permiso. */
export async function verificarPermisoOperacion(codigo: string): Promise<ResultadoVerificacion> {
  if (!/^[0-9a-f]{20}$/i.test(codigo)) return { tipo: "no-encontrado" };

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_KEY;
  if (!supabaseUrl || !supabaseKey) return { tipo: "error" };

  try {
    const respuesta = await fetch(`${supabaseUrl}/rest/v1/rpc/verificar_permiso_operacion`, {
      method: "POST",
      headers: {
        apikey: supabaseKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_codigo: codigo }),
      cache: "no-store",
    });
    if (!respuesta.ok) return { tipo: "error" };
    const filas = (await respuesta.json()) as PermisoVerificado[];
    return filas[0] ? { tipo: "encontrado", permiso: filas[0] } : { tipo: "no-encontrado" };
  } catch {
    return { tipo: "error" };
  }
}
