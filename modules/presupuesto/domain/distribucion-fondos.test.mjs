import test from "node:test";
import assert from "node:assert/strict";
import { distribuirFondos } from "./distribucion-fondos.ts";

const nodo = (id, codigo, nombre, monto, hijos = [], nivel) => ({ id, codigo, nombre, monto, hijos, nivel });
const renglon = (id, monto) => nodo(id, id, id, monto, [], "renglon");

function datos(ingresos = [nodo("fuente:T", "T", "Transferencias", 1000), nodo("fuente:P", "P", "Fondos propios", 800), nodo("fuente:O", "O", "Sin uso", 0)]) {
  const gastos = [
    nodo("p1", "01", "Administración", 500, [nodo("a1", "01 0 0 1", "Catastro", 500, [renglon("a", 300.1), renglon("b", 199.9)], "actividad")], "programa"),
    nodo("p11", "11", "Social", 900, [
      nodo("s1", "11 1", "Salud", 700, [nodo("o1", "11 1 1", "Clínica", 700, [renglon("c", 600.05), renglon("d", 99.95)], "obra")], "subprograma"),
      nodo("s2", "11 2", "Educación", 200, [nodo("o2", "11 2 1", "Aula", 200, [renglon("e", 200)], "obra")], "subprograma"),
    ], "programa"),
  ];
  return distribuirFondos(ingresos, gastos, [{ id: "a", fuente: "T" }, { id: "b", fuente: "P" }, { id: "c", fuente: "T" }, { id: "d", fuente: "P" }, { id: "e", fuente: "T" }], "P");
}

test("cada fuente muestra su ingreso y su reparto por programa, con los propios primero", () => {
  const [propios, transferencias, ...otras] = datos();
  assert.deepEqual([propios.nombre, propios.ingreso, propios.programas.map((item) => [item.codigo, item.monto])], ["Fondos propios", 800, [["", 199.9], ["11", 99.95]]]);
  assert.deepEqual([transferencias.ingreso, transferencias.programas.map((item) => [item.codigo, item.monto])], [1000, [["", 300.1], ["11", 800.05]]]);
  assert.deepEqual(otras, []);
});

test("los subprogramas suman lo del programa y solo aparecen si reciben de la fuente", () => {
  const [propios, transferencias] = datos();
  assert.deepEqual(propios.programas[1].hijos.map((item) => [item.nombre, item.monto]), [["Salud", 99.95]]);
  assert.deepEqual(transferencias.programas[1].hijos.map((item) => [item.nombre, item.monto]), [["Salud", 600.05], ["Educación", 200]]);
});

test("los ids no se repiten entre fuentes ni con el árbol de gastos", () => {
  const ids = datos().flatMap((fuente) => fuente.programas.flatMap((programa) => [programa.id, ...programa.hijos.map((sub) => sub.id)]));
  assert.equal(new Set([...ids, "p1", "p11", "s1", "s2"]).size, ids.length + 4);
});

test("muestra una fuente con gasto aunque no tenga ingreso registrado", () => {
  const [propios, transferencias] = datos([]);
  assert.deepEqual([propios.fuente, propios.ingreso, transferencias.nombre], ["P", null, "Fuente T"]);
});

test("los programas de funcionamiento se agrupan en una sola fila que los contiene", () => {
  const gastos = ["01", "03", "06", "11"].map((codigo, indice) => nodo(`p${codigo}`, codigo, `Programa ${codigo}`, 10.1, [renglon(`r${indice}`, 10.1)], "programa"));
  const [fuente] = distribuirFondos([], gastos, [0, 1, 2, 3].map((indice) => ({ id: `r${indice}`, fuente: "T" })), "P");
  assert.deepEqual(fuente.programas.map((item) => [item.nombre, item.monto]), [["Gastos de funcionamiento", 30.3], ["Programa 11", 10.1]]);
  assert.deepEqual(fuente.programas[0].hijos.map((item) => item.codigo), ["01", "03", "06"]);
});
