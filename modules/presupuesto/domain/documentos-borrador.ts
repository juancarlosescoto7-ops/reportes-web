import type { RegistroNivelBorrador, RespuestaBorrador } from "@/modules/presupuesto/services/borradorPresupuesto";
import { construirPresentacionBorrador, esRelleno, FUENTE_PROPIOS, FUENTE_TRANSFERENCIAS, nombreClaro } from "@/modules/presupuesto/domain/presentacion-borrador";

// Documentos para imprimir el borrador: un informe tamaño carta con tablas y el texto corrido que la
// Secretaría Municipal transcribe en el acta de la Corporación. Ambos parten del mismo modelo.

export type TipoNivelDocumento = "programa" | "subprograma" | "proyecto" | "actividad" | "obra";

export type RenglonDocumento = {
  id: string; codigo: string; objeto: string; descripcion: string;
  fuente: string; tipo: string; monto: number;
};

export type NivelDocumento = {
  id: string; tipo: TipoNivelDocumento; codigo: string; nombre: string; monto: number;
  /** Renglones asignados al nivel (incluye los de sus niveles de relleno, como «Sin obra»). */
  renglones: RenglonDocumento[];
  hijos: NivelDocumento[];
};

export type RubroDocumento = { codigo: string; nombre: string; monto: number };
export type TipoIngresoDocumento = { nombre: string; monto: number; rubros: RubroDocumento[] };
export type FuenteIngresoDocumento = { codigo: string; nombre: string; monto: number; tipos: TipoIngresoDocumento[]; techos: TechoDocumento[] };
export type ResumenDocumento = { codigo: string; nombre: string; monto: number };
/** Techo de una fuente: la parte de su ingreso reservada a un tipo de gasto o a un programa. */
export type TechoDocumento = { ambito: "tipo" | "programa"; codigo: string; nombre: string; porcentaje: number; monto: number };

export type DocumentoBorrador = {
  anio: number;
  ingresos: FuenteIngresoDocumento[];
  totalIngresos: number;
  programas: NivelDocumento[];
  totalEgresos: number;
  porFuente: (ResumenDocumento & { ingreso: number })[];
  porTipo: ResumenDocumento[];
  porGrupo: ResumenDocumento[];
  /** Renglones en cero, que no se imprimen. */
  renglonesEnCero: number;
  /** Niveles o renglones cuyo nivel superior no existe: tampoco se imprimen. */
  ramasSinPadre: number;
};

export const ETIQUETA_NIVEL: Record<TipoNivelDocumento, string> = {
  programa: "Programa", subprograma: "Subprograma", proyecto: "Proyecto", actividad: "Actividad", obra: "Obra",
};
const TIPOS_GASTO: Record<string, string> = { "10": "Gasto corriente", "20": "Gasto de capital" };
const nombreTipoGasto = (tipo: string) => TIPOS_GASTO[tipo] ?? `Tipo de gasto ${tipo}`;

// Los montos se suman en centavos para no arrastrar errores de coma flotante.
const sumar = (valores: number[]) => valores.reduce((total, valor) => total + Math.round(valor * 100), 0) / 100;
const ordenar = <T extends { codigo: string }>(a: T, b: T) => a.codigo.localeCompare(b.codigo, "es", { numeric: true });
const frase = (texto: string) => texto ? texto.charAt(0).toLocaleUpperCase("es") + texto.slice(1).toLocaleLowerCase("es") : texto;
const minusculaInicial = (texto: string) => texto ? texto.charAt(0).toLocaleLowerCase("es") + texto.slice(1) : texto;
const normalizar = (texto: string) => texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

export function construirDocumentoBorrador(data: RespuestaBorrador): DocumentoBorrador {
  const presentacion = construirPresentacionBorrador(data);

  const ingresos = presentacion.ingresos.map((fuente): FuenteIngresoDocumento => {
    const tipos = fuente.hijos.map((tipo): TipoIngresoDocumento => {
      const rubros = tipo.hijos.filter((rubro) => (rubro.monto ?? 0) > 0)
        .map((rubro) => ({ codigo: rubro.codigo, nombre: rubro.nombre, monto: rubro.monto ?? 0 }));
      return { nombre: tipo.nombre, monto: sumar(rubros.map((rubro) => rubro.monto)), rubros };
    }).filter((tipo) => tipo.rubros.length);
    return { codigo: fuente.codigo, nombre: fuente.nombre, monto: fuente.monto ?? 0, tipos, techos: techosDe(data, fuente.codigo) };
  }).filter((fuente) => fuente.monto > 0);

  const { programas, renglonesEnCero, ramasSinPadre } = construirEgresos(data);
  const renglones = programas.flatMap(todosLosRenglones);

  const nombresFuente = new Map<string, string>(ingresos.map((fuente) => [fuente.codigo, fuente.nombre]));
  for (const fuente of data.fuentes) if (!nombresFuente.has(fuente.fuente)) nombresFuente.set(fuente.fuente, fuente.nombre_fuente || `Fuente ${fuente.fuente}`);
  const ingresoDe = new Map(ingresos.map((fuente) => [fuente.codigo, fuente.monto]));
  const porFuente = agrupar(renglones, (renglon) => renglon.fuente, (codigo) => nombresFuente.get(codigo) ?? `Fuente ${codigo}`)
    .map((fila) => ({ ...fila, ingreso: ingresoDe.get(fila.codigo) ?? 0 }));
  // Una fuente con ingreso pero sin gasto asignado también se informa.
  for (const fuente of ingresos) if (!porFuente.some((fila) => fila.codigo === fuente.codigo)) porFuente.push({ codigo: fuente.codigo, nombre: fuente.nombre, monto: 0, ingreso: fuente.monto });
  porFuente.sort((a, b) => Number(b.codigo === FUENTE_TRANSFERENCIAS) - Number(a.codigo === FUENTE_TRANSFERENCIAS) || ordenar(a, b));

  const grupos = new Map(data.objetosGasto.map((objeto) => [objeto.id, objeto.nombre.replace(/^\S+\s+-\s+/, "")]));
  const porGrupo = agrupar(renglones, (renglon) => `${renglon.objeto.charAt(0)}0000`, (codigo) => frase(grupos.get(codigo) ?? `Grupo ${codigo}`));
  const porTipo = agrupar(renglones, (renglon) => renglon.tipo, nombreTipoGasto);

  return {
    anio: data.borrador?.anio ?? 0,
    ingresos, totalIngresos: sumar(ingresos.map((fuente) => fuente.monto)),
    programas, totalEgresos: sumar(programas.map((programa) => programa.monto)),
    porFuente, porTipo, porGrupo, renglonesEnCero, ramasSinPadre,
  };
}

// Techos de la fuente: primero los de tipo de gasto y luego los de programa, en orden de código.
function techosDe(data: RespuestaBorrador, fuente: string): TechoDocumento[] {
  const programa = (id: string) => data.programas.find((row) => Number(row.codigo) === Number(id) || row.codigo === id);
  return data.controlTechos.filter((row) => row.fuente === fuente).map((row): TechoDocumento => {
    const esPrograma = row.nivel_aplicacion === "programa";
    const codigo = esPrograma ? programa(row.id_nivel)?.codigo ?? row.id_nivel.trim() : row.id_nivel.trim();
    return {
      ambito: esPrograma ? "programa" : "tipo", codigo,
      nombre: esPrograma ? programa(row.id_nivel)?.nombre ?? "" : nombreTipoGasto(codigo),
      porcentaje: Number(row.porcentaje_tope) || 0, monto: Number(row.monto_permitido) || 0,
    };
  }).sort((a, b) => Number(a.ambito === "programa") - Number(b.ambito === "programa") || ordenar(a, b));
}

function agrupar(renglones: RenglonDocumento[], clave: (renglon: RenglonDocumento) => string, nombre: (codigo: string) => string): ResumenDocumento[] {
  const montos = new Map<string, number[]>();
  for (const renglon of renglones) montos.set(clave(renglon), [...(montos.get(clave(renglon)) ?? []), renglon.monto]);
  return [...montos].map(([codigo, valores]) => ({ codigo, nombre: nombre(codigo), monto: sumar(valores) })).sort(ordenar);
}

export function todosLosRenglones(nivel: NivelDocumento): RenglonDocumento[] {
  return [...nivel.renglones, ...nivel.hijos.flatMap(todosLosRenglones)];
}

function construirEgresos(data: RespuestaBorrador) {
  type Bruto = { id: string; tipo: TipoNivelDocumento; codigo: string; nombre: string; hijos: Bruto[]; renglones: RenglonDocumento[] };
  const crear = (row: RegistroNivelBorrador, tipo: TipoNivelDocumento): Bruto => ({ id: row.id, tipo, codigo: row.codigo, nombre: nombreClaro(row.nombre), hijos: [], renglones: [] });
  const programas = data.programas.map((row) => crear(row, "programa"));
  const niveles = new Map(programas.map((programa) => [programa.id, programa]));
  let ramasSinPadre = 0;
  const agregar = (rows: RegistroNivelBorrador[], campoPadre: keyof RegistroNivelBorrador, tipo: TipoNivelDocumento) => {
    for (const row of rows) {
      const padre = niveles.get(String(row[campoPadre]));
      if (!padre) { ramasSinPadre++; continue; }
      const nivel = crear(row, tipo);
      niveles.set(row.id, nivel);
      padre.hijos.push(nivel);
    }
  };
  agregar(data.subprogramas, "programa_id", "subprograma");
  agregar(data.proyectos, "subprograma_id", "proyecto");
  agregar(data.actividades, "proyecto_id", "actividad");
  agregar(data.obras, "actividad_id", "obra");

  const objetos = new Map(data.objetosGasto.map((objeto) => [objeto.id, objeto.nombre]));
  let renglonesEnCero = 0;
  for (const row of data.codigos) {
    const obra = niveles.get(row.obra_id);
    if (!obra) { ramasSinPadre++; continue; }
    const monto = Number(row.monto) || 0;
    if (monto <= 0) { renglonesEnCero++; continue; }
    const nombre = objetos.get(row.objeto) ?? "";
    const prefijo = `${row.objeto} - `;
    obra.renglones.push({
      id: row.id, codigo: row.codigo, objeto: row.objeto,
      descripcion: (nombre.startsWith(prefijo) ? nombre.slice(prefijo.length) : nombre) || `Objeto del gasto ${row.objeto}`,
      fuente: row.fuente, tipo: row.tipo_inversion, monto,
    });
  }

  // Un nivel de relleno («Sin proyecto», «Sin obra»…) o que repite el nombre del nivel que lo
  // contiene no se imprime: sus renglones y niveles pasan al nivel visible más cercano.
  function compactar(nivel: Bruto, nombreVisible: string): { niveles: NivelDocumento[]; renglones: RenglonDocumento[] } {
    const oculto = nivel.tipo !== "programa" && (esRelleno(nivel.nombre) || normalizar(nivel.nombre) === normalizar(nombreVisible));
    const siguienteNombre = oculto ? nombreVisible : nivel.nombre;
    const hijos = [...nivel.hijos].sort(ordenar).map((hijo) => compactar(hijo, siguienteNombre));
    const renglones = [...nivel.renglones, ...hijos.flatMap((hijo) => hijo.renglones)].sort(ordenar);
    const nivelesHijos = hijos.flatMap((hijo) => hijo.niveles);
    if (oculto) return { niveles: nivelesHijos, renglones };
    const monto = sumar([...renglones.map((renglon) => renglon.monto), ...nivelesHijos.map((hijo) => hijo.monto)]);
    // Una rama sin ningún monto no se imprime.
    if (!monto) return { niveles: [], renglones: [] };
    return { niveles: [{ id: nivel.id, tipo: nivel.tipo, codigo: nivel.codigo, nombre: nivel.nombre, monto, renglones, hijos: nivelesHijos }], renglones: [] };
  }

  return {
    programas: programas.sort(ordenar).flatMap((programa) => compactar(programa, "").niveles),
    renglonesEnCero, ramasSinPadre,
  };
}

// ── Montos en letras ──────────────────────────────────────────────────────────────────────────

const UNIDADES = ["", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez", "once", "doce", "trece", "catorce", "quince", "dieciséis", "diecisiete", "dieciocho", "diecinueve", "veinte", "veintiuno", "veintidós", "veintitrés", "veinticuatro", "veinticinco", "veintiséis", "veintisiete", "veintiocho", "veintinueve"];
const DECENAS = ["", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
const CENTENAS = ["", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos", "setecientos", "ochocientos", "novecientos"];

function menorQueMil(numero: number) {
  if (numero === 100) return "cien";
  const centena = Math.floor(numero / 100);
  const resto = numero % 100;
  const partes = centena ? [CENTENAS[centena]] : [];
  if (resto >= 30) partes.push(resto % 10 ? `${DECENAS[Math.floor(resto / 10)]} y ${UNIDADES[resto % 10]}` : DECENAS[resto / 10]);
  else if (resto) partes.push(UNIDADES[resto]);
  return partes.join(" ");
}

// «uno» se apocopa ante un sustantivo: veintiún mil, treinta y un millones, un lempira.
const apocopar = (texto: string) => texto.replace(/veintiuno$/, "veintiún").replace(/uno$/, "un");

/** Número entero no negativo en letras minúsculas: 2027 → «dos mil veintisiete». */
export function numeroEnLetras(numero: number): string {
  const entero = Math.floor(Math.abs(numero));
  if (entero === 0) return "cero";
  const millones = Math.floor(entero / 1_000_000);
  const miles = Math.floor(entero / 1000) % 1000;
  const resto = entero % 1000;
  const partes: string[] = [];
  if (millones) partes.push(millones === 1 ? "un millón" : `${apocopar(numeroEnLetras(millones))} millones`);
  if (miles) partes.push(miles === 1 ? "mil" : `${apocopar(menorQueMil(miles))} mil`);
  if (resto) partes.push(menorQueMil(resto));
  return partes.join(" ");
}

/** Monto en lempiras como se escribe en las actas: «MIL DOSCIENTOS LEMPIRAS CON 50/100». */
export function montoEnLetras(monto: number) {
  const centavos = Math.round(Math.abs(monto) * 100);
  const entero = Math.floor(centavos / 100);
  const fraccion = String(centavos % 100).padStart(2, "0");
  const unidad = entero === 1 ? "lempira" : entero && entero % 1_000_000 === 0 ? "de lempiras" : "lempiras";
  return `${apocopar(numeroEnLetras(entero))} ${unidad} con ${fraccion}/100`.toLocaleUpperCase("es");
}

// ── HTML ─────────────────────────────────────────────────────────────────────────────────────

const MUNICIPALIDAD = "Municipalidad de Talanga";
const DEPARTAMENTO = "Departamento de Francisco Morazán";

const escapar = (valor: string) => valor.replace(/[&<>"']/g, (caracter) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[caracter]!);
export const lempiras = (valor: number) => `L\u00a0${valor.toLocaleString("es-HN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const porcentaje = (parte: number, total: number) => total ? `${(parte / total * 100).toLocaleString("es-HN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %` : "—";
const fechaLarga = (fecha: Date) => fecha.toLocaleDateString("es-HN", { day: "numeric", month: "long", year: "numeric" });
// En el texto corrido un código no se parte entre líneas.
const sinCorte = (codigo: string) => escapar(codigo).replace(/ /g, "\u00a0");
const porcentajeTecho = (valor: number) => `${valor.toLocaleString("es-HN", { maximumFractionDigits: 2 })}\u00a0%`;
const conLetras = (monto: number) => `${montoEnLetras(monto)} (${lempiras(monto)})`;

function fuenteCorta(codigo: string) {
  if (codigo === FUENTE_PROPIOS) return "Propios";
  if (codigo === FUENTE_TRANSFERENCIAS) return "Transferencias";
  return codigo;
}

function nombreFuente(documento: DocumentoBorrador, codigo: string) {
  return documento.porFuente.find((fuente) => fuente.codigo === codigo)?.nombre ?? `Fuente ${codigo}`;
}

/** Diferencia entre ingresos y egresos en una frase; vacía si están equilibrados. */
function textoBalance(documento: DocumentoBorrador) {
  const diferencia = sumar([documento.totalIngresos, -documento.totalEgresos]);
  if (!diferencia) return "";
  return diferencia > 0 ? `quedan ${lempiras(diferencia)} de ingresos por asignar` : `los egresos exceden a los ingresos en ${lempiras(-diferencia)}`;
}

const estilosBase = `
  * { box-sizing: border-box; }
  html { background: #e9eeed; }
  body { margin: 0; color: #1e293b; }
  article { width: 8.5in; max-width: 100%; margin: 0 auto; background: #fff; }
  table { width: 100%; border-collapse: collapse; }
  thead { display: table-header-group; }
  tr, .junto { break-inside: avoid; }
  h1, h2, h3, h4 { break-after: avoid; }
  .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .codigo { font-family: "Consolas", "Courier New", monospace; white-space: nowrap; }
  @media print {
    html { background: #fff; }
    article { width: auto; margin: 0; padding: 0 !important; }
    * { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  }`;

/** Informe tamaño carta: resumen, ingresos y egresos con todos sus códigos, en tablas. */
export function informeBorradorHtml(documento: DocumentoBorrador, fecha: Date) {
  const { anio, totalIngresos, totalEgresos } = documento;
  const balance = textoBalance(documento);

  const filasIngresos = documento.ingresos.map((fuente) => `
    <tr class="n0"><td class="codigo">${escapar(fuente.codigo)}</td><td>${escapar(fuente.nombre)}</td><td class="num">${lempiras(fuente.monto)}</td></tr>
    ${fuente.tipos.map((tipo) => `
      <tr class="n1"><td></td><td>${escapar(tipo.nombre)}</td><td class="num">${lempiras(tipo.monto)}</td></tr>
      ${tipo.rubros.map((rubro) => `<tr class="r"><td class="codigo">${escapar(rubro.codigo)}</td><td>${escapar(rubro.nombre)}</td><td class="num">${lempiras(rubro.monto)}</td></tr>`).join("")}`).join("")}`).join("");

  const filasNivel = (nivel: NivelDocumento, profundidad: number): string => `
    ${profundidad ? `<tr class="n${Math.min(profundidad, 3)}"><td colspan="4" style="padding-left:${4 + (profundidad - 1) * 10}px"><span class="etiqueta">${ETIQUETA_NIVEL[nivel.tipo]}</span> <span class="codigo">${escapar(nivel.codigo)}</span> · ${escapar(nivel.nombre)}</td><td class="num">${lempiras(nivel.monto)}</td></tr>` : ""}
    ${nivel.renglones.map((renglon) => `<tr class="r"><td class="codigo">${escapar(renglon.codigo)}</td><td>${escapar(renglon.descripcion)}</td><td>${escapar(fuenteCorta(renglon.fuente))}</td><td>${renglon.tipo === "10" ? "Corriente" : renglon.tipo === "20" ? "Capital" : escapar(renglon.tipo)}</td><td class="num">${lempiras(renglon.monto)}</td></tr>`).join("")}
    ${nivel.hijos.map((hijo) => filasNivel(hijo, profundidad + 1)).join("")}`;

  const detalleProgramas = documento.programas.map((programa) => `
    <section class="programa">
      <h3><span>Programa <span class="codigo">${escapar(programa.codigo)}</span> · ${escapar(programa.nombre)}</span><span class="num">${lempiras(programa.monto)}</span></h3>
      <table class="detalle">
        <colgroup><col style="width:27%"><col style="width:39%"><col style="width:12%"><col style="width:8%"><col style="width:14%"></colgroup>
        <thead><tr><th>Código presupuestario</th><th>Objeto del gasto</th><th>Fuente</th><th>Tipo</th><th class="num">Monto</th></tr></thead>
        <tbody>${filasNivel(programa, 0)}</tbody>
      </table>
    </section>`).join("");

  const montoTipo = (programa: NivelDocumento, tipo: string) => sumar(todosLosRenglones(programa).filter((renglon) => renglon.tipo === tipo).map((renglon) => renglon.monto));
  const ejemplo = documento.programas.flatMap(todosLosRenglones).find((renglon) => renglon.codigo.split(" ").length >= 8)?.codigo;

  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Presupuesto ${anio} · Informe</title>
<style>${estilosBase}
  @page { size: letter portrait; margin: 14mm 14mm 16mm;
    @bottom-left { content: "Presupuesto ${anio} · ${MUNICIPALIDAD}"; font: 7.5pt Arial, sans-serif; color: #64748b; }
    @bottom-right { content: "Página " counter(page) " de " counter(pages); font: 7.5pt Arial, sans-serif; color: #64748b; } }
  body { font: 8.5pt/1.35 Arial, Helvetica, sans-serif; }
  article { padding: 0.55in 0.55in 0.7in; }
  header.membrete { text-align: center; border-bottom: 2px solid #125a51; padding-bottom: 10px; }
  header.membrete img { display: block; width: 100%; max-height: 72px; object-fit: contain; }
  header.membrete p { margin: 6px 0 0; font-size: 8pt; letter-spacing: 2px; color: #475569; }
  h1 { margin: 12px 0 2px; text-align: center; font-size: 14pt; color: #003331; letter-spacing: .3px; }
  .subtitulo { margin: 0 0 16px; text-align: center; color: #475569; }
  h2 { margin: 22px 0 8px; padding-bottom: 4px; border-bottom: 1px solid #125a51; font-size: 11pt; color: #003331; text-transform: uppercase; letter-spacing: .5px; }
  h2.nueva { break-before: page; margin-top: 0; }
  .cifras { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 6px 0 10px; }
  .cifras div { border: 1px solid #cfdcd8; border-radius: 4px; padding: 8px 10px; }
  .cifras small { display: block; color: #64748b; font-size: 7.5pt; text-transform: uppercase; letter-spacing: .5px; }
  .cifras strong { display: block; margin-top: 2px; font-size: 12pt; color: #003331; font-variant-numeric: tabular-nums; }
  .nota { margin: 4px 0 0; color: #475569; }
  .resumenes { display: grid; grid-template-columns: 1fr 1fr; gap: 0 18px; }
  h4 { margin: 10px 0 4px; font-size: 9pt; color: #003331; }
  th { padding: 4px 5px; background: #e7f0ed; border-bottom: 1px solid #9fb8b1; text-align: left; font-size: 7.5pt; text-transform: uppercase; letter-spacing: .3px; color: #334155; }
  td { padding: 2px 5px; border-bottom: 1px solid #e5ebe9; vertical-align: top; }
  tfoot td { border-top: 1.5px solid #125a51; border-bottom: 0; font-weight: bold; }
  td.codigo { font-size: 7.5pt; color: #334155; }
  tr.n0 td { background: #003331; color: #fff; font-weight: bold; }
  tr.n0 td.codigo { color: #fff; }
  tr.n1 td { background: #dceee6; font-weight: bold; color: #0f3d33; }
  tr.n2 td { background: #eef6f2; font-weight: bold; color: #1e4d42; }
  tr.n3 td { background: #f6faf8; font-weight: 600; color: #334155; }
  tr.n1, tr.n2, tr.n3 { break-after: avoid; }
  .etiqueta { font-size: 7pt; font-weight: normal; text-transform: uppercase; letter-spacing: .4px; color: #4d6b63; }
  .programa { margin-top: 16px; }
  .programa h3 { display: flex; justify-content: space-between; gap: 12px; margin: 0 0 4px; padding: 6px 8px; background: #003331; color: #fff; font-size: 10pt; border-radius: 3px; }
  .leyenda { margin: 0 0 6px; padding: 7px 9px; background: #f4f8f7; border-left: 3px solid #2fae68; color: #334155; }
  .leyenda .codigo { font-size: 8pt; }
  .total-final { display: flex; justify-content: space-between; margin-top: 14px; padding: 7px 8px; border-top: 2px solid #003331; font-size: 10.5pt; font-weight: bold; color: #003331; }
</style></head><body><article>
  <header class="membrete"><img src="/membrete.svg" alt="${MUNICIPALIDAD}, ${DEPARTAMENTO}"><p>DEPARTAMENTO DE PRESUPUESTO</p></header>
  <h1>PRESUPUESTO GENERAL DE INGRESOS Y EGRESOS ${anio}</h1>
  <p class="subtitulo">Ejercicio fiscal del 1 de enero al 31 de diciembre de ${anio} · Borrador al ${escapar(fechaLarga(fecha))}</p>

  <h2>1. Resumen general</h2>
  <div class="cifras">
    <div><small>Total de ingresos</small><strong>${lempiras(totalIngresos)}</strong></div>
    <div><small>Total de egresos</small><strong>${lempiras(totalEgresos)}</strong></div>
    <div><small>Diferencia</small><strong>${lempiras(sumar([totalIngresos, -totalEgresos]))}</strong></div>
  </div>
  <p class="nota">${balance ? `Ingresos y egresos no están equilibrados: ${escapar(balance)}.` : "El presupuesto está equilibrado: los egresos son iguales a los ingresos."}</p>

  <div class="resumenes">
    <div class="junto">
      <h4>Ingresos por fuente de financiamiento</h4>
      <table><thead><tr><th>Fuente</th><th class="num">Monto</th><th class="num">%</th></tr></thead>
      <tbody>${documento.ingresos.map((fuente) => `<tr><td><span class="codigo">${escapar(fuente.codigo)}</span> ${escapar(fuente.nombre)}</td><td class="num">${lempiras(fuente.monto)}</td><td class="num">${porcentaje(fuente.monto, totalIngresos)}</td></tr>`).join("")}</tbody>
      <tfoot><tr><td>Total</td><td class="num">${lempiras(totalIngresos)}</td><td class="num">100.0 %</td></tr></tfoot></table>
    </div>
    <div class="junto">
      <h4>Egresos por tipo de gasto</h4>
      <table><thead><tr><th>Tipo</th><th class="num">Monto</th><th class="num">%</th></tr></thead>
      <tbody>${documento.porTipo.map((tipo) => `<tr><td><span class="codigo">${escapar(tipo.codigo)}</span> ${escapar(tipo.nombre)}</td><td class="num">${lempiras(tipo.monto)}</td><td class="num">${porcentaje(tipo.monto, totalEgresos)}</td></tr>`).join("")}</tbody>
      <tfoot><tr><td>Total</td><td class="num">${lempiras(totalEgresos)}</td><td class="num">100.0 %</td></tr></tfoot></table>
    </div>
  </div>

  <div class="junto">
    <h4>Ingresos y egresos por fuente de financiamiento</h4>
    <table><thead><tr><th>Fuente</th><th class="num">Ingreso</th><th class="num">Egreso asignado</th><th class="num">Diferencia</th></tr></thead>
    <tbody>${documento.porFuente.map((fuente) => `<tr><td><span class="codigo">${escapar(fuente.codigo)}</span> ${escapar(fuente.nombre)}</td><td class="num">${lempiras(fuente.ingreso)}</td><td class="num">${lempiras(fuente.monto)}</td><td class="num">${lempiras(sumar([fuente.ingreso, -fuente.monto]))}</td></tr>`).join("")}</tbody>
    <tfoot><tr><td>Total</td><td class="num">${lempiras(totalIngresos)}</td><td class="num">${lempiras(totalEgresos)}</td><td class="num">${lempiras(sumar([totalIngresos, -totalEgresos]))}</td></tr></tfoot></table>
  </div>

  <div class="junto">
    <h4>Egresos por programa</h4>
    <table><thead><tr><th>Programa</th><th class="num">Corriente</th><th class="num">Capital</th><th class="num">Total</th><th class="num">%</th></tr></thead>
    <tbody>${documento.programas.map((programa) => `<tr><td><span class="codigo">${escapar(programa.codigo)}</span> ${escapar(programa.nombre)}</td><td class="num">${lempiras(montoTipo(programa, "10"))}</td><td class="num">${lempiras(montoTipo(programa, "20"))}</td><td class="num">${lempiras(programa.monto)}</td><td class="num">${porcentaje(programa.monto, totalEgresos)}</td></tr>`).join("")}</tbody>
    <tfoot><tr><td>Total</td><td class="num">${lempiras(sumar(documento.programas.map((programa) => montoTipo(programa, "10"))))}</td><td class="num">${lempiras(sumar(documento.programas.map((programa) => montoTipo(programa, "20"))))}</td><td class="num">${lempiras(totalEgresos)}</td><td class="num">100.0 %</td></tr></tfoot></table>
  </div>

  <div class="junto">
    <h4>Egresos por grupo del objeto del gasto</h4>
    <table><thead><tr><th>Grupo</th><th class="num">Monto</th><th class="num">%</th></tr></thead>
    <tbody>${documento.porGrupo.map((grupo) => `<tr><td><span class="codigo">${escapar(grupo.codigo)}</span> ${escapar(grupo.nombre)}</td><td class="num">${lempiras(grupo.monto)}</td><td class="num">${porcentaje(grupo.monto, totalEgresos)}</td></tr>`).join("")}</tbody>
    <tfoot><tr><td>Total</td><td class="num">${lempiras(totalEgresos)}</td><td class="num">100.0 %</td></tr></tfoot></table>
  </div>

  <h2 class="nueva">2. Presupuesto de ingresos</h2>
  <table class="ingresos">
    <colgroup><col style="width:16%"><col style="width:66%"><col style="width:18%"></colgroup>
    <thead><tr><th>Código</th><th>Fuente, tipo y rubro de ingreso</th><th class="num">Monto</th></tr></thead>
    <tbody>${filasIngresos}</tbody>
    <tfoot><tr><td></td><td>Total de ingresos</td><td class="num">${lempiras(totalIngresos)}</td></tr></tfoot>
  </table>

  <h2 class="nueva">3. Presupuesto de egresos</h2>
  <p class="leyenda">Cada código presupuestario se lee, de izquierda a derecha: <strong>programa · subprograma · proyecto · actividad · obra · objeto del gasto · fuente de financiamiento · tipo de gasto</strong>.${ejemplo ? ` Por ejemplo, <span class="codigo">${escapar(ejemplo)}</span>.` : ""} Un cero indica que el nivel no aplica. Tipo 10 es gasto corriente y 20, gasto de capital.</p>
  ${detalleProgramas}
  <div class="total-final"><span>Total de egresos</span><span class="num">${lempiras(totalEgresos)}</span></div>
</article></body></html>`;
}

/** Texto corrido para el acta de la Corporación Municipal, con todos los códigos y niveles. */
export function actaBorradorParrafos(documento: DocumentoBorrador) {
  const { anio, totalIngresos, totalEgresos } = documento;
  const anioLetras = numeroEnLetras(anio);
  const balance = textoBalance(documento);
  // Elementos largos (con comas internas) van separados por punto y coma; los cortos, por comas.
  const enumerar = (partes: string[]) => partes.length > 1 ? `${partes.slice(0, -1).join("; ")}; y ${partes.at(-1)}` : partes[0] ?? "";
  const listar = (partes: string[]) => partes.length > 1 ? `${partes.slice(0, -1).join(", ")} y ${partes.at(-1)}` : partes[0] ?? "";
  const bloques: { clase: string; html: string }[] = [];
  const parrafo = (html: string, clase = "") => bloques.push({ clase, html });

  parrafo(`${escapar(MUNICIPALIDAD.toLocaleUpperCase("es"))}, ${escapar(DEPARTAMENTO.toLocaleUpperCase("es"))}<br>SECRETARÍA MUNICIPAL`, "encabezado");
  parrafo(`PRESUPUESTO GENERAL DE INGRESOS Y EGRESOS PARA EL EJERCICIO FISCAL ${anio}`, "titulo");
  const montos = balance
    ? `con ingresos estimados en ${conLetras(totalIngresos)} y egresos por ${conLetras(totalEgresos)}`
    : `por un monto total de ${conLetras(totalIngresos)}`;
  parrafo(`Para el acta de la sesión de la Corporación Municipal número ________, celebrada el día ______ de ______________ de ________, se transcribe el Presupuesto General de Ingresos y Egresos del Municipio de Talanga, ${escapar(DEPARTAMENTO.replace(/^Departamento/, "departamento"))}, para el ejercicio fiscal comprendido del uno de enero al treinta y uno de diciembre de ${anioLetras}, ${montos}, el cual se detalla a continuación:`);

  // Ingresos
  parrafo(`PRIMERO: PRESUPUESTO DE INGRESOS.`, "seccion");
  parrafo(`Los ingresos para el ejercicio fiscal ${anio} se estiman en ${conLetras(totalIngresos)}, provenientes de las fuentes de financiamiento siguientes:`);
  documento.ingresos.forEach((fuente, indice) => {
    const letra = String.fromCharCode(97 + indice);
    // En el acta los ingresos se resumen por fondo y sus techos; el desglose por rubro queda en el informe.
    const techos = fuente.techos.map((techo) => techo.ambito === "tipo"
      ? `${escapar(techo.nombre.toLocaleLowerCase("es"))} (tipo ${sinCorte(techo.codigo)}), ${porcentajeTecho(techo.porcentaje)}, ${lempiras(techo.monto)}`
      : `programa ${sinCorte(techo.codigo)}${techo.nombre ? `, ${escapar(techo.nombre)}` : ""}, ${porcentajeTecho(techo.porcentaje)}, ${lempiras(techo.monto)}`);
    parrafo(`<strong>${letra}) Fuente ${sinCorte(fuente.codigo)}, ${escapar(fuente.nombre)}:</strong> ${conLetras(fuente.monto)}${techos.length ? `, distribuidos en los techos siguientes: ${enumerar(techos)}.` : "."}`, "nivel1");
  });

  // Egresos
  parrafo(`SEGUNDO: PRESUPUESTO DE EGRESOS.`, "seccion");
  parrafo(`Los egresos para el ejercicio fiscal ${anio} se fijan en ${conLetras(totalEgresos)}, distribuidos por programa, nivel y código presupuestario como sigue. Cada código se compone de programa, subprograma, proyecto, actividad, obra, objeto del gasto, fuente de financiamiento y tipo de gasto (10, gasto corriente; 20, gasto de capital).`);
  const renglonTexto = (renglon: RenglonDocumento) => `${sinCorte(renglon.codigo)}, ${escapar(renglon.descripcion)}, ${escapar(minusculaInicial(nombreFuente(documento, renglon.fuente)))}, ${escapar(nombreTipoGasto(renglon.tipo).toLocaleLowerCase("es"))}, ${lempiras(renglon.monto)}`;
  const asignacion = (renglones: RenglonDocumento[]) => renglones.length === 1
    ? `asignados en el código ${renglonTexto(renglones[0])}`
    : `asignados en los códigos ${enumerar(renglones.map(renglonTexto))}`;
  function nivel(actual: NivelDocumento, profundidad: number) {
    const encabezado = `<strong>${ETIQUETA_NIVEL[actual.tipo]} ${sinCorte(actual.codigo)}, ${escapar(actual.nombre)}:</strong> ${lempiras(actual.monto)}`;
    parrafo(actual.renglones.length ? `${encabezado}, ${asignacion(actual.renglones)}.` : `${encabezado}.`, `nivel${Math.min(profundidad, 4)}`);
    for (const hijo of actual.hijos) nivel(hijo, profundidad + 1);
  }
  for (const programa of documento.programas) {
    const renglones = programa.renglones.length ? `, de los cuales se ${programa.renglones.length === 1 ? "asigna" : "asignan"} directamente al programa: ${enumerar(programa.renglones.map(renglonTexto))}` : "";
    parrafo(`PROGRAMA ${sinCorte(programa.codigo)}, ${escapar(programa.nombre.toLocaleUpperCase("es"))}: ${conLetras(programa.monto)}${renglones}.`, "programa");
    for (const hijo of programa.hijos) nivel(hijo, 1);
  }

  // Resumen
  parrafo(`TERCERO: RESUMEN.`, "seccion");
  const tipos = documento.porTipo.map((tipo) => `${escapar(tipo.nombre.toLocaleLowerCase("es"))}, ${lempiras(tipo.monto)} (${porcentaje(tipo.monto, totalEgresos)})`);
  const fuentes = documento.porFuente.filter((fuente) => fuente.monto).map((fuente) => `fuente ${sinCorte(fuente.codigo)}, ${escapar(fuente.nombre)}, ${lempiras(fuente.monto)}`);
  const grupos = documento.porGrupo.map((grupo) => `${sinCorte(grupo.codigo)}, ${escapar(grupo.nombre)}, ${lempiras(grupo.monto)}`);
  parrafo(`Por tipo de gasto, los egresos se clasifican en ${listar(tipos)}. Por fuente de financiamiento, se distribuyen así: ${enumerar(fuentes)}. Por grupo del objeto del gasto: ${enumerar(grupos)}.`);
  parrafo(balance
    ? `El presupuesto de ingresos asciende a ${conLetras(totalIngresos)} y el de egresos a ${conLetras(totalEgresos)}; ${escapar(balance)}.`
    : `En consecuencia, el presupuesto de egresos, por ${conLetras(totalEgresos)}, es igual al presupuesto de ingresos, por lo que queda equilibrado.`);
  return bloques;
}

const estilosActa = `
  body { font: 11pt/1.55 Arial, Helvetica, sans-serif; color: #111; }
  p { margin: 0 0 8pt; text-align: justify; }
  p.encabezado { text-align: center; font-weight: bold; font-size: 10pt; letter-spacing: .4pt; margin-bottom: 14pt; }
  p.titulo { text-align: center; font-weight: bold; font-size: 12pt; margin-bottom: 14pt; }
  p.seccion { font-weight: bold; margin-top: 14pt; break-after: avoid; }
  p.programa { font-weight: bold; margin-top: 12pt; break-after: avoid; }
  p.nivel1 { margin-left: 0.25in; }
  p.nivel2 { margin-left: 0.5in; }
  p.nivel3 { margin-left: 0.75in; }
  p.nivel4 { margin-left: 1in; }`;

export function actaBorradorHtml(documento: DocumentoBorrador) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Presupuesto ${documento.anio} · Acta</title>
<style>${estilosBase}
  @page { size: letter portrait; margin: 1in 1in 1in 1.2in;
    @bottom-center { content: counter(page); font: 9pt Arial, sans-serif; color: #334155; } }
  article { padding: 1in 1in 1in 1.2in; }
  ${estilosActa}
</style></head><body><article>
${actaBorradorParrafos(documento).map((bloque) => `<p${bloque.clase ? ` class="${bloque.clase}"` : ""}>${bloque.html}</p>`).join("\n")}
</article></body></html>`;
}

/** El acta como documento de Word (HTML que Word abre y edita), para pegarla en el libro de actas. */
export function actaBorradorWord(documento: DocumentoBorrador) {
  return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"><title>Presupuesto ${documento.anio} · Acta</title>
<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->
<style>
  @page Acta { size: 8.5in 11in; margin: 1in 1in 1in 1.2in; }
  div.Acta { page: Acta; }
  ${estilosActa}
</style></head><body><div class="Acta">
${actaBorradorParrafos(documento).map((bloque) => `<p${bloque.clase ? ` class="${bloque.clase}"` : ""}>${bloque.html}</p>`).join("\n")}
</div></body></html>`;
}
