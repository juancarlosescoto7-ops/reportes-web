import test from "node:test";
import assert from "node:assert/strict";
import { buildTreeOpenState } from "./treeExpansion.ts";

function fixture() {
  const branch = (id) => ({
    id, level: "programa",
    children: new Map([["1", {
      id: "1", level: "obra",
      children: new Map([["codigo", { id: "codigo", level: "codigo" }]]),
    }]]),
  });
  return new Map([["a", branch("a")], ["b", branch("b")]]);
}

test("contraer todo cierra explícitamente las ramas abiertas por búsqueda", () => {
  const tree = fixture();
  tree.get("a").expandedBySearch = true;
  const state = buildTreeOpenState(tree, false);
  assert.deepEqual(Object.values(state), [false, false, false, false]);
  assert.equal(state["programa:a"] ?? tree.get("a").expandedBySearch, false);
  assert.equal(tree.get("a").expandedBySearch, true);
});

test("cerrar una rama después de expandir todo conserva las demás abiertas", () => {
  const state = { ...buildTreeOpenState(fixture(), true), "programa:a/obra:1": false };
  assert.equal(state["programa:a"], true);
  assert.equal(state["programa:a/obra:1"], false);
  assert.equal(state["programa:b/obra:1"], true);
});

test("un árbol vacío no genera estados de expansión", () => {
  assert.deepEqual(buildTreeOpenState(new Map(), true), {});
});
