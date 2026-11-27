import test from "node:test";
import assert from "node:assert/strict";

import {
  construirReporteProyectosConstruccion,
  detectarObjetosGasto,
  esObjetoConstruccion,
  reporteATextoExcel,
} from "./reporteProyectosConstruccion.ts";

const filas = [
  {
    codigo: "11 01 001 001 001 47210 11-001-01 20",
    obra_id: "OB1",
    obra_nombre: "Pavimentación Barrio El Centro",
    objeto: "47210",
    descripcion_objeto: "Construcciones y mejoras de bienes en dominio público",
    fuente: "11-001-01",
    presupuesto_vigente: "1,000,000.00",
    ejecutado: 400000,
  },
  {
    codigo: "11 01 001 001 001 24500 11-001-01 20",
    obra_id: "OB1",
    obra_nombre: "Pavimentación Barrio El Centro",
    objeto: "24500",
    descripcion_objeto: "Servicios de supervisión",
    fuente: "11-001-01",
    presupuesto_vigente: 50000,
    ejecutado: 10000,
  },
  {
    codigo: "11 01 001 001 001 47210 15-013-01 20",
    obra_id: "OB1",
    obra_nombre: "Pavimentación Barrio El Centro",
    objeto: "47210",
    descripcion_objeto: "Construcciones y mejoras de bienes en dominio público",
    fuente: "15-013-01",
    nombre_fuente: "Transferencias",
    presupuesto_vigente: 200000,
    ejecutado: 0,
  },
  {
    codigo: "11 01 001 001 002 35610 11-001-01 10",
    obra_id: "OB2",
    obra_nombre: "Combustible flota municipal",
    objeto: "35610",
    descripcion_objeto: "Combustibles",
    fuente: "11-001-01",
    presupuesto_vigente: 300000,
    ejecutado: 250000,
  },
  {
    codigo: "11 01 002 35610 11-001-01 10",
    obra_nombre: "Sin obra",
    actividad_id: "11 01 002",
    actividad_nombre: "Construcción de muro perimetral",
    objeto: "47110",
    descripcion_objeto: "Construcciones en dominio privado",
    fuente: "11-001-01",
    presupuesto_vigente: 0,
    ejecutado: 5000,
  },
];

test("detecta objetos de construcción por grupo 47 o descripción", () => {
  assert.equal(esObjetoConstruccion("47210", ""), true);
  assert.equal(esObjetoConstruccion("35610", "Combustibles"), false);
  assert.equal(esObjetoConstruccion("24100", "Construcción de bordos"), true);
  assert.equal(
    esObjetoConstruccion("24300", "Mantenimiento y reparación de equipo y mejoras"),
    false
  );

  const sugeridos = detectarObjetosGasto(filas)
    .filter((o) => o.esConstruccionSugerido)
    .map((o) => o.objeto);
  assert.deepEqual(sugeridos, ["47210"]);
});

const kinder = {
  codigo: "11 01 001 001 003 47210 11-001-01 20",
  obra_id: "OB3",
  obra_nombre: "Construcción Kinder Las Flores",
  objeto: "47210",
  descripcion_objeto: "Construcciones y mejoras de bienes en dominio público",
  fuente: "11-001-01",
  presupuesto_vigente: 500000,
  ejecutado: 0,
};

test("arma el esquema obra → fuentes con subtotales y numeración", () => {
  const reporte = construirReporteProyectosConstruccion({
    filas: [...filas, kinder],
    objetosConstruccion: ["47210", "47110"],
    soloConEjecucion: false,
  });

  // La actividad sin obra (unidad administrativa) no entra aunque tenga objeto 47.
  assert.deepEqual(
    reporte.obras.map((o) => [o.numero, o.nombre, o.montoAprobado, o.montoEjecutado, o.porcentajeEjecutado]),
    [
      ["1", "Construcción Kinder Las Flores", 500000, 0, 0],
      ["2", "Pavimentación Barrio El Centro", 1250000, 410000, 32.8],
    ]
  );
  assert.deepEqual(
    reporte.obras[1].fuentes.map((f) => [f.numero, f.fuente, f.montoAprobado, f.montoEjecutado, f.porcentajeEjecutado]),
    [
      ["2.1", "11-001-01", 1050000, 410000, 39.05],
      ["2.2", "15-013-01 Transferencias", 200000, 0, 0],
    ]
  );
  assert.equal(reporte.totalAprobado, 1750000);
  assert.equal(reporte.totalEjecutado, 410000);
  assert.equal(reporte.porcentajeTotal, 23.43);
});

test("por defecto omite obras sin ejecución pero conserva todas sus fuentes", () => {
  const reporte = construirReporteProyectosConstruccion({
    filas: [...filas, kinder],
    objetosConstruccion: ["47210"],
  });

  assert.deepEqual(reporte.obras.map((o) => o.nombre), ["Pavimentación Barrio El Centro"]);
  assert.equal(reporte.obras[0].numero, "1");
  assert.equal(reporte.obras[0].fuentes.length, 2);
});

test("genera el esquema tabulado listo para pegar en Excel", () => {
  const reporte = construirReporteProyectosConstruccion({
    filas,
    objetosConstruccion: ["47210"],
  });

  assert.deepEqual(reporteATextoExcel(reporte).split("\r\n"), [
    "Proyecto / Fuente de financiamiento\tMonto aprobado (vigente)\tMonto ejecutado\t% ejecutado",
    "1. Pavimentación Barrio El Centro\t1250000.00\t410000.00\t32.80%",
    "    1.1 11-001-01\t1050000.00\t410000.00\t39.05%",
    "    1.2 15-013-01 Transferencias\t200000.00\t0.00\t0.00%",
    "TOTAL\t1250000.00\t410000.00\t32.80%",
  ]);
});
