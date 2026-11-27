import test from "node:test";
import assert from "node:assert/strict";
import { getFinancials, getPorcentajeDisponible, isEmergencyNode, sortBudgetNodes } from "./arbol-presupuesto.ts";

test("el detalle descuenta ejecución y compromisos y detecta sobregiros", () => {
  const node = { id: "1", name: "Código", level: "codigo", kpis: { vigente: 100, ejecutado: 70, comprometido: 40 } };
  const financials = getFinancials(node);
  assert.equal(financials.saldo, -10);
  assert.equal(getPorcentajeDisponible(financials), -10);
  assert.equal(isEmergencyNode(node), true);
  assert.equal(isEmergencyNode({ ...node, level: "programa" }), false);
});

test("sin presupuesto vigente el porcentaje no está disponible", () => {
  const financials = getFinancials({ id: "1", name: "Sin presupuesto", level: "codigo" });
  assert.equal(financials.saldo, 0);
  assert.equal(getPorcentajeDisponible(financials), null);
});

test("ordena códigos numéricamente sin modificar el orden original", () => {
  const nodes = ["10", "2", "1"].map(id => ({ id, name: id, level: "codigo" }));
  assert.deepEqual(sortBudgetNodes(nodes).map(node => node.id), ["1", "2", "10"]);
  assert.deepEqual(nodes.map(node => node.id), ["10", "2", "1"]);
});
