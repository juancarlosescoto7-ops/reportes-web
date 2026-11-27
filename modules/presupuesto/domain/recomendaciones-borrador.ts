import type { RespuestaBorrador } from "@/modules/presupuesto/services/borradorPresupuesto";

// Motor de sugerencias del borrador: analiza el ejercicio base renglón por renglón
// y reparte lo necesario contra los techos que siguen disponibles en el borrador.

export type NivelEstructura = "Programa" | "SubPrograma" | "Proyecto" | "Actividad" | "Obra";
export const NIVELES_ESTRUCTURA: NivelEstructura[] = ["Programa", "SubPrograma", "Proyecto", "Actividad", "Obra"];

export type Clasificacion = "RECURRENTE" | "PUNTUAL" | "POR_DEFINIR";

/** id: nivel ya existente del borrador al que se llevó la sugerencia; se empareja por id antes que por nombre. */
export type NodoRuta = { nivel: NivelEstructura; codigo: string; fragmento: string; nombre: string; id?: string };

export type Renglon2026 = {
  codigo: string;
  objeto: string;
  descripcionObjeto: string;
  fuente: string;
  tipo: string;
  ruta: NodoRuta[];
  inicial: number;
  ampliacion: number;
  disminucion: number;
  vigente: number;
  ejecutado: number;
  comprometido: number;
};

export type CompromisoPendiente = {
  codigo: string;
  noCxp: string;
  tipoCxp: string;
  descripcion: string;
  monto: number;
};

export type ParametrosAnalisis = {
  ajustePorcentaje: number;
  fechaCorte: Date;
  ejercicioBase: number;
};

export type Tendencia = "ALZA" | "BAJA" | "ESTABLE" | "NUEVO";
export type EstadoRecomendacion = "APROBADO" | "SUGERIDO" | "RECORTADO" | "SIN_TECHO" | "EXCLUIDO" | "SIN_NECESIDAD" | "POR_CONFIRMAR";

/**
 * Renglones que la fórmula no puede decidir sola y quedan «por revisar» al final del árbol. No
 * cuentan en los techos hasta confirmarlos:
 * - POR_DEFINIR: no se sabe si se repite cada año.
 * - PUNTUAL: obra puntual ya ejecutada y sin deuda (al confirmarla se repite lo gastado).
 * - SIN_GASTO: tenía presupuesto pero no se gastó nada ni se debe.
 * - SIN_TECHO: su programa no tiene techo en el borrador (hay que unirla a uno que sí tenga).
 */
export type MotivoRevision = "POR_DEFINIR" | "PUNTUAL" | "SIN_GASTO" | "SIN_TECHO";

export const MENSAJES_REVISION: Record<MotivoRevision, string> = {
  POR_DEFINIR: "Por revisar: no se sabe si se repite cada año. No cuenta en los techos hasta confirmarla.",
  PUNTUAL: "Por revisar: es una obra puntual ya ejecutada. Si se vuelve a hacer, confírmala y se sugiere lo gastado.",
  SIN_GASTO: "Por revisar: tenía presupuesto pero no se gastó nada. Escribe un monto y confírmala si se necesita.",
  SIN_TECHO: "Por revisar: su programa no tiene techo en el borrador. Únela a un programa con techo para poder confirmarla.",
};

export type Recomendacion = {
  codigo: string;
  ubicacion: Ubicacion;
  renglon: Renglon2026;
  categoria: "FUNCIONAMIENTO" | "INVERSION";
  clasificacion: Clasificacion;
  motivoClasificacion: string;
  tendencia: Tendencia;
  variacionNeta: number;
  variacionPorcentaje: number | null;
  usado: number;
  tasaUso: number | null;
  proyeccionCierre: number | null;
  baseRecurrente: number;
  /** Ejecutado en el ejercicio anterior. */
  gastado: number;
  /** Solo gastos fijos: lo que falta por gastar hasta el cierre y en cuántos meses. */
  proyeccion: number;
  mesesProyectados: number | null;
  base: number;
  ajuste: number;
  cxpPendiente: number;
  cxps: CompromisoPendiente[];
  necesidad: number;
  /** Lo que calculó la fórmula, antes de cualquier modificación a mano. */
  calculado: number;
  /** El monto sugerido se cambió a mano: se respeta tal cual, sin recortes. */
  modificado: boolean;
  sugerido: number;
  recorte: number;
  techos: string[];
  aprobable: boolean;
  aprobado: { id: string; monto: number } | null;
  /** La sugerencia se llevó a mano a un nivel existente: clave aplicada y cuántos niveles de la ruta reemplaza. */
  reubicacion: { clave: string; profundidad: number } | null;
  /** Claves de cada nivel de la ruta original (para llevarlo a otro lugar), aunque se haya movido. */
  clavesNivel: string[];
  /** Por qué queda por revisar (null: se sugiere directamente). */
  revision: MotivoRevision | null;
  /** Un renglón por revisar se confirmó a mano: ya se sugiere y cuenta en los techos. */
  confirmada: boolean;
  estado: EstadoRecomendacion;
  explicacion: string[];
};

export type TechoAnalisis = {
  clave: string;
  fuente: string;
  nivel: "programa" | "tipo_inversion" | "fuente";
  idNivel: string;
  permitido: number;
  asignado: number;
  disponible: number;
  necesidad: number;
  sugerido: number;
  quedaria: number;
};

export type ResultadoAnalisis = {
  recomendaciones: Recomendacion[];
  techos: TechoAnalisis[];
  avanceAnio: number;
};
// ---------------------------------------------------------------------------
// Utilidades numéricas: todo se reparte en centavos para no exceder techos.

const centavos = (valor: number) => Math.round(valor * 100);
const lempiras = (cent: number) => cent / 100;
const aLempiraEntero = (cent: number) => Math.round(cent / 100) * 100;
const pisoLempira = (cent: number) => Math.floor(cent / 100) * 100;

function numero(value: unknown) {
  if (value === null || value === undefined || value === "") return 0;
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const parsed = Number(String(value).replace(/L\./g, "").replace(/,/g, "").trim());
  return Number.isFinite(parsed) ? parsed : 0;
}

function texto(value: unknown) {
  return value === null || value === undefined ? "" : String(value).trim();
}

function primero(row: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = texto(row[key]);
    if (value) return value;
  }
  return "";
}

export function normalizarPrograma(codigo: string) {
  const limpio = codigo.trim();
  return /^\d+$/.test(limpio) ? String(Number(limpio)) : limpio;
}

export function normalizarTexto(value: string) {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

const formato = (valor: number) => valor.toLocaleString("es-HN", { style: "currency", currency: "HNL", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const porcentaje = (valor: number) => `${(valor * 100).toLocaleString("es-HN", { maximumFractionDigits: 1 })}%`;

// ---------------------------------------------------------------------------
// Normalización del ejercicio base (filas de rpc_presupuesto_base).

const CLAVES_NIVEL: Record<NivelEstructura, { id: string[]; nombre: string[] }> = {
  Programa: { id: ["programa_id", "programa"], nombre: ["programa_nombre", "nombre_programa", "programa"] },
  SubPrograma: {
    id: ["sub_programa_id", "subprograma_id", "sub_programa", "subprograma"],
    nombre: ["subprograma_nombre", "nombre_subprograma", "sub_programa_nombre", "subprograma"],
  },
  Proyecto: { id: ["proyecto_id", "proyecto"], nombre: ["proyecto_nombre", "nombre_proyecto", "proyecto"] },
  Actividad: { id: ["actividad_id", "actividad"], nombre: ["actividad_nombre", "nombre_actividad", "actividad"] },
  Obra: { id: ["obra_id", "obra"], nombre: ["obra_nombre", "nombre_obra", "obra"] },
};

export function fragmentoDe(codigo: string, codigoPadre: string | null) {
  if (!codigoPadre) return codigo.trim();
  const prefijo = `${codigoPadre.trim()} `;
  if (codigo.startsWith(prefijo) && codigo.length > prefijo.length) return codigo.slice(prefijo.length).trim();
  return codigo.trim().split(/\s+/).at(-1) ?? codigo.trim();
}

export function normalizarRenglones2026(rows: Record<string, unknown>[], ejercicio: number): Renglon2026[] {
  const porCodigo = new Map<string, Renglon2026>();
  for (const row of rows) {
    const codigo = texto(row.codigo);
    if (!codigo) continue;
    const ejercicioFila = numero(row.ejercicio_fiscal);
    if (ejercicioFila && ejercicioFila !== ejercicio) continue;

    let actual = porCodigo.get(codigo);
    if (!actual) {
      const ruta: NodoRuta[] = [];
      let padre: string | null = null;
      for (const nivel of NIVELES_ESTRUCTURA) {
        const id = primero(row, CLAVES_NIVEL[nivel].id);
        if (!id) break;
        ruta.push({ nivel, codigo: id, fragmento: fragmentoDe(id, padre), nombre: primero(row, CLAVES_NIVEL[nivel].nombre) || id });
        padre = id;
      }
      const tokens = codigo.split(/\s+/);
      actual = {
        codigo,
        objeto: texto(row.objeto) || tokens.at(-3) || "",
        descripcionObjeto: texto(row.descripcion_objeto),
        fuente: texto(row.fuente) || tokens.at(-2) || "",
        tipo: texto(row.tipo_inversion) || tokens.at(-1) || "",
        ruta,
        inicial: 0, ampliacion: 0, disminucion: 0, vigente: 0, ejecutado: 0, comprometido: 0,
      };
      porCodigo.set(codigo, actual);
    }
    actual.inicial += numero(row.presupuesto_inicial);
    actual.ampliacion += numero(row.ampliacion);
    actual.disminucion += numero(row.disminucion);
    actual.vigente += numero(row.presupuesto_vigente ?? row.vigente);
    actual.ejecutado += numero(row.ejecutado);
    actual.comprometido += numero(row.comprometido ?? row.total_comprometido ?? row.saldo_comprometido ?? row.monto_comprometido);
  }
  return [...porCodigo.values()].sort((a, b) => a.codigo.localeCompare(b.codigo, "es", { numeric: true }));
}

// ---------------------------------------------------------------------------
// Compromisos de CxP que siguen sin pagarse: se arrastran al siguiente ejercicio.

export function consolidarCompromisosPendientes(
  compromisos: Record<string, unknown>[],
  cuentas: Record<string, unknown>[],
): CompromisoPendiente[] {
  const claveCuenta = (no: string, tipo: string) => `${no}::${tipo}`;
  const cuentasPorClave = new Map(cuentas.map((cuenta) => [claveCuenta(texto(cuenta.no_cxp), texto(cuenta.tipo_movimiento)), cuenta]));
  const resultado = new Map<string, CompromisoPendiente>();
  for (const compromiso of compromisos) {
    const codigo = texto(compromiso.codigo_presupuestario);
    const monto = numero(compromiso.monto_ejecutado);
    if (!codigo || monto <= 0) continue;
    const noCxp = texto(compromiso.cxp_id);
    const tipoCxp = texto(compromiso.tipo_compromiso);
    const cuenta = cuentasPorClave.get(claveCuenta(noCxp, tipoCxp));
    if (cuenta) {
      const estado = texto(cuenta.estado).toLowerCase();
      const haber = numero(cuenta.haber);
      const debe = numero(cuenta.debe);
      if (estado === "anulado" || estado === "anulada") continue;
      if (estado === "pagado" && (debe === 0 || debe >= haber)) continue;
    }
    const clave = `${codigo}::${noCxp}::${tipoCxp}`;
    const previo = resultado.get(clave);
    if (previo) previo.monto += monto;
    else resultado.set(clave, {
      codigo, noCxp, tipoCxp,
      descripcion: cuenta ? texto(cuenta.descripcion) || "Sin descripción" : "Cuenta no localizada",
      monto,
    });
  }
  return [...resultado.values()];
}

// ---------------------------------------------------------------------------
// Clasificación recurrente / puntual.

const PALABRAS_RECURRENTES = [
  "mejoramiento", "mantenimiento", "reparacion", "reparaciones", "rehabilitacion", "conservacion", "bacheo", "balastado",
  "balastro", "limpieza", "chapia", "chapeo", "apoyo", "ayuda", "ayudas", "subsidio", "subsidios", "beca", "becas",
  "dia de", "dia del", "dia de la", "celebracion", "festejo", "feria", "festival", "navidad", "navideno", "clinica",
  "salud", "medicamento", "medicamentos", "brigada", "brigadas", "fumigacion", "vacunacion", "educacion", "merienda",
  "deporte", "deportes", "deportivo", "deportiva", "cultura", "cultural", "juventud", "ninez", "adulto mayor",
  "tercera edad", "capacitacion", "fortalecimiento", "emergencia", "emergencias", "prevencion", "recoleccion",
  "desechos", "aseo", "alumbrado", "combustible", "operacion", "funcionamiento", "transferencia", "transferencias",
];
const PALABRAS_PUNTUALES = [
  "construccion", "edificacion", "compra", "adquisicion", "instalacion", "perforacion", "pavimentacion", "ampliacion",
  "electrificacion", "remodelacion", "equipamiento", "techado", "puente", "estudio", "diseno", "legalizacion",
];

function posicion(textoNormalizado: string, palabra: string) {
  const indice = ` ${textoNormalizado} `.indexOf(` ${palabra} `);
  return indice < 0 ? Number.POSITIVE_INFINITY : indice;
}

// Gana la primera señal del nombre: «Construcción de centro de salud» es puntual,
// «Mejoramiento de calle con construcción de cunetas» es recurrente.
export function clasificarPorNombre(nombre: string): { clasificacion: Clasificacion; palabra: string } | null {
  const normal = normalizarTexto(nombre);
  if (!normal || /^sin( |$)/.test(normal)) return null;
  let mejor: { clasificacion: Clasificacion; palabra: string; indice: number } | null = null;
  for (const [lista, clasificacion] of [[PALABRAS_RECURRENTES, "RECURRENTE"], [PALABRAS_PUNTUALES, "PUNTUAL"]] as const) {
    for (const palabra of lista) {
      const indice = posicion(normal, palabra);
      if (indice < (mejor?.indice ?? Number.POSITIVE_INFINITY)) mejor = { clasificacion, palabra, indice };
    }
  }
  return mejor ? { clasificacion: mejor.clasificacion, palabra: mejor.palabra } : null;
}

const ETIQUETA_NIVEL: Record<string, string> = {
  Programa: "programa", SubPrograma: "subprograma", Proyecto: "proyecto", Actividad: "actividad", Obra: "obra",
};

function resolverClasificacion(renglon: Renglon2026): { clasificacion: Clasificacion; motivo: string } {
  if (renglon.tipo === "10") return { clasificacion: "RECURRENTE", motivo: "Gasto de funcionamiento: se repite cada año." };
  for (const nodo of [...renglon.ruta].reverse()) {
    if (nodo.nivel === "Programa") continue;
    const resultado = clasificarPorNombre(nodo.nombre);
    if (!resultado) continue;
    const etiqueta = ETIQUETA_NIVEL[nodo.nivel];
    return {
      clasificacion: resultado.clasificacion,
      motivo: `El nombre del ${etiqueta} incluye «${resultado.palabra}», ${resultado.clasificacion === "RECURRENTE" ? "propio de una actividad que se repite" : "propio de una obra que se ejecuta una sola vez"}.`,
    };
  }
  return { clasificacion: "POR_DEFINIR", motivo: "Inversión sin señales claras en su nombre: no se sabe si se repite." };
}

// ---------------------------------------------------------------------------
// Avance del año para proyectar el cierre del gasto de funcionamiento.

export function avanceDelAnio(fechaCorte: Date, ejercicio: number) {
  const anio = fechaCorte.getFullYear();
  if (anio > ejercicio) return 1;
  if (anio < ejercicio) return 0.25;
  const inicio = Date.UTC(ejercicio, 0, 1);
  const fin = Date.UTC(ejercicio + 1, 0, 1);
  const actual = Date.UTC(anio, fechaCorte.getMonth(), fechaCorte.getDate()) + 86_400_000;
  return Math.min(1, Math.max(0.25, (actual - inicio) / (fin - inicio)));
}

// ---------------------------------------------------------------------------
// Base de cálculo por renglón: lo gastado en el ejercicio anterior más, solo en gastos fijos, la
// proyección de los meses que faltan. Lo que se debe (CxP sin pagar) se suma después, una sola
// vez; lo comprometido no entra aquí para no contarlo dos veces.

// Gastos fijos: se pagan cada mes, así que al cierre faltan los meses restantes. Por ahora solo
// servicios personales (sueldos, décimos, aportes): objetos que empiezan con 1.
const PREFIJOS_GASTO_FIJO = ["1"];

export function esGastoFijo(objeto: string) {
  const limpio = objeto.trim();
  return PREFIJOS_GASTO_FIJO.some((prefijo) => limpio.startsWith(prefijo));
}

function analizarBase(renglon: Renglon2026, avance: number) {
  const { inicial, ampliacion, disminucion, vigente } = renglon;
  const gastado = Math.max(0, renglon.ejecutado);
  const usado = Math.max(0, renglon.ejecutado + renglon.comprometido);
  const variacionNeta = ampliacion - disminucion;
  const variacionPorcentaje = inicial > 0 ? variacionNeta / inicial : null;
  const tendencia: Tendencia = inicial <= 0 && vigente > 0 ? "NUEVO"
    : variacionPorcentaje !== null && variacionPorcentaje > 0.01 ? "ALZA"
      : variacionPorcentaje !== null && variacionPorcentaje < -0.01 ? "BAJA" : "ESTABLE";
  const tasaUso = vigente > 0 ? usado / vigente : null;
  const explicacion: string[] = [];

  explicacion.push(vigente > 0
    ? `Gastado el año anterior: ${formato(gastado)} (${porcentaje(gastado / vigente)} del vigente de ${formato(vigente)}).`
    : `Gastado el año anterior: ${formato(gastado)}.`);

  let base = 0;
  let proyeccion = 0;
  let mesesProyectados: number | null = null;
  let proyeccionCierre: number | null = null;
  if (gastado <= 0) {
    explicacion.push("No se gastó nada: solo se sugiere lo que se debe.");
  } else if (esGastoFijo(renglon.objeto) && avance < 1) {
    // Gasto fijo y el año aún no cierra: se suman los meses que faltan al promedio mensual.
    const meses = avance * 12;
    const restantes = 12 - meses;
    const promedioMensual = gastado / meses;
    proyeccion = promedioMensual * restantes;
    mesesProyectados = restantes;
    proyeccionCierre = gastado + proyeccion;
    base = proyeccionCierre;
    const formatoMeses = (valor: number) => valor.toLocaleString("es-HN", { maximumFractionDigits: 1 });
    explicacion.push(`Gasto fijo: faltan ${formatoMeses(restantes)} meses × ${formato(promedioMensual)} de promedio mensual = ${formato(proyeccion)} de proyección.`);
  } else {
    base = gastado;
  }
  return { gastado, usado, variacionNeta, variacionPorcentaje, tendencia, tasaUso, proyeccionCierre, proyeccion, mesesProyectados, base, explicacion };
}

// ---------------------------------------------------------------------------
// Análisis completo.

type Componente = { rec: Recomendacion; monto: number; prioridad: number; asignado: number };

export function analizarRecomendaciones(input: {
  renglones: Renglon2026[];
  compromisos: CompromisoPendiente[];
  borrador: Pick<RespuestaBorrador, "programas" | "subprogramas" | "proyectos" | "actividades" | "obras" | "codigos" | "fuentes" | "controlTechos">;
  parametros: ParametrosAnalisis;
  /** Montos sugeridos cambiados a mano, por código del ejercicio anterior. */
  ajustes?: Record<string, number>;
  /** Sugerencias llevadas a mano a niveles que ya existen en el borrador. */
  reubicaciones?: Reubicaciones;
  /** Renglones por revisar que se confirmaron, por código del ejercicio anterior. */
  confirmadas?: Record<string, boolean>;
}): ResultadoAnalisis {
  const { renglones, compromisos, borrador, parametros, ajustes = {}, reubicaciones = {}, confirmadas = {} } = input;
  const cadenas = cadenasDelBorrador(borrador);
  const ajuste = Math.max(-100, Number.isFinite(parametros.ajustePorcentaje) ? parametros.ajustePorcentaje : 0) / 100;
  const avance = avanceDelAnio(parametros.fechaCorte, parametros.ejercicioBase);
  const indice = indexarBorrador(borrador);
  const cxpPorCodigo = new Map<string, CompromisoPendiente[]>();
  for (const compromiso of compromisos) {
    const lista = cxpPorCodigo.get(compromiso.codigo) ?? [];
    lista.push(compromiso);
    cxpPorCodigo.set(compromiso.codigo, lista);
  }

  // Techos: lo ya asignado en el borrador se descuenta antes de sugerir.
  const techos = new Map<string, TechoAnalisis & { restante: number }>();
  for (const row of borrador.controlTechos) {
    const nivel = row.nivel_aplicacion === "programa" ? "programa" : "tipo_inversion";
    const idNivel = nivel === "programa" ? normalizarPrograma(row.id_nivel) : row.id_nivel.trim();
    const clave = `${row.fuente}|${nivel}|${idNivel}`;
    const disponible = numero(row.monto_disponible);
    techos.set(clave, {
      clave, fuente: row.fuente, nivel, idNivel: row.id_nivel,
      permitido: numero(row.monto_permitido), asignado: numero(row.monto_asignado), disponible,
      necesidad: 0, sugerido: 0, quedaria: disponible, restante: centavos(disponible),
    });
  }
  for (const fuente of borrador.fuentes) {
    const asignado = borrador.codigos.filter((codigo) => codigo.fuente === fuente.fuente).reduce((total, codigo) => total + numero(codigo.monto), 0);
    const permitido = numero(fuente.monto_base);
    const clave = `${fuente.fuente}|fuente|${fuente.fuente}`;
    techos.set(clave, {
      clave, fuente: fuente.fuente, nivel: "fuente", idNivel: fuente.fuente,
      permitido, asignado, disponible: permitido - asignado, necesidad: 0, sugerido: 0,
      quedaria: permitido - asignado, restante: centavos(permitido - asignado),
    });
  }

  const recomendaciones: Recomendacion[] = [];
  const componentes: Componente[] = [];

  for (const renglon of renglones) {
    // La clasificación y los montos salen del renglón original; solo la ubicación cambia si se movió.
    const reubicado = reubicarRuta(renglon, reubicaciones, cadenas);
    const destino = reubicado ? { ...renglon, ruta: reubicado.ruta } : renglon;
    const categoria = renglon.tipo === "10" ? "FUNCIONAMIENTO" : "INVERSION";
    const clasif = resolverClasificacion(renglon);
    const analisis = analizarBase(renglon, avance);
    const cxps = cxpPorCodigo.get(renglon.codigo) ?? [];
    const cxpPendiente = cxps.reduce((total, item) => total + item.monto, 0);
    const ubicacion = ubicarRenglon(destino, indice);
    const existente = ubicacion.codigoExistente;
    // El techo de programa es el del programa del borrador donde cae la sugerencia (puede tener
    // otro código que el del ejercicio anterior, p. ej. un programa renombrado).
    const techosEn = (ubic: Ubicacion, ruta: NodoRuta[]) => {
      const codigo = ubic.pasos[0]?.existente?.codigo ?? ruta[0]?.codigo ?? "";
      const programa = codigo ? normalizarPrograma(codigo) : "";
      const claves = [`${renglon.fuente}|programa|${programa}`, `${renglon.fuente}|tipo_inversion|${renglon.tipo}`].filter((clave) => techos.has(clave));
      return { codigoPrograma: codigo, clavesTecho: claves, tieneTecho: claves.length > 0 && techos.has(`${renglon.fuente}|fuente|${renglon.fuente}`) };
    };
    const { codigoPrograma, clavesTecho, tieneTecho } = techosEn(ubicacion, destino.ruta);
    const claveFuente = `${renglon.fuente}|fuente|${renglon.fuente}`;
    const aprobable = destino.ruta.length === NIVELES_ESTRUCTURA.length && tieneTecho;

    // Por revisar: se decide con el lugar original, para que llevarla a otro programa no la confirme sola.
    const tieneTechoOriginal = reubicado ? techosEn(ubicarRenglon(renglon, indice), renglon.ruta).tieneTecho : tieneTecho;
    const cxpCent = aLempiraEntero(centavos(cxpPendiente));
    const hayAlgo = analisis.gastado > 0 || cxpCent > 0 || renglon.vigente > 0;
    const revision: MotivoRevision | null = renglon.ruta.length !== NIVELES_ESTRUCTURA.length || !hayAlgo ? null
      : !tieneTechoOriginal ? "SIN_TECHO"
        : analisis.gastado <= 0 && cxpCent === 0 ? "SIN_GASTO"
          : clasif.clasificacion === "PUNTUAL" && cxpCent === 0 ? "PUNTUAL"
            : clasif.clasificacion === "POR_DEFINIR" ? "POR_DEFINIR" : null;
    const confirmada = Boolean(revision && confirmadas[renglon.codigo] && aprobable);

    // Una puntual por revisar propone repetir lo gastado (solo cuenta si se confirma).
    const incluida = clasif.clasificacion !== "PUNTUAL" || revision === "PUNTUAL";
    const baseCent = incluida ? aLempiraEntero(centavos(analisis.base)) : 0;
    const ajusteCent = incluida ? aLempiraEntero(centavos(analisis.base * ajuste)) : 0;
    const calculadoCent = Math.max(0, baseCent + ajusteCent) + cxpCent;
    // Un renglón ya registrado con monto queda aprobado: deja de sugerirse y no vuelve a contar
    // en los techos (su monto ya está en lo asignado). Si se registró en cero, sigue pendiente.
    const aprobado = existente && numero(existente.monto) > 0 ? { id: existente.id, monto: numero(existente.monto) } : null;
    const manual = ajustes[renglon.codigo];
    const modificado = !aprobado && typeof manual === "number" && Number.isFinite(manual) && manual >= 0;
    const necesidadCent = modificado ? centavos(manual) : calculadoCent;
    const explicacion = [...analisis.explicacion, `Clasificación: ${clasif.motivo}`];
    if (!incluida && analisis.base > 0) explicacion.push("Por ser puntual, lo gastado no se repite: solo se sugiere lo que se debe.");
    if (incluida && ajusteCent) explicacion.push(`Ajuste de ${(ajuste * 100).toLocaleString("es-HN")}%: ${formato(lempiras(ajusteCent))}.`);
    if (cxpCent) explicacion.push(`Se debe: ${formato(cxpPendiente)} en ${cxps.length} CxP sin pagar; se suma porque se pagará con el nuevo presupuesto.`);
    const partes = [
      incluida && baseCent ? "lo gastado" : "",
      incluida && analisis.proyeccion > 0 ? "la proyección del gasto fijo" : "",
      cxpCent ? "lo que se debe" : "",
    ].filter(Boolean);
    if (calculadoCent > 0) explicacion.push(`Sugerido: ${partes.join(" + ") || "lo gastado"} = ${formato(lempiras(calculadoCent))}.`);
    if (modificado) explicacion.push(`Modificado a mano: ${formato(lempiras(necesidadCent))}. Se respeta tal cual, sin recortes.`);

    const rec: Recomendacion = {
      codigo: renglon.codigo,
      ubicacion,
      renglon: destino,
      categoria,
      clasificacion: clasif.clasificacion,
      motivoClasificacion: clasif.motivo,
      tendencia: analisis.tendencia,
      variacionNeta: analisis.variacionNeta,
      variacionPorcentaje: analisis.variacionPorcentaje,
      usado: analisis.usado,
      tasaUso: analisis.tasaUso,
      proyeccionCierre: analisis.proyeccionCierre,
      baseRecurrente: analisis.base,
      gastado: analisis.gastado,
      proyeccion: incluida ? lempiras(baseCent) - aLempiraEntero(centavos(analisis.gastado)) / 100 : 0,
      mesesProyectados: incluida ? analisis.mesesProyectados : null,
      base: lempiras(baseCent),
      ajuste: lempiras(ajusteCent),
      cxpPendiente,
      cxps,
      necesidad: lempiras(necesidadCent),
      calculado: lempiras(calculadoCent),
      modificado,
      sugerido: 0,
      recorte: 0,
      techos: tieneTecho ? [...clavesTecho, claveFuente] : [],
      aprobable,
      aprobado,
      reubicacion: reubicado ? { clave: reubicado.clave, profundidad: reubicado.profundidad } : null,
      clavesNivel: renglon.ruta.map((_, indice) => claveNivel(renglon.ruta, indice)),
      revision,
      confirmada,
      estado: "SIN_NECESIDAD",
      explicacion,
    };
    recomendaciones.push(rec);

    if (rec.aprobado) {
      rec.estado = "APROBADO";
      continue;
    }
    if (revision && !confirmada) {
      rec.estado = "POR_CONFIRMAR";
      rec.explicacion.push(MENSAJES_REVISION[revision]);
      continue;
    }
    if (confirmada) rec.explicacion.push("Confirmada a mano: ya se sugiere y cuenta en los techos.");
    if (!tieneTecho) {
      rec.estado = necesidadCent > 0 ? "SIN_TECHO" : incluida ? "SIN_NECESIDAD" : "EXCLUIDO";
      if (necesidadCent > 0) rec.explicacion.push(`No existe techo configurado para la fuente ${renglon.fuente}, programa ${codigoPrograma || "?"} y tipo ${renglon.tipo}; no se puede aprobar.`);
      continue;
    }
    for (const clave of rec.techos) techos.get(clave)!.necesidad += lempiras(necesidadCent);
    if (modificado) {
      if (necesidadCent > 0) componentes.push({ rec, monto: necesidadCent, prioridad: 0, asignado: 0 });
      rec.estado = necesidadCent > 0 ? "SUGERIDO" : "SIN_NECESIDAD";
      continue;
    }
    if (cxpCent > 0) componentes.push({ rec, monto: cxpCent, prioridad: 1, asignado: 0 });
    const propio = necesidadCent - cxpCent;
    if (propio > 0) {
      const prioridad = categoria === "FUNCIONAMIENTO" ? (renglon.objeto.startsWith("1") ? 2 : 3) : 4;
      componentes.push({ rec, monto: propio, prioridad, asignado: 0 });
    }
    rec.estado = necesidadCent > 0 ? "SUGERIDO" : incluida ? "SIN_NECESIDAD" : "EXCLUIDO";
  }

  // Reparto por prioridad: montos modificados a mano (enteros, aunque excedan) → CxP → servicios
  // personales → resto de funcionamiento → inversión. Dentro de cada prioridad, si un techo no
  // alcanza, se recorta en proporción.
  for (const prioridad of [0, 1, 2, 3, 4]) {
    const grupo = componentes.filter((componente) => componente.prioridad === prioridad);
    if (!grupo.length) continue;
    if (prioridad === 0) {
      for (const componente of grupo) {
        componente.asignado = componente.monto;
        for (const clave of componente.rec.techos) techos.get(clave)!.restante -= componente.monto;
      }
      continue;
    }
    const demanda = new Map<string, number>();
    for (const componente of grupo) {
      for (const clave of componente.rec.techos) demanda.set(clave, (demanda.get(clave) ?? 0) + componente.monto);
    }
    for (const componente of grupo) {
      let factor = 1;
      for (const clave of componente.rec.techos) {
        const restante = Math.max(0, techos.get(clave)!.restante);
        const total = demanda.get(clave)!;
        if (total > restante) factor = Math.min(factor, restante / total);
      }
      componente.asignado = factor >= 1 ? componente.monto : pisoLempira(componente.monto * factor);
    }
    for (const componente of grupo) {
      for (const clave of componente.rec.techos) techos.get(clave)!.restante -= componente.asignado;
    }
  }

  for (const componente of componentes) {
    componente.rec.sugerido += lempiras(componente.asignado);
    componente.rec.recorte += lempiras(componente.monto - componente.asignado);
  }
  for (const rec of recomendaciones) {
    rec.sugerido = Math.round(rec.sugerido * 100) / 100;
    rec.recorte = Math.round(rec.recorte * 100) / 100;
    if (rec.estado === "SUGERIDO" && rec.recorte > 0) {
      rec.estado = "RECORTADO";
      rec.explicacion.push(`Los techos disponibles no alcanzan: se recortan ${formato(rec.recorte)} y se sugiere ${formato(rec.sugerido)}.`);
    }
    if (rec.estado === "SUGERIDO" || rec.estado === "RECORTADO") {
      for (const clave of rec.techos) techos.get(clave)!.sugerido += rec.sugerido;
    }
  }
  const techosLista = [...techos.values()].map(({ restante, ...techo }) => ({
    ...techo,
    necesidad: Math.round(techo.necesidad * 100) / 100,
    sugerido: Math.round(techo.sugerido * 100) / 100,
    quedaria: lempiras(restante),
  })).sort((a, b) => a.fuente.localeCompare(b.fuente) || ordenNivel(a.nivel) - ordenNivel(b.nivel) || a.idNivel.localeCompare(b.idNivel, "es", { numeric: true }));

  return { recomendaciones, techos: techosLista, avanceAnio: avance };
}

function ordenNivel(nivel: TechoAnalisis["nivel"]) {
  return nivel === "fuente" ? 0 : nivel === "tipo_inversion" ? 1 : 2;
}

// ---------------------------------------------------------------------------
// Ubica un renglón del ejercicio anterior dentro de la estructura que ya tiene el borrador.
// Los programas se emparejan por código (nacen de los techos); los demás niveles por nombre,
// porque el borrador usa su propia numeración. Lo que no existe se crea con esa numeración.

export type FilaNivel = {
  id: string;
  codigo: string;
  nombre: string;
  fragmento?: string | null;
  programa_id?: string;
  subprograma_id?: string;
  proyecto_id?: string;
  actividad_id?: string;
};

export type FilaCodigo = { id: string; obra_id: string; objeto: string; fuente: string; tipo_inversion: string; monto: number | string };

export type EstructuraBorrador = {
  programas: FilaNivel[];
  subprogramas: FilaNivel[];
  proyectos: FilaNivel[];
  actividades: FilaNivel[];
  obras: FilaNivel[];
  codigos: FilaCodigo[];
};

export type IndiceBorrador = {
  hijos: Map<string, FilaNivel[]>;
  codigosPorObra: Map<string, FilaCodigo[]>;
};

export type PasoUbicado = { nivel: NivelEstructura; nombre: string; existente: FilaNivel | null };
export type Ubicacion = { pasos: PasoUbicado[]; obraId: string | null; codigoExistente: FilaCodigo | null };

const CAMPO_PADRE: Record<NivelEstructura, keyof FilaNivel | null> = {
  Programa: null, SubPrograma: "programa_id", Proyecto: "subprograma_id", Actividad: "proyecto_id", Obra: "actividad_id",
};

export const claveHijos = (nivel: NivelEstructura, padreId: string) => `${nivel}|${padreId}`;

const sinTildes = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const esSin = (nombre: string) => /^sin( |$)/.test(sinTildes(nombre));
const programaNormal = (codigo: string) => /^\d+$/.test(codigo.trim()) ? String(Number(codigo)) : codigo.trim();

export function nombresEquivalentes(a: string, b: string) {
  if (esSin(a) && esSin(b)) return true;
  return sinTildes(a) === sinTildes(b);
}

export function indexarBorrador(data: EstructuraBorrador): IndiceBorrador {
  const hijos = new Map<string, FilaNivel[]>();
  const agregar = (nivel: NivelEstructura, filas: FilaNivel[]) => {
    const campo = CAMPO_PADRE[nivel];
    for (const fila of filas) {
      const clave = claveHijos(nivel, campo ? String(fila[campo] ?? "") : "");
      const lista = hijos.get(clave) ?? [];
      lista.push(fila);
      hijos.set(clave, lista);
    }
  };
  agregar("Programa", data.programas);
  agregar("SubPrograma", data.subprogramas);
  agregar("Proyecto", data.proyectos);
  agregar("Actividad", data.actividades);
  agregar("Obra", data.obras);
  const codigosPorObra = new Map<string, FilaCodigo[]>();
  for (const codigo of data.codigos) {
    const lista = codigosPorObra.get(codigo.obra_id) ?? [];
    lista.push(codigo);
    codigosPorObra.set(codigo.obra_id, lista);
  }
  return { hijos, codigosPorObra };
}

// Nombres que designan el mismo programa. Las sugerencias de cualquiera de ellos se ubican en un
// solo programa del borrador, aunque su código sea distinto; el primer nombre de cada grupo es el
// que se conserva. Sin tildes ni mayúsculas.
export const PROGRAMAS_EQUIVALENTES: readonly (readonly string[])[] = [
  ["administracion financiera", "actividades financieras"],
];

export function grupoPrograma(nombre: string) {
  const normal = sinTildes(nombre);
  return PROGRAMAS_EQUIVALENTES.find((grupo) => grupo.includes(normal)) ?? null;
}

export function emparejar<T extends { codigo: string; nombre: string; id?: string }>(candidatos: T[], paso: NodoRuta): T | null {
  if (paso.id) {
    const elegido = candidatos.find((fila) => fila.id === paso.id);
    if (elegido) return elegido;
  }
  if (paso.nivel === "Programa") {
    const grupo = grupoPrograma(paso.nombre);
    if (grupo) {
      const delGrupo = candidatos.filter((fila) => grupo.includes(sinTildes(fila.nombre)));
      const preferido = delGrupo.find((fila) => sinTildes(fila.nombre) === grupo[0]) ?? delGrupo[0];
      if (preferido) return preferido;
    }
    const porCodigo = candidatos.find((fila) => programaNormal(fila.codigo) === programaNormal(paso.codigo));
    if (porCodigo) return porCodigo;
  }
  return candidatos.find((fila) => nombresEquivalentes(fila.nombre, paso.nombre)) ?? null;
}

export function ubicarRenglon(
  renglon: { ruta: NodoRuta[]; objeto: string; fuente: string; tipo: string },
  indice: IndiceBorrador,
): Ubicacion {
  const pasos: PasoUbicado[] = [];
  let padreId = "";
  let completo = true;
  for (const paso of renglon.ruta) {
    const existente = completo ? emparejar(indice.hijos.get(claveHijos(paso.nivel, padreId)) ?? [], paso) as FilaNivel | null : null;
    pasos.push({ nivel: paso.nivel, nombre: paso.nombre, existente });
    if (existente) padreId = existente.id;
    else completo = false;
  }
  const obraId = completo && pasos.length === 5 ? padreId : null;
  const codigoExistente = obraId
    ? (indice.codigosPorObra.get(obraId) ?? []).find((codigo) => codigo.objeto.trim() === renglon.objeto && codigo.fuente.trim() === renglon.fuente && codigo.tipo_inversion.trim() === renglon.tipo) ?? null
    : null;
  return { pasos, obraId, codigoExistente };
}

// ---------------------------------------------------------------------------
// Sugerencias llevadas a mano a un nivel existente (p. ej. «Mejora de viviendas» → «Viviendas»).
// La clave es el nivel y el código del ejercicio anterior de lo que se movió (o «Codigo|» y el
// código del renglón); el destino es un nivel del borrador. La ruta toma la cadena del destino y
// conserva lo que queda debajo: si el destino es del mismo nivel, se unen; si es superior, lo
// movido queda dentro de él.

export type NivelReubicable = NivelEstructura | "Codigo";
export type Reubicacion = { nivel: NivelEstructura; id: string };
export type Reubicaciones = Record<string, Reubicacion>;

export const claveReubicacion = (nivel: NivelReubicable, codigo: string) => `${nivel}|${codigo}`;

/**
 * Clave de un nivel del ejercicio anterior con toda su ruta: en los datos cada nivel trae solo su
 * fragmento («02», «03»), que se repite en otros programas; la ruta completa sí es única.
 */
export function claveNivel(ruta: NodoRuta[], indice: number) {
  return claveReubicacion(ruta[indice].nivel, ruta.slice(0, indice + 1).map((paso) => paso.codigo).join("/"));
}

/** Código para mostrar un nivel del ejercicio anterior: sus fragmentos unidos («01 02 03»). */
export function codigoRuta(ruta: NodoRuta[], indice: number) {
  return ruta.slice(0, indice + 1).map((paso) => paso.fragmento || paso.codigo).join(" ");
}
export const indiceNivel = (nivel: NivelReubicable) => nivel === "Codigo" ? NIVELES_ESTRUCTURA.length : NIVELES_ESTRUCTURA.indexOf(nivel);

/** Se puede soltar lo de nivel origen sobre un destino de su mismo nivel o superior. */
export function puedeReubicar(origen: NivelReubicable, destino: NivelEstructura) {
  return indiceNivel(destino) <= indiceNivel(origen);
}

type Cadenas = (nivel: NivelEstructura, id: string) => NodoRuta[] | null;

export function cadenasDelBorrador(data: Pick<EstructuraBorrador, "programas" | "subprogramas" | "proyectos" | "actividades" | "obras">): Cadenas {
  const filas: Record<NivelEstructura, Map<string, FilaNivel>> = {
    Programa: new Map(data.programas.map((fila) => [fila.id, fila])),
    SubPrograma: new Map(data.subprogramas.map((fila) => [fila.id, fila])),
    Proyecto: new Map(data.proyectos.map((fila) => [fila.id, fila])),
    Actividad: new Map(data.actividades.map((fila) => [fila.id, fila])),
    Obra: new Map(data.obras.map((fila) => [fila.id, fila])),
  };
  return (nivel, id) => {
    const cadena: NodoRuta[] = [];
    let actual: { nivel: NivelEstructura; id: string } | null = { nivel, id };
    while (actual) {
      const fila: FilaNivel | undefined = filas[actual.nivel].get(actual.id);
      if (!fila) return null;
      cadena.unshift({ nivel: actual.nivel, codigo: fila.codigo, fragmento: fragmentoDeFila(fila), nombre: fila.nombre, id: fila.id });
      const indice: number = NIVELES_ESTRUCTURA.indexOf(actual.nivel);
      const campo: keyof FilaNivel | null = CAMPO_PADRE[actual.nivel];
      actual = indice > 0 && campo ? { nivel: NIVELES_ESTRUCTURA[indice - 1], id: String(fila[campo] ?? "") } : null;
    }
    return cadena;
  };
}

// Gana la reubicación más específica (el renglón, luego la obra… hasta el programa). Si el destino
// ya no existe, la sugerencia vuelve a su lugar original.
export function reubicarRuta(renglon: { codigo: string; ruta: NodoRuta[] }, reubicaciones: Reubicaciones, cadenas: Cadenas) {
  const candidatas: { clave: string; origen: NivelReubicable }[] = [
    { clave: claveReubicacion("Codigo", renglon.codigo), origen: "Codigo" },
    ...renglon.ruta.map((paso, indice) => ({ clave: claveNivel(renglon.ruta, indice), origen: paso.nivel })).reverse(),
  ];
  for (const { clave, origen } of candidatas) {
    const destino = reubicaciones[clave];
    if (!destino || !puedeReubicar(origen, destino.nivel)) continue;
    const cadena = cadenas(destino.nivel, destino.id);
    if (!cadena) continue;
    return { clave, profundidad: cadena.length, ruta: [...cadena, ...renglon.ruta.slice(cadena.length)] };
  }
  return null;
}

export function fragmentoDeFila(fila: { codigo: string; fragmento?: string | null }) {
  return (fila.fragmento ?? fila.codigo.trim().split(/\s+/).at(-1) ?? "").trim();
}

// Mismo criterio que el borrador al insertar: «SIN …» usa 0 y el resto el siguiente número libre.
export function siguienteFragmento(hermanos: { codigo: string; fragmento?: string | null }[], paso: NodoRuta) {
  if (paso.nivel === "Programa") return paso.codigo.trim();
  if (esSin(paso.nombre)) return "0";
  let ultimo = 0;
  for (const hermano of hermanos) {
    const fragmento = fragmentoDeFila(hermano);
    if (/^\d+$/.test(fragmento)) ultimo = Math.max(ultimo, Number(fragmento));
  }
  return String(ultimo + 1);
}
