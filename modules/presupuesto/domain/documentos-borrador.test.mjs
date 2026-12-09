import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// El dominio importa la presentación con el alias «@/» de Next; aquí se resuelve a la raíz del proyecto.
const raiz = new URL("../../../", import.meta.url);
registerHooks({
  resolve: (especificador, contexto, siguiente) => siguiente(especificador.startsWith("@/") ? new URL(`${especificador.slice(2)}.ts`, raiz).href : especificador, contexto),
});
const { actaBorradorHtml, actaBorradorParrafos, construirDocumentoBorrador, informeBorradorHtml, montoEnLetras, numeroEnLetras } = await import("./documentos-borrador.ts");

function datos() {
  return {
    borrador: { id: "b", anio: 2027, estado: "BORRADOR" },
    programas: [{ id: "p15", codigo: "15", nombre: "Infraestructura" }, { id: "p1", codigo: "01", nombre: "Actividades municipales" }],
    subprogramas: [{ id: "s", programa_id: "p15", codigo: "15 2", nombre: "Infraestructura vial" }, { id: "s1", programa_id: "p1", codigo: "01 0", nombre: "Sin subprograma" }],
    proyectos: [{ id: "py", subprograma_id: "s", codigo: "15 2 1", nombre: "Proyecto - Calle Real" }, { id: "py1", subprograma_id: "s1", codigo: "01 0 0", nombre: "Sin proyecto" }],
    actividades: [{ id: "a", proyecto_id: "py", codigo: "15 2 1 0", nombre: "Sin actividad" }, { id: "a1", proyecto_id: "py1", codigo: "01 0 0 1", nombre: "Corporación municipal" }, { id: "a2", proyecto_id: "py1", codigo: "01 0 0 2", nombre: "Vacía" }],
    obras: [{ id: "o", actividad_id: "a", codigo: "15 2 1 0 1", nombre: "Proyecto - Calle Real" }, { id: "o1", actividad_id: "a1", codigo: "01 0 0 1 0", nombre: "Sin obra" }, { id: "o2", actividad_id: "a2", codigo: "01 0 0 2 0", nombre: "Sin obra" }],
    codigos: [
      { id: "c", obra_id: "o", codigo: "15 2 1 0 1 47210 15-013-01 20", objeto: "47210", fuente: "15-013-01", tipo_inversion: "20", monto: "600.10" },
      { id: "c1", obra_id: "o1", codigo: "01 0 0 1 0 11800 11-001-01 10", objeto: "11800", fuente: "11-001-01", tipo_inversion: "10", monto: "399.90" },
      { id: "c2", obra_id: "o1", codigo: "01 0 0 1 0 14200 11-001-01 10", objeto: "14200", fuente: "11-001-01", tipo_inversion: "10", monto: "0" },
    ],
    topes: [],
    controlTechos: [
      { fuente: "11-001-01", nivel_aplicacion: "programa", id_nivel: "15", porcentaje_tope: "75.00", monto_permitido: "299.93" },
      { fuente: "11-001-01", nivel_aplicacion: "tipo_inversion", id_nivel: "10", porcentaje_tope: "25.00", monto_permitido: "99.98" },
      { fuente: "15-013-01", nivel_aplicacion: "tipo_inversion", id_nivel: "20", porcentaje_tope: "50.00", monto_permitido: "300.06" },
      { fuente: "15-013-01", nivel_aplicacion: "tipo_inversion", id_nivel: "10", porcentaje_tope: "50.00", monto_permitido: "300.06" },
    ],
    objetosGasto: [{ id: "10000", nombre: "10000 - SERVICIOS PERSONALES" }, { id: "40000", nombre: "40000 - BIENES CAPITALIZABLES" }, { id: "11800", nombre: "11800 - Dietas" }, { id: "47210", nombre: "47210 - Construcciones" }],
    rubrosIngresos: [{ codigo: "11111001", descripcion: "Bienes inmuebles" }, { codigo: "888888", descripcion: "Prueba" }],
    ingresos: [{ codigo_saft: "11111001", presupuesto_proyectado: "600.12" }, { codigo_saft: "888888", presupuesto_proyectado: 0 }],
    fuentes: [{ id: "f", fuente: "11-001-01", monto_base: "399.90" }, { id: "p", fuente: "15-013-01", monto_base: "600.12" }],
  };
}

test("escribe números y montos en letras como en las actas", () => {
  assert.equal(numeroEnLetras(2027), "dos mil veintisiete");
  assert.equal(numeroEnLetras(100), "cien");
  assert.equal(numeroEnLetras(101_021), "ciento un mil veintiuno");
  assert.equal(numeroEnLetras(21_000_000), "veintiún millones");
  assert.equal(montoEnLetras(79_603_461.67), "SETENTA Y NUEVE MILLONES SEISCIENTOS TRES MIL CUATROCIENTOS SESENTA Y UN LEMPIRAS CON 67/100");
  assert.equal(montoEnLetras(1), "UN LEMPIRA CON 00/100");
  assert.equal(montoEnLetras(1_000_000), "UN MILLÓN DE LEMPIRAS CON 00/100");
  assert.equal(montoEnLetras(216.5), "DOSCIENTOS DIECISÉIS LEMPIRAS CON 50/100");
});

test("omite niveles de relleno y nombres repetidos, ramas vacías y renglones en cero", () => {
  const documento = construirDocumentoBorrador(datos());
  const [municipales, infraestructura] = documento.programas;
  assert.equal(municipales.codigo, "01");
  assert.deepEqual(municipales.hijos.map((nivel) => [nivel.tipo, nivel.codigo, nivel.nombre, nivel.monto]), [["actividad", "01 0 0 1", "Corporación municipal", 399.9]]);
  assert.deepEqual(municipales.hijos[0].renglones.map((renglon) => [renglon.descripcion, renglon.monto]), [["Dietas", 399.9]]);
  // La obra repite el nombre del proyecto: sus renglones quedan en el proyecto.
  const [vial] = infraestructura.hijos;
  assert.deepEqual(vial.hijos.map((nivel) => [nivel.tipo, nivel.codigo, nivel.nombre, nivel.renglones.length]), [["proyecto", "15 2 1", "Calle Real", 1]]);
  assert.equal(documento.renglonesEnCero, 1);
  assert.equal(documento.totalEgresos, 1000);
  assert.equal(documento.totalIngresos, 1000.02);
});

test("resume por fuente, tipo de gasto y grupo del objeto", () => {
  const documento = construirDocumentoBorrador(datos());
  assert.deepEqual(documento.porFuente.map((fila) => [fila.codigo, fila.ingreso, fila.monto]), [["11-001-01", 399.9, 399.9], ["15-013-01", 600.12, 600.1]]);
  assert.deepEqual(documento.porTipo.map((fila) => [fila.nombre, fila.monto]), [["Gasto corriente", 399.9], ["Gasto de capital", 600.1]]);
  assert.deepEqual(documento.porGrupo.map((fila) => [fila.codigo, fila.nombre, fila.monto]), [["10000", "Servicios personales", 399.9], ["40000", "Bienes capitalizables", 600.1]]);
});

test("el acta transcribe cada código con su fuente y tipo, y señala el desbalance", () => {
  const documento = construirDocumentoBorrador(datos());
  const html = actaBorradorParrafos(documento).map((bloque) => bloque.html).join("\n");
  // Códigos y montos no se parten entre líneas.
  assert.match(html, /código 01 0 0 1 0 11800 11-001-01 10, Dietas/);
  assert.match(html, /L 399\.90/);
  const texto = html.replaceAll(" ", " ");
  assert.match(texto, /Actividad 01 0 0 1, Corporación municipal:<\/strong> L 399\.90, asignados en el código 01 0 0 1 0 11800 11-001-01 10, Dietas, transferencias del Gobierno Central, gasto corriente, L 399\.90\./);
  // Los ingresos se resumen por fondo y sus techos (tipo de gasto primero), sin el desglose de rubros.
  assert.match(texto, /Fuente 11-001-01, Transferencias del Gobierno Central:<\/strong> TRESCIENTOS NOVENTA Y NUEVE LEMPIRAS CON 90\/100 \(L 399\.90\), distribuidos en los techos siguientes: gasto corriente \(tipo 10\), 25 %, L 99\.98; y programa 15, Infraestructura, 75 %, L 299\.93\./);
  assert.match(texto, /Fuente 15-013-01, Fondos propios:<\/strong> .*: gasto corriente \(tipo 10\), 50 %, L 300\.06; y gasto de capital \(tipo 20\), 50 %, L 300\.06\./);
  assert.doesNotMatch(texto, /rubro|11111001/);
  assert.match(texto, /quedan L 0\.02 de ingresos por asignar/);
  assert.match(actaBorradorHtml(documento), /^<!doctype html>/);
});

test("el informe escapa los textos del borrador", () => {
  const data = datos();
  data.programas[1].nombre = "Actividades <municipales>";
  const html = informeBorradorHtml(construirDocumentoBorrador(data), new Date(2026, 11, 7));
  assert.match(html, /Actividades &lt;municipales&gt;/);
  assert.match(html, /size: letter portrait/);
});
