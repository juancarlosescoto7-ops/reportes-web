import {
  construirUrlVerificacion,
  formatearFechaPermiso,
  normalizarUrlBase,
  PLANTILLA_PERMISO_OPERACION,
  type ConfigPermisosOperacion,
  type PermisoOperacion,
} from "@/modules/permisos-operacion/domain/permisos-operacion";
import type { ContenidoPermisoImpreso } from "@/modules/permisos-operacion/domain/permiso-operacion-pdf";

export type ModoImpresion = "imprimir" | "vista-previa";

export function urlBaseVerificacion(config: ConfigPermisosOperacion | null): string {
  return normalizarUrlBase(config?.url_base_verificacion) || window.location.origin;
}

export function contenidoImpreso(
  permiso: Pick<
    PermisoOperacion,
    | "numero_formateado"
    | "nombre_negocio"
    | "propietario"
    | "ubicacion"
    | "clase_negocio"
    | "actividad_principal"
    | "rtn_rtm"
    | "fecha_expedicion"
    | "codigo_verificacion"
  >,
  urlBase: string
): ContenidoPermisoImpreso {
  return {
    numero: permiso.numero_formateado,
    nombreNegocio: permiso.nombre_negocio,
    propietario: permiso.propietario,
    ubicacion: permiso.ubicacion,
    claseNegocio: permiso.clase_negocio,
    actividadPrincipal: permiso.actividad_principal,
    rtnRtm: permiso.rtn_rtm,
    fechaExpedicion: formatearFechaPermiso(permiso.fecha_expedicion),
    urlVerificacion: construirUrlVerificacion(urlBase, permiso.codigo_verificacion),
  };
}

/**
 * Abre la pestaña de inmediato (dentro del clic) para que el navegador no la
 * bloquee; el PDF se carga cuando termina de generarse.
 */
export function abrirPestanaImpresion(): Window | null {
  const ventana = window.open("", "_blank");
  if (ventana) {
    ventana.document.title = "Preparando permiso…";
    ventana.document.body.style.fontFamily = "system-ui, sans-serif";
    ventana.document.body.textContent = "Preparando el permiso de operación…";
  }
  return ventana;
}

export async function mostrarPermisosPdf(
  ventana: Window | null,
  permisos: ContenidoPermisoImpreso[],
  config: ConfigPermisosOperacion,
  modo: ModoImpresion
): Promise<void> {
  try {
    const { generarPermisosOperacionPdf } = await import(
      "@/modules/permisos-operacion/domain/permiso-operacion-pdf"
    );
    let plantilla: ArrayBuffer | undefined;
    if (modo === "vista-previa") {
      const respuesta = await fetch(PLANTILLA_PERMISO_OPERACION);
      if (!respuesta.ok) throw new Error("No se pudo cargar el diseño del permiso.");
      plantilla = await respuesta.arrayBuffer();
    }

    const bytes = await generarPermisosOperacionPdf(permisos, {
      // La vista previa muestra la posición ideal, sin la calibración de la impresora.
      ajusteHorizontalMm: modo === "imprimir" ? config.ajuste_horizontal_mm : 0,
      ajusteVerticalMm: modo === "imprimir" ? config.ajuste_vertical_mm : 0,
      plantilla,
    });
    const url = URL.createObjectURL(
      new Blob([new Uint8Array(bytes)], { type: "application/pdf" })
    );

    if (ventana && !ventana.closed) ventana.location.href = url;
    else window.open(url, "_blank");

    setTimeout(() => URL.revokeObjectURL(url), 10 * 60_000);
  } catch (error) {
    ventana?.close();
    throw error;
  }
}
