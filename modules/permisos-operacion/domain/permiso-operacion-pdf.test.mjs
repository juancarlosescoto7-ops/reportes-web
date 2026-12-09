import assert from "node:assert/strict";
import test from "node:test";

import { PDFDocument, StandardFonts } from "pdf-lib";

import {
  ajustarTamano,
  dividirEnLineas,
  generarPermisosOperacionPdf,
  textoImprimible,
} from "./permiso-operacion-pdf.ts";

const PERMISO = {
  numero: "N°0001",
  nombreNegocio: "Pulpería “La Bendición” — Talanga",
  propietario: "María Fernanda López Zelaya",
  ubicacion: "Barrio El Centro, una cuadra al sur del parque central, frente a la farmacia San José",
  claseNegocio: "Comercial",
  actividadPrincipal: "Venta de abarrotes, granos básicos y productos de consumo diario",
  rtnRtm: "08011990123456",
  fechaExpedicion: "8 DE DICIEMBRE 2026",
  urlVerificacion: "https://sistema.talanga.hn/verificar-permiso/0123456789abcdef0123",
};

test("normaliza el texto a caracteres imprimibles en mayúsculas", () => {
  assert.equal(textoImprimible("  Pulpería  “Ñandú” — ok "), 'PULPERÍA "ÑANDÚ" - OK');
  assert.equal(textoImprimible("Café 😀 Ł ñ"), "CAFÉ Ñ");
  assert.equal(textoImprimible("N°0001"), "N°0001");
});

test("reduce el tamaño y divide en líneas sin exceder el ancho", async () => {
  const documento = await PDFDocument.create();
  const fuente = await documento.embedFont(StandardFonts.HelveticaBold);
  const largo = "VENTA DE ABARROTES, GRANOS BÁSICOS Y PRODUCTOS DE CONSUMO DIARIO";

  const tamano = ajustarTamano(fuente, largo, 200, 11);
  assert.ok(tamano < 11 && tamano >= 7.5);

  const lineas = dividirEnLineas(fuente, `${largo} ${largo} ${largo}`, 200, 9, 2);
  assert.equal(lineas.length, 2);
  for (const linea of lineas) assert.ok(fuente.widthOfTextAtSize(linea, 9) <= 200);
  assert.ok(lineas[1].endsWith("..."));
});

test("genera una página carta horizontal por permiso", async () => {
  const bytes = await generarPermisosOperacionPdf([PERMISO, { ...PERMISO, numero: "N°0002" }], {
    ajusteHorizontalMm: 2,
    ajusteVerticalMm: -1.5,
  });
  const documento = await PDFDocument.load(bytes);
  assert.equal(documento.getPageCount(), 2);
  const { width, height } = documento.getPage(0).getSize();
  assert.deepEqual([width, height], [792, 612]);
});

test("rechaza imprimir una lista vacía", async () => {
  await assert.rejects(() => generarPermisosOperacionPdf([]), /No hay permisos/);
});
