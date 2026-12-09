import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import QRCode from "qrcode";

/**
 * Impresión sobre el formato preimpreso "PERMISO PARA OPERACIÓN DE NEGOCIO"
 * (carta horizontal, 792 × 612 pt). Las coordenadas se midieron sobre el PDF
 * del diseño y usan el origen de PDF (esquina inferior izquierda).
 */
export const PAGINA_PERMISO = { ancho: 792, alto: 612 } as const;

export const DISENO_PERMISO = {
  numero: { centroX: 691, y: 454, tamano: 16 },
  nombreNegocio: { x: 232, y: 414.5, ancho: 462 },
  propietario: { x: 232, y: 387.7, ancho: 462 },
  ubicacion: { x: 232, y: 361.3, ancho: 462, segundaLinea: 342 },
  claseNegocio: { x: 81, ancho: 165 },
  actividadPrincipal: { x: 257.5, ancho: 243 },
  rtnRtm: { x: 516.7, ancho: 190 },
  datosGenerales: { y: 268, lineaSuperior: 273, lineaInferior: 263 },
  fechaExpedicion: { x: 80, y: 222, tamano: 13 },
  qr: { x: 662, y: 49, tamano: 76 },
  leyendaQr: { xDerecha: 655, y: [69, 61, 53] },
} as const;

const TAMANO_VALOR = 11;
const TAMANO_MINIMO = 7.5;
const TAMANO_DATO_GENERAL = 10.5;
const TAMANO_DATO_GENERAL_DOS_LINEAS = 9;
const COLOR_TEXTO = rgb(0.06, 0.09, 0.16);
const COLOR_NUMERO = rgb(0.72, 0.07, 0.07);
const MM_A_PT = 72 / 25.4;

export type ContenidoPermisoImpreso = {
  numero: string;
  nombreNegocio: string;
  propietario: string;
  ubicacion: string;
  claseNegocio: string;
  actividadPrincipal: string;
  rtnRtm: string;
  /** Fecha ya formateada, p. ej. "8 DE DICIEMBRE 2026". */
  fechaExpedicion: string;
  urlVerificacion: string;
};

export type OpcionesImpresionPermiso = {
  /** + mueve a la derecha, − a la izquierda. */
  ajusteHorizontalMm?: number;
  /** + mueve hacia abajo, − hacia arriba. */
  ajusteVerticalMm?: number;
  /** PDF del diseño: si se envía, se dibuja de fondo (vista previa). */
  plantilla?: Uint8Array | ArrayBuffer;
};

const EQUIVALENCIAS: Record<string, string> = {
  "‘": "'", "’": "'", "“": '"', "”": '"',
  "–": "-", "—": "-", "…": "...", " ": " ",
};

/** Deja solo caracteres que las fuentes estándar del PDF pueden codificar. */
export function textoImprimible(valor: string): string {
  return Array.from(String(valor ?? ""))
    .map((caracter) => {
      if (EQUIVALENCIAS[caracter]) return EQUIVALENCIAS[caracter];
      const codigo = caracter.codePointAt(0) ?? 0;
      if (codigo >= 0x20 && codigo <= 0x7e) return caracter;
      if (codigo >= 0xa1 && codigo <= 0xff) return caracter;
      const base = caracter.normalize("NFD").replace(/[̀-ͯ]/g, "");
      return /^[\x20-\x7e]$/.test(base) ? base : "";
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

/** Tamaño mayor (≤ tamaño) con el que el texto cabe en el ancho. */
export function ajustarTamano(
  fuente: PDFFont,
  texto: string,
  ancho: number,
  tamano: number,
  minimo = TAMANO_MINIMO
): number {
  let actual = tamano;
  while (actual > minimo && fuente.widthOfTextAtSize(texto, actual) > ancho) {
    actual = Math.round((actual - 0.25) * 100) / 100;
  }
  return actual;
}

/** Divide en líneas que caben en el ancho; la última se recorta con "…". */
export function dividirEnLineas(
  fuente: PDFFont,
  texto: string,
  ancho: number,
  tamano: number,
  maximoLineas: number
): string[] {
  const palabras = texto.split(" ").filter(Boolean);
  const lineas: string[] = [];
  let actual = "";

  for (const palabra of palabras) {
    const prueba = actual ? `${actual} ${palabra}` : palabra;
    if (fuente.widthOfTextAtSize(prueba, tamano) <= ancho || !actual) {
      actual = prueba;
    } else {
      lineas.push(actual);
      actual = palabra;
    }
  }
  if (actual) lineas.push(actual);

  if (lineas.length <= maximoLineas) {
    return lineas.map((linea) => recortar(fuente, linea, ancho, tamano));
  }

  const visibles = lineas.slice(0, maximoLineas);
  const resto = lineas.slice(maximoLineas - 1).join(" ");
  visibles[maximoLineas - 1] = recortar(fuente, resto, ancho, tamano);
  return visibles.map((linea) => recortar(fuente, linea, ancho, tamano));
}

function recortar(fuente: PDFFont, texto: string, ancho: number, tamano: number) {
  if (fuente.widthOfTextAtSize(texto, tamano) <= ancho) return texto;
  let recortado = texto;
  while (recortado && fuente.widthOfTextAtSize(`${recortado}...`, tamano) > ancho) {
    recortado = recortado.slice(0, -1);
  }
  return `${recortado.trimEnd()}...`;
}

type Lienzo = {
  pagina: PDFPage;
  dx: number;
  dy: number;
};

function escribir(
  lienzo: Lienzo,
  texto: string,
  x: number,
  y: number,
  fuente: PDFFont,
  tamano: number,
  color = COLOR_TEXTO
) {
  if (!texto) return;
  lienzo.pagina.drawText(texto, {
    x: x + lienzo.dx,
    y: y + lienzo.dy,
    size: tamano,
    font: fuente,
    color,
  });
}

function escribirEnUnaLinea(
  lienzo: Lienzo,
  texto: string,
  campo: { x: number; y: number; ancho: number },
  fuente: PDFFont
) {
  const tamano = ajustarTamano(fuente, texto, campo.ancho, TAMANO_VALOR);
  const linea = recortar(fuente, texto, campo.ancho, tamano);
  escribir(lienzo, linea, campo.x, campo.y, fuente, tamano);
}

function escribirDatoGeneral(
  lienzo: Lienzo,
  texto: string,
  campo: { x: number; ancho: number },
  fuente: PDFFont
) {
  const { y, lineaSuperior, lineaInferior } = DISENO_PERMISO.datosGenerales;
  if (fuente.widthOfTextAtSize(texto, TAMANO_DATO_GENERAL) <= campo.ancho) {
    escribir(lienzo, texto, campo.x, y, fuente, TAMANO_DATO_GENERAL);
    return;
  }
  const lineas = dividirEnLineas(
    fuente,
    texto,
    campo.ancho,
    TAMANO_DATO_GENERAL_DOS_LINEAS,
    2
  );
  if (lineas.length === 1) {
    escribir(lienzo, lineas[0], campo.x, y, fuente, TAMANO_DATO_GENERAL_DOS_LINEAS);
    return;
  }
  escribir(lienzo, lineas[0], campo.x, lineaSuperior, fuente, TAMANO_DATO_GENERAL_DOS_LINEAS);
  escribir(lienzo, lineas[1], campo.x, lineaInferior, fuente, TAMANO_DATO_GENERAL_DOS_LINEAS);
}

function dibujarQr(lienzo: Lienzo, url: string) {
  const { x, y, tamano } = DISENO_PERMISO.qr;
  const qr = QRCode.create(url, { errorCorrectionLevel: "M" });
  const modulos = qr.modules.size;
  const lado = tamano / modulos;
  const negro = rgb(0, 0, 0);

  for (let fila = 0; fila < modulos; fila += 1) {
    let inicio = -1;
    // Agrupa módulos oscuros contiguos de la fila en un solo rectángulo.
    for (let columna = 0; columna <= modulos; columna += 1) {
      const oscuro = columna < modulos && qr.modules.get(fila, columna);
      if (oscuro && inicio < 0) inicio = columna;
      if (!oscuro && inicio >= 0) {
        lienzo.pagina.drawRectangle({
          x: x + inicio * lado + lienzo.dx,
          y: y + tamano - (fila + 1) * lado + lienzo.dy,
          width: (columna - inicio) * lado,
          height: lado,
          color: negro,
        });
        inicio = -1;
      }
    }
  }
}

export async function generarPermisosOperacionPdf(
  permisos: ContenidoPermisoImpreso[],
  opciones: OpcionesImpresionPermiso = {}
): Promise<Uint8Array> {
  if (permisos.length === 0) {
    throw new Error("No hay permisos para imprimir.");
  }

  const documento = await PDFDocument.create();
  documento.setTitle(
    permisos.length === 1
      ? `Permiso de operación ${permisos[0].numero}`
      : "Permisos de operación"
  );
  documento.setCreator("Municipalidad de Talanga");

  const regular = await documento.embedFont(StandardFonts.Helvetica);
  const negrita = await documento.embedFont(StandardFonts.HelveticaBold);
  const fondo = opciones.plantilla
    ? (await documento.embedPdf(opciones.plantilla, [0]))[0]
    : null;

  const dx = (opciones.ajusteHorizontalMm ?? 0) * MM_A_PT;
  const dy = -(opciones.ajusteVerticalMm ?? 0) * MM_A_PT;

  for (const permiso of permisos) {
    const pagina = documento.addPage([PAGINA_PERMISO.ancho, PAGINA_PERMISO.alto]);
    if (fondo) {
      pagina.drawPage(fondo, {
        x: 0,
        y: 0,
        width: PAGINA_PERMISO.ancho,
        height: PAGINA_PERMISO.alto,
      });
    }

    const lienzo: Lienzo = { pagina, dx, dy };
    const d = DISENO_PERMISO;

    const numero = textoImprimible(permiso.numero);
    const anchoNumero = negrita.widthOfTextAtSize(numero, d.numero.tamano);
    escribir(
      lienzo,
      numero,
      d.numero.centroX - anchoNumero / 2,
      d.numero.y,
      negrita,
      d.numero.tamano,
      COLOR_NUMERO
    );

    escribirEnUnaLinea(lienzo, textoImprimible(permiso.nombreNegocio), d.nombreNegocio, negrita);
    escribirEnUnaLinea(lienzo, textoImprimible(permiso.propietario), d.propietario, negrita);

    const ubicacion = textoImprimible(permiso.ubicacion);
    const lineasUbicacion = dividirEnLineas(negrita, ubicacion, d.ubicacion.ancho, TAMANO_VALOR, 2);
    escribir(lienzo, lineasUbicacion[0] ?? "", d.ubicacion.x, d.ubicacion.y, negrita, TAMANO_VALOR);
    escribir(lienzo, lineasUbicacion[1] ?? "", d.ubicacion.x, d.ubicacion.segundaLinea, negrita, TAMANO_VALOR);

    escribirDatoGeneral(lienzo, textoImprimible(permiso.claseNegocio), d.claseNegocio, negrita);
    escribirDatoGeneral(lienzo, textoImprimible(permiso.actividadPrincipal), d.actividadPrincipal, negrita);
    escribirDatoGeneral(lienzo, textoImprimible(permiso.rtnRtm), d.rtnRtm, negrita);

    escribir(
      lienzo,
      textoImprimible(permiso.fechaExpedicion),
      d.fechaExpedicion.x,
      d.fechaExpedicion.y,
      negrita,
      d.fechaExpedicion.tamano
    );

    dibujarQr(lienzo, permiso.urlVerificacion);
    const leyenda = ["VERIFIQUE LA", "AUTENTICIDAD", "ESCANEANDO"];
    leyenda.forEach((linea, indice) => {
      const ancho = regular.widthOfTextAtSize(linea, 6);
      escribir(lienzo, linea, d.leyendaQr.xDerecha - ancho, d.leyendaQr.y[indice], regular, 6);
    });
  }

  return documento.save();
}
