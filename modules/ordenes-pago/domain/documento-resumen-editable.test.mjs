import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { PDFDocument } from "pdf-lib";
import {
  NIVELES_ESTRUCTURA,
  OPCIONES_RESUMEN_PREDETERMINADAS,
  construirEjecucionesOrden,
} from "./resumen-renglones-orden.ts";
import {
  aplicarEdiciones,
  claveNivel,
  claveTexto,
  contarEdiciones,
  interpretarMonto,
  normalizarEdiciones,
  sinEdiciones,
} from "./documento-resumen-editable.ts";
import { generarResumenRenglonesOrdenPdf } from "./resumen-renglones-orden-pdf.ts";

const n = (codigo, nombre) => ({ codigo, nombre });
const vial = {
  programa: n("11", "Infraestructura"),
  subprograma: n("01", "Red vial"),
  proyecto: n("001", "Mejoramiento de vías"),
  actividad: n("002", "Mantenimiento vial"),
};
const conObra = { ...vial, obra: n("005", "Pavimentación El Centro") };
const administracion = {
  programa: n("01", "Administración"),
  subprograma: n("02", "Servicios generales"),
  proyecto: n("000", "Gestión"),
  actividad: n("001", "Oficinas"),
};
const partida = (niveles, codigo, objeto, descripcion, monto) => ({
  niveles,
  codigoPresupuestario: codigo,
  objeto,
  descripcionObjeto: descripcion,
  monto,
});

const base = (partidas = [
  partida(conObra, "11-01-001-002-005-35200", "35200", "Cemento", 45230.5),
  partida(conObra, "11-01-001-002-005-34600", "34600", "Arena", 12000),
  partida(vial, "11-01-001-002-000-35500", "35500", "Combustibles", 3200),
  partida(administracion, "01-02-000-001-000-11100", "11100", "Sueldos", 8500),
]) => ({
  noOrden: "1234",
  encabezado: "Resumen de ejecución presupuestaria",
  titulo: "Orden de pago No. 1234",
  campos: [
    { id: "fecha", etiqueta: "Fecha", valor: "10/11/2026", destacado: false },
    { id: "descripcion", etiqueta: "Descripción", valor: "Compra de materiales", destacado: false },
    { id: "beneficiarios", etiqueta: "Beneficiario", valor: "Ferretería Talanga", destacado: false },
    { id: "monto", etiqueta: "Monto del egreso", valor: "L 70,000.00", destacado: true },
  ],
  ejecuciones: construirEjecucionesOrden(partidas),
  montoEgreso: 70000,
  firmante: "Juan Carlos Escoto",
  cargo: "Jefe de Presupuesto",
  pie: "Municipalidad de Talanga",
  fechaEmision: "12/11/2026",
});

const todos = [...NIVELES_ESTRUCTURA];
const secciones = OPCIONES_RESUMEN_PREDETERMINADAS.secciones;
const aplicar = (doc, cambios = {}, niveles = todos) =>
  aplicarEdiciones(doc, { ...sinEdiciones(), ...cambios }, niveles, secciones);
const buscar = (doc, descripcion) => doc.ejecuciones.find((e) => e.descripcion === descripcion);

test("cada ejecución elige sus propios niveles, sin afectar a las demás", () => {
  const original = base();
  const cemento = buscar(original, "Cemento");
  const combustible = buscar(original, "Combustibles");
  const documento = aplicar(original, {
    niveles: { [cemento.id]: ["programa", "obra"], [combustible.id]: ["subprograma", "actividad"] },
  });

  assert.deepEqual(buscar(documento, "Cemento").niveles.map((n) => n.nivel), ["programa", "obra"]);
  assert.deepEqual(buscar(documento, "Combustibles").niveles.map((n) => n.nivel), ["subprograma", "actividad"]);
  // Las demás usan los niveles comunes.
  assert.equal(buscar(documento, "Arena").niveles.length, 5);
  assert.equal(buscar(documento, "Arena").nivelesPropios, false);
  assert.equal(buscar(documento, "Cemento").nivelesPropios, true);
});

test("los niveles comunes solo se aplican a ejecuciones sin selección propia", () => {
  const original = base();
  const cemento = buscar(original, "Cemento");
  const documento = aplicar(original, { niveles: { [cemento.id]: ["obra"] } }, ["actividad"]);
  assert.deepEqual(buscar(documento, "Cemento").niveles.map((n) => n.nivel), ["obra"]);
  assert.deepEqual(buscar(documento, "Sueldos").niveles.map((n) => n.nivel), ["actividad"]);
  // Sin ningún nivel, la ejecución queda solo con su renglón.
  assert.deepEqual(aplicar(original, {}, []).ejecuciones.every((e) => e.niveles.length === 0), true);
});

test("cada ejecución repite su estructura aunque coincida con la anterior", () => {
  const documento = aplicar(base());
  const conInfraestructura = documento.ejecuciones.filter((e) => e.niveles[0]?.nombre === "Infraestructura");
  assert.equal(conInfraestructura.length, 3);
});

test("edita textos de una ejecución y de sus niveles de forma independiente", () => {
  const original = base();
  const cemento = buscar(original, "Cemento");
  const arena = buscar(original, "Arena");
  const documento = aplicar(original, {
    textos: {
      [claveTexto(cemento.id, "descripcion")]: "Cemento gris tipo I",
      [claveNivel(cemento.id, "obra", "nombre")]: "Pavimentación calle principal",
      [claveTexto("documento", "titulo")]: "Orden 1234 — Pavimentación",
      [claveTexto("campo-descripcion", "valor")]: "Texto corregido",
    },
    observacion: "Pendiente factura final.",
  });

  const editado = documento.ejecuciones.find((e) => e.id === cemento.id);
  assert.equal(editado.descripcion, "Cemento gris tipo I");
  assert.equal(editado.niveles.find((n) => n.nivel === "obra").nombre, "Pavimentación calle principal");
  // La misma obra en otra ejecución conserva su nombre.
  assert.equal(documento.ejecuciones.find((e) => e.id === arena.id).niveles.find((n) => n.nivel === "obra").nombre, "Pavimentación El Centro");
  assert.equal(documento.titulo, "Orden 1234 — Pavimentación");
  assert.equal(documento.campos.find((c) => c.id === "descripcion").valor, "Texto corregido");
  assert.equal(documento.observacion, "Pendiente factura final.");
});

test("editar el monto o quitar una ejecución recalcula el total", () => {
  const original = base();
  assert.equal(aplicar(original).totalEjecutado, 68930.5);

  const cemento = buscar(original, "Cemento");
  const sueldos = buscar(original, "Sueldos");
  const documento = aplicar(original, { montos: { [cemento.id]: 40000 }, eliminados: [sueldos.id] });
  assert.equal(documento.ejecuciones.find((e) => e.id === cemento.id).monto, 40000);
  assert.equal(documento.ejecuciones.length, 3);
  assert.equal(documento.totalEjecutado, 55200);
});

test("interpreta montos escritos con o sin formato", () => {
  assert.equal(interpretarMonto("L 1,234.50"), 1234.5);
  assert.equal(interpretarMonto("1234.567"), 1234.57);
  assert.equal(interpretarMonto(" 500 "), 500);
  assert.equal(interpretarMonto(".5"), 0.5);
  assert.equal(interpretarMonto(""), null);
  assert.equal(interpretarMonto("12a"), null);
  assert.equal(interpretarMonto("1.2.3"), null);
});

test("recupera ediciones guardadas e ignora valores dañados", () => {
  assert.deepEqual(normalizarEdiciones(null), sinEdiciones());
  const recuperadas = normalizarEdiciones({
    textos: { a: "x", b: 3 },
    montos: { m: 5, n: "9", o: Infinity },
    niveles: { e: ["obra", "x", "programa"], f: "obra" },
    eliminados: ["z", 4],
    observacion: 7,
  });
  assert.deepEqual(recuperadas, {
    textos: { a: "x" },
    montos: { m: 5 },
    niveles: { e: ["programa", "obra"] },
    eliminados: ["z"],
    observacion: "",
  });
  assert.equal(contarEdiciones({ ...recuperadas, observacion: " nota " }), 5);
});

const membrete = await sharp(await readFile(new URL("../../../public/membrete.svg", import.meta.url))).resize({ width: 2400 }).png().toBuffer();
const pdf = async (documento) => PDFDocument.load(await generarResumenRenglonesOrdenPdf(documento, membrete));

test("genera el PDF en una página carta con niveles por ejecución", async () => {
  const original = base();
  const cemento = buscar(original, "Cemento");
  const resultado = await pdf(aplicar(original, { niveles: { [cemento.id]: ["programa", "obra"] } }, ["actividad"]));
  assert.equal(resultado.getPageCount(), 1);
  assert.deepEqual(resultado.getPage(0).getSize(), { width: 612, height: 792 });
});

test("genera el PDF sin ejecuciones y con todas las secciones ocultas", async () => {
  const sinNada = Object.fromEntries(Object.keys(secciones).map((k) => [k, false]));
  const documento = aplicarEdiciones(base([]), sinEdiciones(), todos, sinNada);
  assert.equal((await pdf(documento)).getPageCount(), 1);
});

test("continúa en otra página cuando hay muchas ejecuciones o una observación larga", async () => {
  const muchas = Array.from({ length: 40 }, (_, i) =>
    partida(conObra, `11-01-001-002-005-${30000 + i}`, String(30000 + i), "Productos de cemento, asbesto y yeso", 125.5)
  );
  assert.ok((await pdf(aplicar(base(muchas)))).getPageCount() > 1);
  assert.ok((await pdf(aplicar(base(), { observacion: "Observación de prueba. ".repeat(150) }))).getPageCount() > 1);
});
