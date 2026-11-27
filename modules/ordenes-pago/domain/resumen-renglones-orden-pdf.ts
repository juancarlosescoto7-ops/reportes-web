import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import type { DocumentoResumenEditable, EjecucionDocumento } from "./documento-resumen-editable";

// Carta vertical, márgenes amplios y una sola tinta con dos grises: el orden
// lo dan la tipografía, el espacio en blanco y líneas finas, no los rellenos.
const ANCHO = 612;
const ALTO = 792;
const MARGEN = 56;
const DERECHA = ANCHO - MARGEN;
const ANCHO_UTIL = ANCHO - MARGEN * 2;
const LIMITE_INFERIOR = 70;
// Columnas: código | etiqueta del nivel u objeto del gasto | nombre | monto.
const COL_CODIGO = 116;
const COL_ETIQUETA = 64;
const COL_MONTO = 96;

const tinta = rgb(0.1, 0.1, 0.11);
const gris = rgb(0.42, 0.43, 0.45);
const grisClaro = rgb(0.62, 0.63, 0.65);
const linea = rgb(0.86, 0.86, 0.87);
const EPSILON = 0.005;

const moneda = (valor: number) =>
  `L ${valor.toLocaleString("es-HN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function textoCompatible(texto: string, fuente: PDFFont) {
  return Array.from(texto.replace(/\t/g, " ")).map((letra) => {
    if (letra === "\n") return letra;
    try { fuente.encodeText(letra); return letra; } catch { return "?"; }
  }).join("");
}

function lineas(texto: string, fuente: PDFFont, tamano: number, ancho: number) {
  const resultado: string[] = [];
  for (const parrafo of textoCompatible(texto, fuente).split("\n")) {
    let actual = "";
    for (const palabra of parrafo.split(/\s+/).filter(Boolean)) {
      const candidata = actual ? `${actual} ${palabra}` : palabra;
      if (fuente.widthOfTextAtSize(candidata, tamano) <= ancho) { actual = candidata; continue; }
      if (actual) resultado.push(actual);
      actual = "";
      for (const letra of palabra) {
        if (actual && fuente.widthOfTextAtSize(actual + letra, tamano) > ancho) { resultado.push(actual); actual = ""; }
        actual += letra;
      }
    }
    resultado.push(actual);
  }
  return resultado;
}

/** Dibuja el documento ya editado: datos de la orden, una sección por ejecución, totales y firma. */
export async function generarResumenRenglonesOrdenPdf(
  documento: DocumentoResumenEditable,
  membrete: Uint8Array
) {
  const { secciones } = documento;
  // Sin la columna de códigos, la estructura ocupa ese espacio.
  const colCodigo = secciones.codigos ? COL_CODIGO : 0;
  const X_ETIQUETA = MARGEN + colCodigo;
  const X_NOMBRE = X_ETIQUETA + COL_ETIQUETA;
  const ANCHO_NOMBRE = DERECHA - COL_MONTO - 12 - X_NOMBRE;

  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  const imagen = await pdf.embedPng(membrete);
  pdf.setTitle(`${documento.titulo} - Resumen de ejecución presupuestaria`);
  pdf.setAuthor("Municipalidad de Talanga - Departamento de Presupuesto");

  let pagina!: PDFPage;
  let y = 0;

  const fuente = (bold: boolean) => (bold ? negrita : regular);
  const ancho = (texto: string, size: number, bold = false) =>
    fuente(bold).widthOfTextAtSize(textoCompatible(texto, fuente(bold)), size);
  const escribir = (texto: string, x: number, top: number, size: number, bold = false, color: RGB = tinta) => {
    pagina.drawText(textoCompatible(texto, fuente(bold)), { x, y: top - size, size, font: fuente(bold), color });
  };
  const alDerecha = (texto: string, derecha: number, top: number, size: number, bold = false, color: RGB = tinta) =>
    escribir(texto, derecha - ancho(texto, size, bold), top, size, bold, color);
  const centrado = (texto: string, top: number, size: number, bold = false, color: RGB = tinta) =>
    escribir(texto, (ANCHO - ancho(texto, size, bold)) / 2, top, size, bold, color);
  const regla = (top: number, grosor = 0.5, color: RGB = linea, desde = MARGEN, hasta = DERECHA) =>
    pagina.drawLine({ start: { x: desde, y: top }, end: { x: hasta, y: top }, thickness: grosor, color });

  const encabezadoColumnas = () => {
    if (secciones.codigos) escribir("CÓDIGO", MARGEN, y, 7, true, gris);
    escribir("ESTRUCTURA PRESUPUESTARIA Y RENGLÓN", X_ETIQUETA, y, 7, true, gris);
    alDerecha("MONTO", DERECHA, y, 7, true, gris);
    y -= 13;
    regla(y, 0.75, tinta);
    y -= 4;
  };

  const paginaContinuacion = (conColumnas: boolean) => {
    pagina = pdf.addPage([ANCHO, ALTO]);
    y = ALTO - 48;
    escribir(documento.titulo, MARGEN, y, 8, true, gris);
    alDerecha("Resumen de ejecución presupuestaria", DERECHA, y, 8, false, gris);
    y -= 14;
    regla(y);
    y -= 22;
    if (conColumnas) encabezadoColumnas();
  };

  const asegurarEspacio = (altura: number, conColumnas = true, limite = LIMITE_INFERIOR) => {
    if (y - altura < limite) paginaContinuacion(conColumnas);
  };

  // Primera página: membrete, título y datos de la orden.
  pagina = pdf.addPage([ANCHO, ALTO]);
  const dimensiones = imagen.scaleToFit(ANCHO_UTIL, 70);
  pagina.drawImage(imagen, { x: (ANCHO - dimensiones.width) / 2, y: ALTO - 36 - dimensiones.height, ...dimensiones });
  y = ALTO - 36 - dimensiones.height - 30;

  if (documento.encabezado.trim()) {
    lineas(documento.encabezado.toUpperCase(), negrita, 7.5, ANCHO_UTIL).forEach((t) => {
      escribir(t, MARGEN, y, 7.5, true, gris);
      y -= 11;
    });
    y -= 4;
  }
  lineas(documento.titulo, negrita, 18, ANCHO_UTIL).forEach((t) => {
    escribir(t, MARGEN, y, 18, true);
    y -= 22;
  });
  y -= 8;

  const ETIQUETA = 96;
  for (const campo of documento.campos) {
    if (campo.id === "descripcion" && !secciones.descripcion) continue;
    if (campo.id === "beneficiarios" && !secciones.beneficiarios) continue;
    const filas = lineas(campo.valor || "—", fuente(campo.destacado), 9.5, ANCHO_UTIL - ETIQUETA);
    lineas(campo.etiqueta.toUpperCase(), negrita, 7, ETIQUETA - 8).forEach((t, i) =>
      escribir(t, MARGEN, y + 0.5 - i * 9, 7, true, gris)
    );
    filas.forEach((texto, i) => escribir(texto, MARGEN + ETIQUETA, y - i * 13, 9.5, campo.destacado));
    y -= filas.length * 13 + 7;
  }
  y -= 12;

  /** Cada ejecución es un bloque: sus niveles visibles y, al final, el renglón con su monto. */
  const dibujarEjecucion = (ejecucion: EjecucionDocumento, primera: boolean) => {
    const niveles = ejecucion.niveles.map((nivel) => ({
      codigo: secciones.codigos ? lineas(nivel.codigo || "—", regular, 8, COL_CODIGO - 8) : [],
      etiqueta: lineas(nivel.etiqueta.toUpperCase(), negrita, 6.5, COL_ETIQUETA - 6),
      nombre: lineas(nivel.nombre || "Sin nombre", negrita, 9.5, ANCHO_NOMBRE),
      conNombre: Boolean(nivel.nombre),
    }));
    const alturaNivel = (n: (typeof niveles)[number]) =>
      Math.max(n.codigo.length * 12, n.etiqueta.length * 9, n.nombre.length * 12.5) + 3;

    const codigo = secciones.codigos ? lineas(ejecucion.codigo || "—", regular, 8, COL_CODIGO - 8) : [];
    const objeto = lineas(ejecucion.objeto || "—", regular, 8.5, COL_ETIQUETA - 8);
    const descripcion = lineas(ejecucion.descripcion || "—", regular, 9.5, ANCHO_NOMBRE);
    const alturaRenglon = Math.max(codigo.length, objeto.length, descripcion.length) * 12.5 + 2;

    const separacion = primera ? 8 : 22;
    const alturaBloque = separacion + niveles.reduce((s, n) => s + alturaNivel(n), 0) + alturaRenglon;
    // El bloque no se parte entre páginas, salvo que no quepa en una sola.
    asegurarEspacio(Math.min(alturaBloque, ALTO - 260));

    if (primera) {
      y -= separacion;
    } else {
      y -= separacion / 2;
      regla(y);
      y -= separacion / 2;
    }

    for (const nivel of niveles) {
      const altura = alturaNivel(nivel);
      asegurarEspacio(altura);
      nivel.codigo.forEach((t, i) => escribir(t, MARGEN, y - 1 - i * 12, 8, false, gris));
      nivel.etiqueta.forEach((t, i) => escribir(t, X_ETIQUETA, y - 2 - i * 9, 6.5, true, grisClaro));
      nivel.nombre.forEach((t, i) => escribir(t, X_NOMBRE, y - i * 12.5, 9.5, true, nivel.conNombre ? tinta : gris));
      y -= altura;
    }

    asegurarEspacio(alturaRenglon);
    if (niveles.length) y -= 2;
    codigo.forEach((t, i) => escribir(t, MARGEN, y - 1 - i * 12.5, 8, false, gris));
    objeto.forEach((t, i) => escribir(t, X_ETIQUETA, y - 0.5 - i * 12.5, 8.5, false, gris));
    descripcion.forEach((t, i) => escribir(t, X_NOMBRE, y - i * 12.5, 9.5));
    alDerecha(moneda(ejecucion.monto), DERECHA, y, 9.5, true);
    y -= alturaRenglon;
  };

  if (documento.ejecuciones.length === 0) {
    regla(y);
    y -= 20;
    escribir("Esta orden de pago no tiene ejecuciones para mostrar.", MARGEN, y, 9.5, false, gris);
    y -= 14;
  } else {
    encabezadoColumnas();
    documento.ejecuciones.forEach((ejecucion, indice) => dibujarEjecucion(ejecucion, indice === 0));
  }

  // Totales.
  const diferencia = Math.round((documento.montoEgreso - documento.totalEjecutado) * 100) / 100;
  const totales: [string, string, boolean][] = [["Total ejecutado", moneda(documento.totalEjecutado), true]];
  if (secciones.conciliacion && Math.abs(diferencia) > EPSILON) {
    totales.push(["Monto del egreso", moneda(documento.montoEgreso), false]);
    totales.push([diferencia > 0 ? "Pendiente de ejecutar" : "Ejecutado en exceso", moneda(Math.abs(diferencia)), false]);
  }
  const alturaTotales = totales.reduce((suma, [, , destacado]) => suma + (destacado ? 18 : 14), 0);
  const observacion = documento.observacion.trim();
  const lineasObservacion = observacion ? lineas(observacion, regular, 9, ANCHO_UTIL) : [];
  // Totales, observación y firma viajan juntos mientras quepan en una página.
  const alturaCierre =
    alturaTotales + 22 +
    (lineasObservacion.length ? lineasObservacion.length * 13 + 25 : 0) +
    (secciones.firma ? 80 : 0);
  asegurarEspacio(Math.min(alturaCierre, ALTO - 220), false, 66);
  y -= 10;
  regla(y, 0.75, tinta);
  y -= 12;
  for (const [etiqueta, valor, destacado] of totales) {
    const size = destacado ? 10.5 : 9;
    const color = destacado ? tinta : gris;
    alDerecha(etiqueta, DERECHA - COL_MONTO - 24, y, size, destacado, color);
    alDerecha(valor, DERECHA, y, size, destacado, color);
    y -= destacado ? 18 : 14;
  }

  if (lineasObservacion.length) {
    asegurarEspacio(38, false, 66);
    y -= 12;
    escribir("OBSERVACIONES", MARGEN, y, 7, true, gris);
    y -= 13;
    lineasObservacion.forEach((t) => {
      asegurarEspacio(13, false, 66);
      escribir(t, MARGEN, y, 9);
      y -= 13;
    });
  }

  if (secciones.firma) {
    asegurarEspacio(80, false, 66);
    y -= 48;
    regla(y, 0.6, tinta, ANCHO / 2 - 110, ANCHO / 2 + 110);
    y -= 9;
    centrado(documento.firmante, y, 10, true);
    centrado(documento.cargo, y - 14, 8.5, false, gris);
  }

  const paginas = pdf.getPages();
  paginas.forEach((actual, indice) => {
    pagina = actual;
    regla(48);
    const pie = [documento.pie.trim(), `Emitido el ${documento.fechaEmision}`].filter(Boolean).join("   ·   ");
    escribir(pie, MARGEN, 40, 7, false, grisClaro);
    alDerecha(`${indice + 1} / ${paginas.length}`, DERECHA, 40, 7, false, grisClaro);
  });

  return pdf.save();
}
