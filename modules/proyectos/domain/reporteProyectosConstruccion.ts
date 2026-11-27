// Reporte de proyectos de construcción (obras grises) a partir de las filas de
// rpc_presupuesto_base, presentado como esquema: cada obra con su subtotal y,
// debajo, el desglose por fuente de financiamiento.

export type FilaPresupuestoBase = Record<string, unknown>;

export type ObjetoGastoDetectado = {
  objeto: string;
  descripcion: string;
  esConstruccionSugerido: boolean;
};

type Montos = {
  montoAprobado: number;
  montoEjecutado: number;
  porcentajeEjecutado: number | null;
};

export type FuenteObraConstruccion = Montos & {
  numero: string;
  fuente: string;
};

export type ObraConstruccion = Montos & {
  numero: string;
  codigo: string;
  nombre: string;
  fuentes: FuenteObraConstruccion[];
};

export type ReporteProyectosConstruccion = {
  obras: ObraConstruccion[];
  totalAprobado: number;
  totalEjecutado: number;
  porcentajeTotal: number | null;
};

// Grupo 47 del clasificador por objeto del gasto (construcciones) y
// descripciones inequívocas de obra física.
const PATRON_CONSTRUCCION =
  /construcc|edificac|infraestructura|pavimenta|adoquin|urbaniza|carretera|puente|alcantarill|drenaje|bordo/;
const PATRON_EXCLUIDO = /mantenimiento|reparacion|mano de obra|obras de arte|estudio|consultor/;

function texto(value: unknown) {
  return String(value ?? "").trim();
}

function primero(fila: FilaPresupuestoBase, claves: string[]) {
  for (const clave of claves) {
    const valor = texto(fila[clave]);
    if (valor) return valor;
  }
  return "";
}

function numero(value: unknown) {
  if (value === null || value === undefined || value === "") return 0;
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const n = Number(String(value).replace(/L\.?/gi, "").replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : 0;
}

function normalizar(value: string) {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

function objetoDe(fila: FilaPresupuestoBase) {
  const codigo = texto(fila.codigo);
  return texto(fila.objeto) || codigo.split(/\s+/).at(-3) || "";
}

function fuenteDe(fila: FilaPresupuestoBase) {
  const codigo = texto(fila.codigo);
  const fuente = texto(fila.fuente) || codigo.split(/\s+/).at(-2) || "";
  const nombre = primero(fila, ["nombre_fuente", "fuente_nombre", "descripcion_fuente"]);

  if (fuente && nombre && normalizar(nombre) !== normalizar(fuente)) {
    return `${fuente} ${nombre}`;
  }
  return fuente || nombre || "Sin fuente";
}

// Solo obras reales: los renglones sin obra pertenecen a unidades
// administrativas (Tesorería, Catastro, etc.), no a proyectos de construcción.
function obraDe(fila: FilaPresupuestoBase) {
  const codigo = primero(fila, ["obra_id", "obra"]);
  const nombre = primero(fila, ["obra_nombre", "nombre_obra", "obra"]);
  const referencia = normalizar(nombre || codigo);

  if (!referencia || referencia === "sin obra") return null;
  return { codigo: codigo || nombre, nombre: nombre || codigo };
}

export function esObjetoConstruccion(objeto: string, descripcion: string) {
  if (objeto.startsWith("47")) return true;
  const d = normalizar(descripcion);
  if (!d || PATRON_EXCLUIDO.test(d)) return false;
  return PATRON_CONSTRUCCION.test(d);
}

export function detectarObjetosGasto(
  filas: FilaPresupuestoBase[]
): ObjetoGastoDetectado[] {
  const objetos = new Map<string, ObjetoGastoDetectado>();

  for (const fila of filas) {
    if (!obraDe(fila)) continue;
    const objeto = objetoDe(fila);
    if (!objeto) continue;
    const descripcion = texto(fila.descripcion_objeto);
    const actual = objetos.get(objeto);

    if (!actual || (!actual.descripcion && descripcion)) {
      objetos.set(objeto, {
        objeto,
        descripcion,
        esConstruccionSugerido: esObjetoConstruccion(objeto, descripcion),
      });
    }
  }

  return [...objetos.values()].sort((a, b) =>
    a.objeto.localeCompare(b.objeto, "es", { numeric: true })
  );
}

export function construirReporteProyectosConstruccion({
  filas,
  objetosConstruccion,
  soloConEjecucion = true,
}: {
  filas: FilaPresupuestoBase[];
  objetosConstruccion: Iterable<string>;
  soloConEjecucion?: boolean;
}): ReporteProyectosConstruccion {
  const objetosIncluidos = new Set(objetosConstruccion);
  const obrasConstruccion = new Set<string>();

  for (const fila of filas) {
    const obra = obraDe(fila);
    if (obra && objetosIncluidos.has(objetoDe(fila))) {
      obrasConstruccion.add(obra.codigo);
    }
  }

  const acumulado = new Map<
    string,
    { codigo: string; nombre: string; fuentes: Map<string, { aprobado: number; ejecutado: number }> }
  >();

  for (const fila of filas) {
    const obra = obraDe(fila);
    if (!obra || !obrasConstruccion.has(obra.codigo)) continue;

    const actual = acumulado.get(obra.codigo) ?? {
      codigo: obra.codigo,
      nombre: obra.nombre,
      fuentes: new Map(),
    };
    const fuente = fuenteDe(fila);
    const montos = actual.fuentes.get(fuente) ?? { aprobado: 0, ejecutado: 0 };

    montos.aprobado += numero(fila.presupuesto_vigente ?? fila.vigente);
    montos.ejecutado += numero(fila.ejecutado ?? fila.monto_ejecutado);
    actual.fuentes.set(fuente, montos);
    acumulado.set(obra.codigo, actual);
  }

  const obras = [...acumulado.values()]
    .map((obra) => {
      const fuentes = [...obra.fuentes.entries()]
        .sort(([a], [b]) => a.localeCompare(b, "es", { numeric: true }))
        .map(([fuente, m]) => ({
          numero: "",
          fuente,
          ...montos(m.aprobado, m.ejecutado),
        }));

      return {
        numero: "",
        codigo: obra.codigo,
        nombre: obra.nombre,
        ...montos(
          fuentes.reduce((s, f) => s + f.montoAprobado, 0),
          fuentes.reduce((s, f) => s + f.montoEjecutado, 0)
        ),
        fuentes,
      };
    })
    .filter((obra) => !soloConEjecucion || obra.montoEjecutado > 0)
    .sort((a, b) =>
      a.nombre.localeCompare(b.nombre, "es", { numeric: true, sensitivity: "base" })
    )
    .map((obra, i) => ({
      ...obra,
      numero: `${i + 1}`,
      fuentes: obra.fuentes.map((fuente, j) => ({ ...fuente, numero: `${i + 1}.${j + 1}` })),
    }));

  const total = montos(
    obras.reduce((s, o) => s + o.montoAprobado, 0),
    obras.reduce((s, o) => s + o.montoEjecutado, 0)
  );

  return {
    obras,
    totalAprobado: total.montoAprobado,
    totalEjecutado: total.montoEjecutado,
    porcentajeTotal: total.porcentajeEjecutado,
  };
}

function redondear(value: number) {
  return Math.round(value * 100) / 100;
}

function montos(aprobado: number, ejecutado: number): Montos {
  const montoAprobado = redondear(aprobado);
  const montoEjecutado = redondear(ejecutado);

  return {
    montoAprobado,
    montoEjecutado,
    porcentajeEjecutado:
      montoAprobado > 0
        ? Math.round((montoEjecutado / montoAprobado) * 10000) / 100
        : null,
  };
}

// ---------------------------------------------------------------------------
// Exportación para Excel. El número de esquema va unido al texto ("1.1 ...")
// para que Excel no lo convierta en fecha o decimal al pegar.

const ENCABEZADOS = [
  "Proyecto / Fuente de financiamiento",
  "Monto aprobado (vigente)",
  "Monto ejecutado",
  "% ejecutado",
];
const SANGRIA_TSV = "    ";

function celdaTsv(value: string) {
  return value.replace(/[\t\r\n]+/g, " ").trim();
}

function porcentajeExcel(value: number | null) {
  return value === null ? "" : `${value.toFixed(2)}%`;
}

export function reporteATextoExcel(reporte: ReporteProyectosConstruccion) {
  const lineas = [ENCABEZADOS.join("\t")];
  const linea = (etiqueta: string, m: Montos) =>
    [etiqueta, m.montoAprobado.toFixed(2), m.montoEjecutado.toFixed(2), porcentajeExcel(m.porcentajeEjecutado)].join("\t");

  for (const obra of reporte.obras) {
    lineas.push(linea(`${obra.numero}. ${celdaTsv(obra.nombre)}`, obra));
    for (const fuente of obra.fuentes) {
      lineas.push(linea(`${SANGRIA_TSV}${fuente.numero} ${celdaTsv(fuente.fuente)}`, fuente));
    }
  }

  lineas.push(
    linea("TOTAL", {
      montoAprobado: reporte.totalAprobado,
      montoEjecutado: reporte.totalEjecutado,
      porcentajeEjecutado: reporte.porcentajeTotal,
    })
  );

  return lineas.join("\r\n");
}

function escaparHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function reporteAHtmlExcel(reporte: ReporteProyectosConstruccion) {
  const celdas = (m: Montos, negrita: boolean) => {
    const estilo = negrita ? "font-weight:bold;" : "";
    return (
      `<td style="${estilo}mso-number-format:'\\#\\,\\#\\#0\\.00';text-align:right">${m.montoAprobado.toFixed(2)}</td>` +
      `<td style="${estilo}mso-number-format:'\\#\\,\\#\\#0\\.00';text-align:right">${m.montoEjecutado.toFixed(2)}</td>` +
      `<td style="${estilo}mso-number-format:'0\\.00%';text-align:right">${
        m.porcentajeEjecutado === null ? "" : (m.porcentajeEjecutado / 100).toFixed(6)
      }</td>`
    );
  };
  const etiqueta = (valor: string, negrita: boolean, sangria: boolean) =>
    `<td style="mso-number-format:'\\@';${negrita ? "font-weight:bold;" : ""}">${
      sangria ? "&nbsp;&nbsp;&nbsp;&nbsp;" : ""
    }${escaparHtml(valor)}</td>`;

  const filas = reporte.obras
    .map(
      (obra) =>
        `<tr style="background:#f1f5f9">${etiqueta(`${obra.numero}. ${obra.nombre}`, true, false)}${celdas(obra, true)}</tr>` +
        obra.fuentes
          .map(
            (fuente) =>
              `<tr>${etiqueta(`${fuente.numero} ${fuente.fuente}`, false, true)}${celdas(fuente, false)}</tr>`
          )
          .join("")
    )
    .join("");
  const total: Montos = {
    montoAprobado: reporte.totalAprobado,
    montoEjecutado: reporte.totalEjecutado,
    porcentajeEjecutado: reporte.porcentajeTotal,
  };

  return `<table><thead><tr>${ENCABEZADOS.map((h) => `<th>${escaparHtml(h)}</th>`).join(
    ""
  )}</tr></thead><tbody>${filas}<tr>${etiqueta("TOTAL", true, false)}${celdas(total, true)}</tr></tbody></table>`;
}
