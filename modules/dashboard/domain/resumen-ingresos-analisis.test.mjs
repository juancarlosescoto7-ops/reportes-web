import assert from "node:assert/strict";
import test from "node:test";

import { resumirIngresosParaAnalisis } from "./resumen-ingresos-analisis.ts";

test("devuelve null cuando no hay ingresos", () => {
  assert.equal(resumirIngresosParaAnalisis([]), null);
});

test("suma montos en texto y agrupa por tipo, cuenta y mes", () => {
  const resumen = resumirIngresosParaAnalisis(
    [
      { monto: "859640.70", tipo_ingreso: "11-001-01", cuenta: "SaldosInicial", fecha_deposito: "2026-01-01" },
      { monto: "2859.20", tipo_ingreso: "15-013-01", cuenta: "Tributarios: 2020718737", fecha_deposito: "2026-01-05" },
      { monto: "30080.00", tipo_ingreso: "15-013-01", cuenta: "Tributarios: 2020718737", fecha_deposito: "2026-02-03" },
    ],
    "2026-11-25"
  );

  assert.equal(resumen.seccion, "ingresos_recaudados");
  assert.equal(resumen.fecha_corte, "2026-11-25");
  assert.equal(resumen.cantidad_depositos, 3);
  assert.equal(resumen.total_recaudado, 892579.9);
  assert.equal(resumen.fecha_primer_deposito, "2026-01-01");
  assert.equal(resumen.fecha_ultimo_deposito, "2026-02-03");
  assert.deepEqual(resumen.por_tipo_ingreso[1], {
    tipo_ingreso: "15-013-01",
    monto: 32939.2,
    depositos: 2,
  });
  assert.deepEqual(
    resumen.por_mes.map((m) => m.mes),
    ["2026-01", "2026-02"]
  );
});

test("usa la fecha del arqueo cuando falta la del depósito", () => {
  const resumen = resumirIngresosParaAnalisis([
    { monto: 10, fecha_deposito: null, fecha_arqueo: "05/03/2026" },
  ]);

  assert.equal(resumen.por_mes[0].mes, "2026-03");
  assert.equal(resumen.por_tipo_ingreso[0].tipo_ingreso, "Sin tipo");
});
