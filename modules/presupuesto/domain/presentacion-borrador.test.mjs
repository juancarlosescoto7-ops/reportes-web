import test from "node:test";
import assert from "node:assert/strict";
import { construirPresentacionBorrador, idsDesplegables } from "./presentacion-borrador.ts";

function datos() {
  return {
    borrador: { id: "b", anio: 2027, estado: "BORRADOR" },
    programas: [{ id: "p11", codigo: "11", nombre: "Infraestructura" }, { id: "p1", codigo: "01", nombre: "Administración" }],
    subprogramas: [{ id: "s", programa_id: "p11", codigo: "11 1", nombre: "Vías" }, { id: "s1", programa_id: "p1", codigo: "01 0", nombre: "SIN SUBPROGRAMA" }],
    proyectos: [{ id: "py", subprograma_id: "s", codigo: "11 1 1", nombre: "Proyecto - Calle Real" }, { id: "py1", subprograma_id: "s1", codigo: "01 0 0", nombre: "Sin proyecto" }],
    actividades: [{ id: "a", proyecto_id: "py", codigo: "11 1 1 0", nombre: "Sin actividad" }, { id: "a2", proyecto_id: "py", codigo: "11 1 1 2", nombre: "Limpieza" }, { id: "a1", proyecto_id: "py1", codigo: "01 0 0 1", nombre: "Catastro" }],
    obras: [{ id: "o", actividad_id: "a", codigo: "11 1 1 0 1", nombre: "Proyecto - Calle Real" }, { id: "o1", actividad_id: "a1", codigo: "01 0 0 1 0", nombre: "Sin obra" }],
    codigos: [
      { id: "c", obra_id: "o", codigo: "11 1 1 0 1 47210 A", objeto: "47210", fuente: "11-001-01", monto: "600.10" },
      { id: "c2", obra_id: "o", codigo: "11 1 1 0 1 47210 B", objeto: "47210", fuente: "15-013-01", monto: "20.20" },
      { id: "c1", obra_id: "o1", codigo: "01 0 0 1 0 11100", objeto: "11100", fuente: "11-001-01", monto: "399.90" },
    ],
    topes: [], controlTechos: [],
    objetosGasto: [{ id: "47210", nombre: "47210 - Construcciones" }],
    rubrosIngresos: [{ codigo: "11111001", descripcion: "Bienes inmuebles" }, { codigo: "11212207", descripcion: "Telecomunicaciones" }, { codigo: "888888", descripcion: "Prueba" }],
    ingresos: [{ codigo_saft: "11212207", presupuesto_proyectado: "20.20" }, { codigo_saft: "11111001", presupuesto_proyectado: "100.10" }, { codigo_saft: "888888", presupuesto_proyectado: 0 }],
    fuentes: [{ id: "f", fuente: "11-001-01", monto_base: "1000" }, { id: "p", fuente: "15-013-01", monto_base: "999" }, { id: "o", fuente: "12-001-01", nombre_fuente: "Donaciones", monto_base: "500" }],
  };
}

test("los ingresos propios proceden de los rubros y el total incluye cada fuente una sola vez", () => {
  const modelo = construirPresentacionBorrador(datos());
  assert.deepEqual(modelo.ingresos.map((nodo) => [nodo.nombre, nodo.monto]), [["Transferencias del Gobierno Central", 1000], ["Fondos propios", 120.3], ["Donaciones", 500]]);
  assert.equal(modelo.totalIngresos, 1620.3);
});

test("agrupa los rubros por tipo, en orden de código y sin los que están en cero", () => {
  const propios = construirPresentacionBorrador(datos()).ingresos[1];
  assert.deepEqual(propios.hijos.map((tipo) => [tipo.nombre, tipo.monto, tipo.hijos.length]), [
    ["Impuesto sobre bienes inmuebles", 100.1, 1],
    ["Impuesto selectivo a los servicios de telecomunicaciones", 20.2, 1],
  ]);
});

test("distingue proyecciones pendientes de un cero registrado", () => {
  const data = datos();
  data.ingresos = [];
  data.fuentes = [];
  const pendiente = construirPresentacionBorrador(data);
  assert.equal(pendiente.ingresos[1].monto, null);
  assert.equal(pendiente.totalIngresos, null);
  data.ingresos = [{ codigo_saft: "11111001", presupuesto_proyectado: 0 }];
  data.fuentes = [{ fuente: "11-001-01", monto_base: 0 }];
  assert.equal(construirPresentacionBorrador(data).totalIngresos, 0);
});

test("los gastos omiten niveles de relleno, conservan ramas sin monto y no pierden centavos", () => {
  const modelo = construirPresentacionBorrador(datos());
  const [administracion, infraestructura] = modelo.gastos;
  assert.equal(modelo.totalGastos, 1020.2);
  assert.deepEqual(administracion.hijos.map((nodo) => [nodo.codigo, nodo.nombre, nodo.monto]), [["01 0 0 1 0", "Catastro", 399.9]]);
  assert.equal(administracion.hijos[0].hijos[0].nombre, "Objeto del gasto 11100");
  const [vias] = infraestructura.hijos;
  assert.deepEqual([vias.nombre, vias.monto], ["Vías", 620.3]);
  assert.deepEqual(vias.hijos.map((nodo) => [nodo.codigo, nodo.nombre, nodo.monto, nodo.hijos.length]), [
    ["11 1 1 0 1", "Calle Real", 620.3, 2],
    ["11 1 1 2", "Calle Real / Limpieza", 0, 0],
  ]);
  assert.equal(vias.hijos[0].hijos[0].nombre, "Construcciones");
});

test("un subprograma o programa sin niveles inferiores aparece una sola vez", () => {
  const data = datos();
  data.programas.push({ id: "p9", codigo: "09", nombre: "Vacío" });
  data.subprogramas.push({ id: "s9", programa_id: "p11", codigo: "11 9", nombre: "Turismo" });
  const gastos = construirPresentacionBorrador(data).gastos;
  assert.deepEqual([gastos[1].nombre, gastos[1].monto, gastos[1].hijos], ["Vacío", 0, []]);
  assert.deepEqual(gastos[2].hijos[1], { id: "s9", codigo: "11 9", nombre: "Turismo", monto: 0, hijos: [], nivel: "subprograma" });
});

test("cuenta las ramas sin padre y solo despliega filas con contenido", () => {
  const data = datos();
  data.subprogramas.push({ id: "sin-padre", programa_id: "inexistente", codigo: "20 1", nombre: "Rama" });
  const modelo = construirPresentacionBorrador(data);
  assert.equal(modelo.ramasSinPadre, 1);
  assert.deepEqual(idsDesplegables(modelo.gastos), ["p1", "o1", "p11", "s", "o"]);
});

test("cada fila de gastos conoce su nivel real y los ingresos no llevan nivel", () => {
  const modelo = construirPresentacionBorrador(datos());
  const [administracion, infraestructura] = modelo.gastos;
  assert.equal(administracion.nivel, "programa");
  assert.equal(administracion.hijos[0].nivel, "actividad");
  assert.equal(administracion.hijos[0].hijos[0].nivel, "renglon");
  assert.equal(infraestructura.hijos[0].nivel, "subprograma");
  assert.deepEqual(infraestructura.hijos[0].hijos.map((nodo) => nodo.nivel), ["obra", "actividad"]);
  assert.ok(modelo.ingresos.every((nodo) => nodo.nivel === undefined));
});

test("un proyecto sin actividad ni obra propias conserva su nivel de proyecto", () => {
  const data = datos();
  data.obras[0].nombre = "Sin obra";
  assert.equal(construirPresentacionBorrador(data).gastos[1].hijos[0].hijos[0].nivel, "proyecto");
});
