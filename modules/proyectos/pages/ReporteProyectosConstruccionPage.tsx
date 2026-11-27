import { obtenerPresupuestoServidor } from "@/modules/presupuesto/services/presupuesto.server";
import ReporteProyectosConstruccion from "@/modules/proyectos/components/ReporteProyectosConstruccion";

const CAMPOS = [
  "codigo",
  "obra_id",
  "obra",
  "obra_nombre",
  "nombre_obra",
  "actividad_id",
  "actividad",
  "actividad_nombre",
  "nombre_actividad",
  "proyecto_id",
  "proyecto",
  "proyecto_nombre",
  "nombre_proyecto",
  "objeto",
  "descripcion_objeto",
  "fuente",
  "nombre_fuente",
  "fuente_nombre",
  "descripcion_fuente",
  "presupuesto_vigente",
  "vigente",
  "ejecutado",
  "monto_ejecutado",
] as const;

function mesAnterior() {
  const hoy = new Date();
  const fecha = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1);
  return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, "0")}`;
}

function ultimoDiaDelMes(mes: string) {
  const [anio, numeroMes] = mes.split("-").map(Number);
  const ultimo = new Date(anio, numeroMes, 0).getDate();
  return `${mes}-${String(ultimo).padStart(2, "0")}`;
}

export default async function ReporteProyectosConstruccionPage({
  searchParams,
}: {
  searchParams: Promise<{ hasta?: string | string[] }>;
}) {
  const params = await searchParams;
  const hastaParam = Array.isArray(params.hasta) ? params.hasta[0] : params.hasta;
  const mes = /^\d{4}-(0[1-9]|1[0-2])$/.test(hastaParam ?? "")
    ? (hastaParam as string)
    : mesAnterior();
  const fechaHasta = ultimoDiaDelMes(mes);

  const data = await obtenerPresupuestoServidor({ fechaHasta });
  const filas = data.map((fila) =>
    Object.fromEntries(
      CAMPOS.filter((campo) => fila[campo] !== undefined && fila[campo] !== null).map(
        (campo) => [campo, fila[campo]]
      )
    )
  );

  return (
    <ReporteProyectosConstruccion
      key={mes}
      filas={filas}
      mes={mes}
      fechaHasta={fechaHasta}
    />
  );
}
