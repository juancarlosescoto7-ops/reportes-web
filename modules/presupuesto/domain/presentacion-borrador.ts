import type { RegistroNivelBorrador, RespuestaBorrador } from "@/modules/presupuesto/services/borradorPresupuesto";

export const FUENTE_PROPIOS = "15-013-01";
export const FUENTE_TRANSFERENCIAS = "11-001-01";

export type NivelPresentacion = "programa" | "subprograma" | "proyecto" | "actividad" | "obra" | "renglon";

export type NodoPresentacion = {
  id: string;
  codigo: string;
  nombre: string;
  /** null: proyección todavía sin registrar. */
  monto: number | null;
  hijos: NodoPresentacion[];
  /** Solo en los gastos: determina el color con que se ilumina la fila. */
  nivel?: NivelPresentacion;
};

export function numeroPresupuesto(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const numero = Number(value);
  return Number.isFinite(numero) && numero >= 0 ? numero : null;
}

const ordenar = (a: { codigo: string }, b: { codigo: string }) => a.codigo.localeCompare(b.codigo, "es", { numeric: true });
// Los montos se suman en centavos para no arrastrar errores de coma flotante.
const sumar = (valores: (number | null)[]) => valores.some((valor) => valor === null) ? null : valores.reduce<number>((total, valor) => total + Math.round(valor! * 100), 0) / 100;
const sumarNodos = (nodos: NodoPresentacion[]) => sumar(nodos.map((nodo) => nodo.monto));
export const esRelleno = (nombre: string) => /^sin(?:[.…]+|\s+(?:programa|sub\s*programa|proyecto|actividad|obra))?$/i.test(nombre.trim());
export const nombreClaro = (nombre: string) => nombre.trim().replace(/^proyecto\s*[-–:]\s*/i, "");

// Tipos de ingreso según el prefijo del rubro SAFT. Gana el prefijo más largo.
const TIPOS_INGRESO: [prefijo: string, nombre: string][] = [
  ["111110", "Impuesto sobre bienes inmuebles"],
  ["111111", "Impuesto personal"],
  ["111112", "Impuesto a establecimientos industriales"],
  ["111113", "Impuesto a establecimientos comerciales"],
  ["111114", "Impuesto a establecimientos de servicios"],
  ["111116", "Impuesto de extracción y explotación de recursos"],
  ["111118", "Tasas por servicios municipales"],
  ["111119", "Permisos, licencias y otros derechos municipales"],
  ["111192", "Permisos, licencias y otros derechos municipales"],
  ["112120", "Multas"],
  ["112121", "Recargos"],
  ["112122", "Recuperación de impuestos y derechos"],
  ["112123", "Recuperación de servicios municipales"],
  ["11212207", "Impuesto selectivo a los servicios de telecomunicaciones"],
  ["112125", "Alquileres"],
  ["112126", "Intereses"],
  ["22222", "Dominios plenos, lotes y constancias"],
  ["22727", "Donaciones"],
];

function tipoIngreso(codigo: string) {
  return TIPOS_INGRESO.filter(([prefijo]) => codigo.startsWith(prefijo)).sort((a, b) => b[0].length - a[0].length)[0]?.[1] ?? "Otros ingresos";
}

function construirIngresos(data: RespuestaBorrador): NodoPresentacion[] {
  const nombres = new Map(data.rubrosIngresos.map((rubro) => [rubro.codigo, rubro.descripcion]));
  const tipos = new Map<string, NodoPresentacion>();
  const rubros = data.ingresos.map((ingreso): NodoPresentacion => ({
    id: `rubro:${ingreso.codigo_saft}`, codigo: ingreso.codigo_saft,
    nombre: nombres.get(ingreso.codigo_saft) ?? "Rubro sin nombre en el catálogo",
    monto: numeroPresupuesto(ingreso.presupuesto_proyectado), hijos: [],
  })).sort(ordenar);
  for (const rubro of rubros) {
    if (rubro.monto === 0) continue; // Los rubros en cero no aportan a la presentación.
    const nombre = tipoIngreso(rubro.codigo);
    const tipo = tipos.get(nombre) ?? { id: `tipo:${nombre}`, codigo: "", nombre, monto: 0, hijos: [] };
    tipo.hijos.push(rubro);
    tipo.monto = sumarNodos(tipo.hijos);
    tipos.set(nombre, tipo);
  }
  const propios: NodoPresentacion = {
    id: `fuente:${FUENTE_PROPIOS}`, codigo: FUENTE_PROPIOS, nombre: "Fondos propios",
    monto: rubros.length ? sumarNodos(rubros) : null, hijos: [...tipos.values()],
  };
  const otras = data.fuentes.filter((fuente) => ![FUENTE_PROPIOS, FUENTE_TRANSFERENCIAS].includes(fuente.fuente));
  return [
    {
      id: `fuente:${FUENTE_TRANSFERENCIAS}`, codigo: FUENTE_TRANSFERENCIAS, nombre: "Transferencias del Gobierno Central",
      monto: numeroPresupuesto(data.fuentes.find((fuente) => fuente.fuente === FUENTE_TRANSFERENCIAS)?.monto_base), hijos: [],
    },
    propios,
    ...otras.map((fuente): NodoPresentacion => ({
      id: `fuente:${fuente.fuente}`, codigo: fuente.fuente, nombre: fuente.nombre_fuente || `Fuente ${fuente.fuente}`, monto: numeroPresupuesto(fuente.monto_base), hijos: [],
    })),
  ];
}

function construirGastos(data: RespuestaBorrador) {
  type Nivel = { id: string; tipo: NivelPresentacion; codigo: string; nombre: string; padre: Nivel | null; hijos: Nivel[]; renglones: NodoPresentacion[] };
  const crear = (row: RegistroNivelBorrador, tipo: NivelPresentacion, padre: Nivel | null): Nivel => ({ id: row.id, tipo, codigo: row.codigo, nombre: row.nombre, padre, hijos: [], renglones: [] });
  const programas = data.programas.map((row) => crear(row, "programa", null)).sort(ordenar);
  const niveles = new Map(programas.map((programa) => [programa.id, programa]));
  let ramasSinPadre = 0;
  const agregar = (rows: RegistroNivelBorrador[], campoPadre: keyof RegistroNivelBorrador, tipo: NivelPresentacion) => {
    for (const row of rows) {
      const padre = niveles.get(String(row[campoPadre]));
      if (!padre) { ramasSinPadre++; continue; }
      const nivel = crear(row, tipo, padre);
      niveles.set(row.id, nivel);
      padre.hijos.push(nivel);
    }
  };
  agregar(data.subprogramas, "programa_id", "subprograma");
  agregar(data.proyectos, "subprograma_id", "proyecto");
  agregar(data.actividades, "proyecto_id", "actividad");
  agregar(data.obras, "actividad_id", "obra");
  const objetos = new Map(data.objetosGasto.map((objeto) => [objeto.id, objeto.nombre]));
  for (const row of data.codigos) {
    const obra = niveles.get(row.obra_id);
    if (!obra) { ramasSinPadre++; continue; }
    const objeto = objetos.get(row.objeto) ?? `Objeto del gasto ${row.objeto}`;
    const prefijo = `${row.objeto} - `;
    obra.renglones.push({ id: row.id, codigo: row.codigo, nombre: objeto.startsWith(prefijo) ? objeto.slice(prefijo.length) : objeto, monto: numeroPresupuesto(row.monto) ?? 0, hijos: [], nivel: "renglon" });
  }

  // Cada rama se recorre hasta su última hoja para no omitir nada, tenga o no monto.
  const hojas = (rama: Nivel): Nivel[] => rama.hijos.length ? rama.hijos.flatMap(hojas) : [rama];
  // Nivel real de una hoja: el más bajo que no sea relleno («Sin obra» bajo una actividad es la actividad).
  function nivelReal(hoja: Nivel): NivelPresentacion {
    let actual = hoja;
    while (esRelleno(actual.nombre) && actual.padre?.padre?.padre) actual = actual.padre;
    return actual.tipo;
  }
  // Nombre de una hoja sin niveles de relleno («Sin obra», «Sin actividad»…), precedido por su proyecto.
  function describir(hoja: Nivel) {
    const nombres: string[] = [];
    for (let actual: Nivel | null = hoja; actual; actual = actual.padre) {
      // Programa y subprograma ya son las filas superiores.
      if (nombres.length && !actual.padre?.padre) break;
      const nombre = nombreClaro(actual.nombre);
      if (!esRelleno(nombre) && !nombres.includes(nombre)) nombres.push(nombre);
    }
    return nombres.reverse().join(" / ") || "Sin nombre";
  }
  const gastos = programas.map((programa): NodoPresentacion => {
    // Un subprograma de relleno no se muestra: sus obras cuelgan directamente del programa.
    const hijos = [...programa.hijos].sort(ordenar).flatMap((sub): NodoPresentacion[] => {
      const obras = hojas(sub).sort(ordenar).map((hoja): NodoPresentacion => {
        const renglones = hoja.renglones.sort(ordenar);
        return { id: hoja.id, codigo: hoja.codigo, nombre: describir(hoja), monto: sumarNodos(renglones), hijos: renglones, nivel: nivelReal(hoja) };
      });
      return esRelleno(sub.nombre) ? obras : [{ id: sub.id, codigo: sub.codigo, nombre: nombreClaro(sub.nombre), monto: sumarNodos(obras), hijos: obras[0]?.id === sub.id ? [] : obras, nivel: "subprograma" }];
    });
    return { id: programa.id, codigo: programa.codigo, nombre: programa.nombre, monto: sumarNodos(hijos), hijos, nivel: "programa" };
  });
  return { gastos, ramasSinPadre };
}

export function construirPresentacionBorrador(data: RespuestaBorrador) {
  const ingresos = construirIngresos(data);
  const { gastos, ramasSinPadre } = construirGastos(data);
  return { ingresos, totalIngresos: sumarNodos(ingresos), gastos, totalGastos: sumarNodos(gastos), ramasSinPadre };
}

/** Ids de las filas que se pueden desplegar. */
export function idsDesplegables(nodos: NodoPresentacion[]): string[] {
  return nodos.flatMap((nodo) => nodo.hijos.length ? [nodo.id, ...idsDesplegables(nodo.hijos)] : []);
}
