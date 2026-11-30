import type { NodoPresentacion } from "@/modules/presupuesto/domain/presentacion-borrador";
import type { CodigoBorrador } from "@/modules/presupuesto/services/borradorPresupuesto";

export type DistribucionFuente = {
  fuente: string; nombre: string;
  /** Ingreso de la fuente; null si la proyección está pendiente. */
  ingreso: number | null;
  /** Gastos de funcionamiento (con sus programas) y programas de inversión (con sus subprogramas). */
  programas: NodoPresentacion[];
};

const sumar = (valores: number[]) => valores.reduce((total, valor) => total + Math.round(valor * 100), 0) / 100;
const renglones = (nodo: NodoPresentacion): NodoPresentacion[] => nodo.nivel === "renglon" ? [nodo] : nodo.hijos.flatMap(renglones);

// Los programas 1 al 6 son de funcionamiento: se muestran juntos en una sola fila.
function agruparFuncionamiento(programas: NodoPresentacion[], fuente: string): NodoPresentacion[] {
  const esFuncionamiento = ({ codigo }: NodoPresentacion) => Number(codigo) >= 1 && Number(codigo) <= 6;
  const hijos = programas.filter(esFuncionamiento);
  if (!hijos.length) return programas;
  const grupo: NodoPresentacion = { id: `${fuente}/funcionamiento`, codigo: "", nombre: "Gastos de funcionamiento", monto: sumar(hijos.map((programa) => programa.monto ?? 0)), hijos, nivel: "programa" };
  return [grupo, ...programas.filter((programa) => !esFuncionamiento(programa))];
}

/** Cuánto ingresa por cada fuente y cómo se reparte en programas y subprogramas. `primera` encabeza la lista. */
export function distribuirFondos(ingresos: NodoPresentacion[], gastos: NodoPresentacion[], codigos: Pick<CodigoBorrador, "id" | "fuente">[], primera: string): DistribucionFuente[] {
  const fuenteDe = new Map(codigos.map((codigo) => [codigo.id, codigo.fuente]));
  const montoDe = (nodo: NodoPresentacion, fuente: string) => sumar(renglones(nodo).filter((renglon) => fuenteDe.get(renglon.id) === fuente).map((renglon) => renglon.monto ?? 0));
  const copiar = (nodo: NodoPresentacion, fuente: string, hijos: NodoPresentacion[]): NodoPresentacion => ({ ...nodo, id: `${fuente}/${nodo.id}`, monto: montoDe(nodo, fuente), hijos });

  // Una fuente con gasto pero sin ingreso registrado también se muestra.
  const nombres = new Map(ingresos.map((nodo) => [nodo.codigo, nodo]));
  const fuentes = [...new Set([...ingresos.map((nodo) => nodo.codigo), ...gastos.flatMap(renglones).map((renglon) => fuenteDe.get(renglon.id) ?? "").filter(Boolean)])];
  return fuentes.map((fuente): DistribucionFuente => ({
    fuente, nombre: nombres.get(fuente)?.nombre ?? `Fuente ${fuente}`, ingreso: nombres.get(fuente)?.monto ?? null,
    programas: agruparFuncionamiento(gastos.map((programa) => copiar(programa, fuente, programa.hijos
      .filter((hijo) => hijo.nivel === "subprograma")
      .map((sub) => copiar(sub, fuente, []))
      .filter((sub) => sub.monto))).filter((programa) => programa.monto), fuente),
  })).filter((item) => item.ingreso || item.programas.length)
    .sort((a, b) => Number(b.fuente === primera) - Number(a.fuente === primera));
}
