import assert from "node:assert/strict";
import test from "node:test";
import {
  OPCIONES_RESUMEN_PREDETERMINADAS,
  construirEjecucionesOrden,
  normalizarOpcionesResumen,
} from "./resumen-renglones-orden.ts";

const n = (codigo, nombre) => ({ codigo, nombre });
const vial = {
  programa: n("11", "Infraestructura"),
  subprograma: n("01", "Red vial"),
  proyecto: n("001", "Mejoramiento de vías"),
  actividad: n("002", "Mantenimiento vial"),
};
const conObra = { ...vial, obra: n("005", "Pavimentación El Centro") };
const partida = (niveles, codigoPresupuestario, objeto, descripcionObjeto, monto) => ({
  niveles,
  codigoPresupuestario,
  objeto,
  descripcionObjeto,
  monto,
});

test("cada ejecución conserva su estructura completa y se ordena por código", () => {
  const ejecuciones = construirEjecucionesOrden([
    partida(conObra, "11-01-001-002-005-35200", "35200", "Cemento", 45230.5),
    partida(vial, "11-01-001-002-000-35500", "35500", "Combustibles", 3200),
  ]);

  assert.deepEqual(ejecuciones.map((e) => [e.codigoPresupuestario, e.monto]), [
    ["11-01-001-002-000-35500", 3200],
    ["11-01-001-002-005-35200", 45230.5],
  ]);
  assert.deepEqual(
    ejecuciones[1].niveles.map((nivel) => [nivel.nivel, nivel.codigoRuta, nivel.nombre]),
    [
      ["programa", "11", "Infraestructura"],
      ["subprograma", "11-01", "Red vial"],
      ["proyecto", "11-01-001", "Mejoramiento de vías"],
      ["actividad", "11-01-001-002", "Mantenimiento vial"],
      ["obra", "11-01-001-002-005", "Pavimentación El Centro"],
    ]
  );
  // Sin obra registrada, la ejecución solo trae los niveles que tiene.
  assert.equal(ejecuciones[0].niveles.length, 4);
});

test("suma en centavos las ejecuciones con la misma estructura y código", () => {
  const ejecuciones = construirEjecucionesOrden([
    partida(conObra, "11-01-001-002-005-35200", "35200", "Cemento", "1000.10"),
    partida(conObra, "11-01-001-002-005-35200", "35200", "Cemento", 0.2),
    partida(vial, "11-01-001-002-005-35200", "35200", "Cemento", 5),
  ]);
  assert.deepEqual(ejecuciones.map((e) => e.monto).sort((a, b) => a - b), [5, 1000.3]);
});

test("omite ejecuciones anuladas y no repite el código como nombre", () => {
  const ejecuciones = construirEjecucionesOrden([
    partida({ actividad: n("004", "004") }, "A", "11100", "Sueldos", 10),
    partida(vial, "B", "35500", "Combustibles", 100),
    partida(vial, "B", "35500", "Combustibles", -100),
  ]);
  assert.equal(ejecuciones.length, 1);
  assert.deepEqual(ejecuciones[0].niveles, [{ nivel: "actividad", codigo: "004", codigoRuta: "004", nombre: "" }]);
});

test("identifica renglones sin descripción ni objeto", () => {
  const [ejecucion] = construirEjecucionesOrden([partida({}, "X-1", "", "", 300)]);
  assert.equal(ejecucion.descripcion, "Renglón sin identificar");
  assert.deepEqual(ejecucion.niveles, []);
});

test("los identificadores son estables entre construcciones", () => {
  const datos = [partida(conObra, "C", "35200", "Cemento", 1)];
  assert.equal(construirEjecucionesOrden(datos)[0].id, construirEjecucionesOrden(datos)[0].id);
});

test("rechaza montos que no son números", () => {
  assert.throws(() => construirEjecucionesOrden([partida({}, "A", "", "", "abc")]), /monto inválido/);
});

test("recupera opciones guardadas e ignora valores dañados", () => {
  assert.deepEqual(normalizarOpcionesResumen("basura"), OPCIONES_RESUMEN_PREDETERMINADAS);
  const opciones = normalizarOpcionesResumen({ niveles: ["obra", "programa", "x"], secciones: { firma: false, codigos: "no" } });
  assert.deepEqual(opciones.niveles, ["programa", "obra"]);
  assert.equal(opciones.secciones.firma, false);
  assert.equal(opciones.secciones.codigos, true);
});
