import type {
  CompromisoPendiente,
  Recomendacion,
  Renglon2026,
} from "@/modules/presupuesto/domain/recomendaciones-borrador";

export type FuentesRecomendacion = {
  generadoEn: string;
  ejercicioBase: number;
  borradorId: string;
  renglones: Renglon2026[];
  compromisos: CompromisoPendiente[];
  advertencias: string[];
};

export type ResultadoAprobacion = { codigo: string; ok: boolean; error?: string };

const endpoint = "/api/borrador-presupuesto/recomendaciones";

async function parse<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data && typeof data === "object" && "error" in data ? String(data.error) : "No se pudo completar la operación.");
  }
  return data as T;
}

export async function obtenerFuentesRecomendacion(anio: number) {
  return parse<FuentesRecomendacion>(await fetch(`${endpoint}?anio=${anio}`, { cache: "no-store" }));
}

// Registra en el borrador cada sugerencia con su monto sugerido.
export async function aprobarRecomendaciones(borradorId: string, recs: Recomendacion[]) {
  const resultados: ResultadoAprobacion[] = [];
  for (let indice = 0; indice < recs.length; indice += 400) {
    const items = recs.slice(indice, indice + 400).map((rec) => ({
      codigo: rec.codigo,
      ruta: rec.renglon.ruta,
      objeto: rec.renglon.objeto,
      fuente: rec.renglon.fuente,
      tipo: rec.renglon.tipo,
      monto: rec.sugerido,
    }));
    const data = await parse<{ resultados: ResultadoAprobacion[] }>(await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accion: "aprobar", borradorId, items }),
    }));
    resultados.push(...data.resultados);
  }
  return resultados;
}
