import test from "node:test";
import assert from "node:assert/strict";
import { filtrarArbol, filtroActivo, opcionesFiltro } from "./filtro-arbol-borrador.ts";

const renglon = (id, code, name, fuente, tipo) => ({ id, code, name, level: "Codigo", children: [], fuente, tipo });
const nivel = (id, code, name, level, children) => ({ id, code, name, level, children });
const clasificar = (nodo) => nodo.level === "Codigo" ? { fuente: nodo.fuente, tipo: nodo.tipo } : null;

function arbol() {
  return [
    nivel("p1", "01", "Administración", "Programa", [
      nivel("s1", "01 01", "Gerencia", "SubPrograma", [
        renglon("c1", "01 01 111", "Sueldos básicos", "11-001-01", "10"),
        renglon("c2", "01 01 211", "Energía eléctrica", "12-001-01", "10"),
      ]),
    ]),
    nivel("p2", "11", "Infraestructura de Salud", "Programa", [
      nivel("s2", "11 01", "Centros de salud", "SubPrograma", [
        renglon("c3", "11 01 351", "Materiales de construcción", "11-001-01", "20"),
      ]),
      nivel("s3", "11 02", "Sin obras", "SubPrograma", []),
    ]),
  ];
}

const ids = (nodos) => nodos.flatMap((nodo) => [nodo.id, ...ids(nodo.children)]);

test("sin filtro devuelve el mismo árbol", () => {
  const nodos = arbol();
  const resultado = filtrarArbol(nodos, { texto: "  ", fuente: "", tipo: "" }, clasificar);
  assert.equal(resultado.nodos, nodos);
  assert.equal(filtroActivo({ texto: " ", fuente: "", tipo: "" }), false);
});

test("el texto busca sin tildes y conserva los niveles que llevan al renglón", () => {
  const { nodos, abiertos } = filtrarArbol(arbol(), { texto: "energia", fuente: "", tipo: "" }, clasificar);
  assert.deepEqual(ids(nodos), ["p1", "s1", "c2"]);
  assert.deepEqual([...abiertos].sort(), ["p1", "s1"]);
});

test("cada palabra debe aparecer, en cualquier orden", () => {
  const { nodos } = filtrarArbol(arbol(), { texto: "básicos sueldos", fuente: "", tipo: "" }, clasificar);
  assert.deepEqual(ids(nodos), ["p1", "s1", "c1"]);
});

test("un nivel que coincide conserva todo su contenido, sin abrirse", () => {
  const { nodos, abiertos } = filtrarArbol(arbol(), { texto: "salud", fuente: "", tipo: "" }, clasificar);
  assert.deepEqual(ids(nodos), ["p2", "s2", "c3", "s3"]);
  assert.equal(abiertos.has("p2"), false);
});

test("el código también se busca", () => {
  const { nodos } = filtrarArbol(arbol(), { texto: "351", fuente: "", tipo: "" }, clasificar);
  assert.deepEqual(ids(nodos), ["p2", "s2", "c3"]);
});

test("fuente y tipo dejan solo sus renglones y abren el camino", () => {
  const porFuente = filtrarArbol(arbol(), { texto: "", fuente: "11-001-01", tipo: "" }, clasificar);
  assert.deepEqual(ids(porFuente.nodos), ["p1", "s1", "c1", "p2", "s2", "c3"]);
  assert.deepEqual([...porFuente.abiertos].sort(), ["p1", "p2", "s1", "s2"]);

  const combinado = filtrarArbol(arbol(), { texto: "salud", fuente: "11-001-01", tipo: "20" }, clasificar);
  assert.deepEqual(ids(combinado.nodos), ["p2", "s2", "c3"]);

  const nada = filtrarArbol(arbol(), { texto: "", fuente: "12-001-01", tipo: "20" }, clasificar);
  assert.deepEqual(nada.nodos, []);
});

test("las copias apuntan al nodo completo y no cambian el original", () => {
  const original = arbol();
  const { nodos } = filtrarArbol(original, { texto: "energia", fuente: "", tipo: "" }, clasificar);
  assert.equal(nodos[0].completo, original[0]);
  assert.equal(nodos[0].children[0].completo.children.length, 2);
  assert.equal(original[0].children[0].children.length, 2);
});

test("opciones de fuente y tipo salen de los renglones", () => {
  assert.deepEqual(opcionesFiltro(arbol(), clasificar), { fuentes: ["11-001-01", "12-001-01"], tipos: ["10", "20"] });
});
