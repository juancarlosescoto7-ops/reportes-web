import test from "node:test";
import assert from "node:assert/strict";
import {
  analizarRecomendaciones,
  avanceDelAnio,
  clasificarPorNombre,
  consolidarCompromisosPendientes,
  emparejar,
  puedeReubicar,
  normalizarRenglones2026,
  siguienteFragmento,
} from "./recomendaciones-borrador.ts";

function fila(codigoObra, nombres, objeto, fuente, tipo, montos) {
  const [p, s, py, a, o] = codigoObra.split(" ");
  const ids = [p, `${p} ${s}`, `${p} ${s} ${py}`, `${p} ${s} ${py} ${a}`, codigoObra];
  return {
    codigo: `${codigoObra} ${objeto} ${fuente} ${tipo}`,
    programa_id: ids[0], programa_nombre: nombres[0],
    sub_programa_id: ids[1], subprograma_nombre: nombres[1],
    proyecto_id: ids[2], proyecto_nombre: nombres[2],
    actividad_id: ids[3], actividad_nombre: nombres[3],
    obra_id: ids[4], obra_nombre: nombres[4],
    objeto, descripcion_objeto: `Objeto ${objeto}`, fuente, tipo_inversion: tipo,
    ejercicio_fiscal: 2026,
    presupuesto_inicial: montos.inicial ?? 0, ampliacion: montos.ampliacion ?? 0, disminucion: montos.disminucion ?? 0,
    presupuesto_vigente: (montos.inicial ?? 0) + (montos.ampliacion ?? 0) - (montos.disminucion ?? 0),
    ejecutado: montos.ejecutado ?? 0, comprometido: montos.comprometido ?? 0,
  };
}

const NOMBRES_ADMIN = ["Administración", "Alcaldía", "SIN PROYECTO", "SIN ACTIVIDAD", "SIN OBRA"];

// Estructura del borrador con su propia numeración ("1", "0"), distinta a la del 2026 ("01", "00").
const ESTRUCTURA_ADMIN = {
  subprogramas: [{ id: "s1", codigo: "1 1", fragmento: "1", nombre: "Alcaldía", programa_id: "p1" }],
  proyectos: [{ id: "py1", codigo: "1 1 0", fragmento: "0", nombre: "SIN PROYECTO", subprograma_id: "s1" }],
  actividades: [{ id: "a1", codigo: "1 1 0 0", fragmento: "0", nombre: "SIN ACTIVIDAD", proyecto_id: "py1" }],
  obras: [{ id: "o1", codigo: "1 1 0 0 0", fragmento: "0", nombre: "SIN OBRA", actividad_id: "a1" }],
};

function borrador({ funcionamiento = 1_000_000, inversion = 1_000_000, codigos = [], estructura = {} } = {}) {
  return {
    programas: [{ id: "p1", codigo: "1", nombre: "Administración" }, { id: "p11", codigo: "11", nombre: "Infraestructura" }],
    subprogramas: [], proyectos: [], actividades: [], obras: [],
    ...estructura,
    codigos,
    fuentes: [{ id: "f", fuente: "11-001-01", nombre_fuente: "Transferencias", monto_base: funcionamiento + inversion }],
    controlTechos: [
      { fuente: "11-001-01", nivel_aplicacion: "tipo_inversion", id_nivel: "10", porcentaje_tope: 50, monto_fuente: 0, monto_permitido: funcionamiento, monto_asignado: 0, monto_disponible: funcionamiento, porcentaje_usado: 0, estado: "DISPONIBLE" },
      { fuente: "11-001-01", nivel_aplicacion: "programa", id_nivel: "11", porcentaje_tope: 50, monto_fuente: 0, monto_permitido: inversion, monto_asignado: 0, monto_disponible: inversion, porcentaje_usado: 0, estado: "DISPONIBLE" },
    ],
  };
}

const parametros = { ajustePorcentaje: 0, fechaCorte: new Date(2026, 11, 31), ejercicioBase: 2026 };

test("normaliza filas, calcula fragmentos y descarta otros ejercicios", () => {
  const rows = [
    fila("01 01 00 00 00", NOMBRES_ADMIN, "11100", "11-001-01", "10", { inicial: 100 }),
    fila("01 01 00 00 00", NOMBRES_ADMIN, "11100", "11-001-01", "10", { ampliacion: 50 }),
    { ...fila("01 01 00 00 00", NOMBRES_ADMIN, "21100", "11-001-01", "10", { inicial: 5 }), ejercicio_fiscal: 2025 },
  ];
  const [renglon, ...resto] = normalizarRenglones2026(rows, 2026);
  assert.equal(resto.length, 0);
  assert.equal(renglon.inicial, 100);
  assert.equal(renglon.ampliacion, 50);
  assert.equal(renglon.vigente, 150);
  assert.deepEqual(renglon.ruta.map((nodo) => nodo.fragmento), ["01", "01", "00", "00", "00"]);
});

test("clasifica por la primera señal del nombre", () => {
  assert.equal(clasificarPorNombre("Construcción de centro de salud")?.clasificacion, "PUNTUAL");
  assert.equal(clasificarPorNombre("Mejoramiento de tramos carreteros")?.clasificacion, "RECURRENTE");
  assert.equal(clasificarPorNombre("Celebración del Día de la Madre")?.clasificacion, "RECURRENTE");
  assert.equal(clasificarPorNombre("SIN OBRA"), null);
  assert.equal(clasificarPorNombre("Proyecto Aldea El Rosario"), null);
});

test("el avance del año se limita entre 25% y 100%", () => {
  assert.equal(avanceDelAnio(new Date(2027, 0, 5), 2026), 1);
  assert.equal(avanceDelAnio(new Date(2026, 0, 1), 2026), 0.25);
  assert.ok(Math.abs(avanceDelAnio(new Date(2026, 5, 30), 2026) - 181 / 365) < 0.001);
});

test("un gasto que no es fijo se sugiere por lo gastado más lo que se debe, sin contar la deuda dos veces", () => {
  const renglones = normalizarRenglones2026([
    fila("01 01 00 00 00", NOMBRES_ADMIN, "21100", "11-001-01", "10", { inicial: 100_000, ampliacion: 20_000, ejecutado: 45_000, comprometido: 5_000 }),
  ], 2026);
  const compromisos = consolidarCompromisosPendientes(
    [
      { cxp_id: 7, tipo_compromiso: "CXP", codigo_presupuestario: renglones[0].codigo, monto_ejecutado: 5_000 },
      { cxp_id: 8, tipo_compromiso: "CXP", codigo_presupuestario: renglones[0].codigo, monto_ejecutado: 900 },
    ],
    [
      { no_cxp: 7, tipo_movimiento: "CXP", estado: "pendiente", haber: 5_000, debe: 0, descripcion: "Energía" },
      { no_cxp: 8, tipo_movimiento: "CXP", estado: "anulado", haber: 900, debe: 0 },
    ],
  );
  const mitad = { ...parametros, fechaCorte: new Date(2026, 5, 30) };
  const resultado = analizarRecomendaciones({ renglones, compromisos, borrador: borrador(), parametros: mitad });
  const [rec] = resultado.recomendaciones;
  assert.equal(rec.tendencia, "ALZA");
  assert.equal(rec.clasificacion, "RECURRENTE");
  // Energía no es gasto fijo: no se proyecta. Los 5 000 comprometidos son la misma deuda que la
  // CxP pendiente: se suman una sola vez.
  assert.equal(rec.base, 45_000);
  assert.equal(rec.proyeccionCierre, null);
  assert.equal(rec.cxpPendiente, 5_000);
  assert.equal(rec.sugerido, rec.base + 5_000);
  assert.equal(rec.estado, "SUGERIDO");
});

test("excluye proyectos puntuales pero conserva sus CxP pendientes", () => {
  const renglones = normalizarRenglones2026([
    fila("11 01 01 01 01", ["Infraestructura", "Obras", "Construcción de puente", "Ejecución", "Puente Río Abajo"], "35100", "11-001-01", "20", { inicial: 300_000, ejecutado: 280_000, comprometido: 20_000 }),
  ], 2026);
  const compromisos = [{ codigo: renglones[0].codigo, noCxp: "9", tipoCxp: "CXP", descripcion: "Estimación final", monto: 20_000 }];
  const [rec] = analizarRecomendaciones({ renglones, compromisos, borrador: borrador(), parametros }).recomendaciones;
  assert.equal(rec.clasificacion, "PUNTUAL");
  assert.equal(rec.base, 0);
  assert.equal(rec.sugerido, 20_000);
});

test("la inversión se sugiere por lo gastado, no por lo asignado", () => {
  const renglones = normalizarRenglones2026([
    fila("11 01 01 01 01", ["Infraestructura", "Obras", "Proyecto Aldea El Rosario", "Ejecución", "SIN OBRA"], "35100", "11-001-01", "20", { inicial: 50_000, ejecutado: 10_000 }),
  ], 2026);
  const confirmadas = { [renglones[0].codigo]: true };
  const [rec] = analizarRecomendaciones({ renglones, compromisos: [], borrador: borrador(), parametros, confirmadas }).recomendaciones;
  assert.equal(rec.clasificacion, "POR_DEFINIR");
  assert.equal(rec.confirmada, true);
  // Se asignaron 50 000 pero solo se gastaron 10 000.
  assert.equal(rec.sugerido, 10_000);
});

test("reparte por prioridad y recorta en proporción cuando el techo no alcanza", () => {
  const renglones = normalizarRenglones2026([
    fila("01 01 00 00 00", NOMBRES_ADMIN, "11100", "11-001-01", "10", { inicial: 600, ejecutado: 600 }),
    fila("01 01 00 00 00", NOMBRES_ADMIN, "21100", "11-001-01", "10", { inicial: 300, ejecutado: 300 }),
    fila("01 01 00 00 00", NOMBRES_ADMIN, "22100", "11-001-01", "10", { inicial: 300, ejecutado: 300 }),
  ], 2026);
  const resultado = analizarRecomendaciones({ renglones, compromisos: [], borrador: borrador({ funcionamiento: 800 }), parametros });
  const [personal, energia, alquiler] = resultado.recomendaciones;
  assert.equal(personal.sugerido, 600);
  assert.equal(energia.sugerido, 100);
  assert.equal(alquiler.sugerido, 100);
  assert.equal(energia.estado, "RECORTADO");
  const techo = resultado.techos.find((item) => item.nivel === "tipo_inversion");
  assert.equal(techo.quedaria, 0);
  assert.ok(resultado.recomendaciones.reduce((total, rec) => total + rec.sugerido, 0) <= 800);
});

test("lo aprobado en el borrador se descuenta y no se vuelve a sugerir", () => {
  const renglones = normalizarRenglones2026([
    fila("01 01 00 00 00", NOMBRES_ADMIN, "11100", "11-001-01", "10", { inicial: 600, ejecutado: 600 }),
    fila("01 01 00 00 00", NOMBRES_ADMIN, "21100", "11-001-01", "10", { inicial: 600, ejecutado: 600 }),
  ], 2026);
  const aprobado = { id: "c1", borrador_id: "b", obra_id: "o1", codigo: "1 1 0 0 0 11100 11-001-01 10", objeto: "11100", fuente: "11-001-01", tipo_inversion: "10", monto: 600, actualizado_en: "" };
  const datos = borrador({ funcionamiento: 1000, codigos: [aprobado], estructura: ESTRUCTURA_ADMIN });
  datos.controlTechos[0] = { ...datos.controlTechos[0], monto_asignado: 600, monto_disponible: 400 };
  const resultado = analizarRecomendaciones({ renglones, compromisos: [], borrador: datos, parametros });
  assert.equal(resultado.recomendaciones[0].estado, "APROBADO");
  assert.equal(resultado.recomendaciones[0].aprobado.id, "c1");
  assert.equal(resultado.recomendaciones[1].sugerido, 400);
});

test("ubica las sugerencias bajo los niveles ya creados aunque su numeración sea distinta", () => {
  const renglones = normalizarRenglones2026([
    fila("01 01 00 00 00", NOMBRES_ADMIN, "21100", "11-001-01", "10", { inicial: 100, ejecutado: 100 }),
    fila("01 02 00 00 00", ["Administración", "Catastro", "SIN PROYECTO", "SIN ACTIVIDAD", "SIN OBRA"], "21100", "11-001-01", "10", { inicial: 100, ejecutado: 100 }),
  ], 2026);
  const [alcaldia, catastro] = analizarRecomendaciones({ renglones, compromisos: [], borrador: borrador({ estructura: ESTRUCTURA_ADMIN }), parametros }).recomendaciones;
  assert.deepEqual(alcaldia.ubicacion.pasos.map((paso) => paso.existente?.id), ["p1", "s1", "py1", "a1", "o1"]);
  assert.equal(alcaldia.ubicacion.obraId, "o1");
  // «Catastro» no existe en el borrador: se cuelga del programa existente y lo demás se crea.
  assert.deepEqual(catastro.ubicacion.pasos.map((paso) => paso.existente?.id ?? null), ["p1", null, null, null, null]);
});

test("las sugerencias de «Actividades financieras» caen en «Administración financiera» del borrador", () => {
  const renglones = normalizarRenglones2026([
    fila("05 01 00 00 00", ["Actividades Financieras", "Tesorería", "SIN PROYECTO", "SIN ACTIVIDAD", "SIN OBRA"], "21100", "11-001-01", "10", { inicial: 100, ejecutado: 100 }),
  ], 2026);
  const base = borrador();
  const conFinanciera = { ...base, programas: [...base.programas, { id: "p3", codigo: "3", nombre: "Administración Financiera" }] };
  const [tesoreria] = analizarRecomendaciones({ renglones, compromisos: [], borrador: conFinanciera, parametros }).recomendaciones;
  assert.equal(tesoreria.ubicacion.pasos[0].existente?.id, "p3");
  assert.equal(emparejar(conFinanciera.programas, { nivel: "Programa", codigo: "05", fragmento: "05", nombre: "ACTIVIDADES FINANCIERAS" })?.id, "p3");
  // También en sentido inverso.
  assert.equal(emparejar([{ id: "q", codigo: "7", nombre: "Actividades financieras" }], { nivel: "Programa", codigo: "03", fragmento: "03", nombre: "Administración Financiera" })?.id, "q");
  // Si el borrador tiene los dos, todo va a «Administración financiera».
  const ambos = [{ id: "af", codigo: "5", nombre: "Actividades Financieras" }, { id: "adm", codigo: "3", nombre: "Administración financiera" }];
  assert.equal(emparejar(ambos, { nivel: "Programa", codigo: "05", fragmento: "05", nombre: "Actividades financieras" })?.id, "adm");
  // Sin el programa equivalente en el borrador se conserva el criterio por código.
  assert.equal(emparejar([{ id: "x", codigo: "5", nombre: "Otro" }], { nivel: "Programa", codigo: "05", fragmento: "05", nombre: "Actividades financieras" })?.id, "x");
});

test("la sugerencia descuenta el techo del programa del borrador donde cae", () => {
  const renglones = normalizarRenglones2026([
    fila("05 01 00 00 00", ["Actividades Financieras", "Tesorería", "SIN PROYECTO", "SIN ACTIVIDAD", "SIN OBRA"], "21100", "11-001-01", "20", { inicial: 100, ejecutado: 100 }),
  ], 2026);
  const base = borrador();
  const techoFinanciera = { ...base.controlTechos[1], id_nivel: "3", monto_permitido: 500, monto_disponible: 500 };
  const conFinanciera = {
    ...base,
    programas: [...base.programas, { id: "p3", codigo: "3", nombre: "Administración Financiera" }],
    controlTechos: [...base.controlTechos, techoFinanciera],
  };
  const { recomendaciones, techos } = analizarRecomendaciones({ renglones, compromisos: [], borrador: conFinanciera, parametros, confirmadas: { [renglones[0].codigo]: true } });
  assert.ok(recomendaciones[0].sugerido > 0);
  assert.ok(recomendaciones[0].techos.includes("11-001-01|programa|3"));
  const techo = techos.find((item) => item.clave === "11-001-01|programa|3");
  assert.equal(techo.sugerido, recomendaciones[0].sugerido);
  assert.equal(techo.quedaria, 500 - recomendaciones[0].sugerido);
});

test("con el año cerrado se sugiere exactamente lo gastado más lo que se debe", () => {
  const renglones = normalizarRenglones2026([
    fila("01 01 00 00 00", NOMBRES_ADMIN, "21100", "11-001-01", "10", { inicial: 200_000, ejecutado: 150_000, comprometido: 8_000 }),
  ], 2026);
  const compromisos = [{ codigo: renglones[0].codigo, noCxp: "3", tipoCxp: "CXP", descripcion: "Energía diciembre", monto: 8_000 }];
  const [rec] = analizarRecomendaciones({ renglones, compromisos, borrador: borrador(), parametros }).recomendaciones;
  assert.equal(rec.base, 150_000);
  assert.equal(rec.sugerido, 158_000);
  assert.ok(rec.explicacion.some((linea) => linea.startsWith("Sugerido: lo gastado + lo que se debe")));
});

test("fórmula completa: lo gastado + proyección del gasto fijo + cuentas por pagar", () => {
  const renglones = normalizarRenglones2026([
    fila("01 01 00 00 00", NOMBRES_ADMIN, "11100", "11-001-01", "10", { inicial: 1_200_000, ejecutado: 900_000 }),
  ], 2026);
  const compromisos = [{ codigo: renglones[0].codigo, noCxp: "5", tipoCxp: "CXP", descripcion: "Décimo cuarto", monto: 50_000 }];
  const septiembre = { ...parametros, fechaCorte: new Date(2026, 8, 30) };
  const [rec] = analizarRecomendaciones({ renglones, compromisos, borrador: borrador({ funcionamiento: 5_000_000 }), parametros: septiembre }).recomendaciones;
  // 900 000 en ~9 meses → ~100 000 mensuales; faltan ~3 meses → ~300 000 de proyección.
  assert.ok(rec.base > 1_195_000 && rec.base < 1_205_000);
  assert.equal(rec.sugerido, rec.base + 50_000);
  // El desglose que se muestra al pasar el cursor cuadra: gastado + proyección = base.
  assert.equal(rec.gastado, 900_000);
  assert.equal(rec.base - rec.proyeccion, 900_000);
  assert.ok(rec.mesesProyectados > 2.5 && rec.mesesProyectados < 3.5);
  assert.ok(rec.explicacion.some((linea) => linea.startsWith("Sugerido: lo gastado + la proyección del gasto fijo + lo que se debe =")));
});

test("sin gasto en el año solo se sugiere lo que se debe", () => {
  const renglones = normalizarRenglones2026([
    fila("01 01 00 00 00", NOMBRES_ADMIN, "29100", "11-001-01", "10", { inicial: 40_000 }),
  ], 2026);
  const compromisos = [{ codigo: renglones[0].codigo, noCxp: "4", tipoCxp: "CXP", descripcion: "Suministros", monto: 2_500 }];
  const [rec] = analizarRecomendaciones({ renglones, compromisos, borrador: borrador(), parametros }).recomendaciones;
  assert.equal(rec.base, 0);
  assert.equal(rec.sugerido, 2_500);
});

test("los niveles nuevos siguen la numeración del borrador", () => {
  const hermanos = [{ codigo: "1 1", fragmento: "1" }, { codigo: "1 4", fragmento: "4" }];
  assert.equal(siguienteFragmento(hermanos, { nivel: "SubPrograma", codigo: "01 02", fragmento: "02", nombre: "Catastro" }), "5");
  assert.equal(siguienteFragmento(hermanos, { nivel: "Proyecto", codigo: "01 02 00", fragmento: "00", nombre: "SIN PROYECTO" }), "0");
  assert.equal(siguienteFragmento([], { nivel: "Programa", codigo: "12", fragmento: "12", nombre: "Nuevo" }), "12");
});

test("sin techo aplicable no se puede aprobar", () => {
  const renglones = normalizarRenglones2026([
    fila("12 01 01 01 01", ["Otro", "Sub", "Mantenimiento de red", "Act", "Obra"], "35100", "11-001-01", "20", { inicial: 100, ejecutado: 100 }),
  ], 2026);
  const [rec] = analizarRecomendaciones({ renglones, compromisos: [], borrador: borrador(), parametros }).recomendaciones;
  // Queda por revisar: hay que llevarla a un programa con techo; aunque se confirme, no cuenta.
  assert.equal(rec.revision, "SIN_TECHO");
  assert.equal(rec.estado, "POR_CONFIRMAR");
  assert.equal(rec.aprobable, false);
  assert.equal(rec.sugerido, 0);
  const confirmada = analizarRecomendaciones({ renglones, compromisos: [], borrador: borrador(), parametros, confirmadas: { [renglones[0].codigo]: true } }).recomendaciones[0];
  assert.equal(confirmada.confirmada, false);
  assert.equal(confirmada.sugerido, 0);
});

test("sueldos y salarios (gasto fijo) suman a lo gastado la proyección de los meses que faltan", () => {
  const renglones = normalizarRenglones2026([
    fila("01 01 00 00 00", NOMBRES_ADMIN, "11100", "11-001-01", "10", { inicial: 1_200_000, ampliacion: 120_000, ejecutado: 990_000 }),
  ], 2026);
  const corte = { ...parametros, fechaCorte: new Date(2026, 9, 31) };
  const [rec] = analizarRecomendaciones({ renglones, compromisos: [], borrador: borrador({ funcionamiento: 5_000_000 }), parametros: corte }).recomendaciones;
  // 990 000 en 10 meses + 2 meses × 99 000 → 1 188 000 al año (no el vigente de 1 320 000).
  assert.ok(rec.base > 1_187_000 && rec.base < 1_190_000);
  // La base se redondea a lempiras enteros; la proyección conserva el cálculo exacto.
  assert.ok(Math.abs(rec.proyeccionCierre - rec.base) < 1);
  assert.ok(rec.explicacion.some((linea) => linea.startsWith("Gasto fijo: faltan")));
  assert.ok(rec.explicacion.some((linea) => linea.startsWith("Sugerido: lo gastado + la proyección del gasto fijo =")));
});

test("los gastos variables no se proyectan: se sugiere lo gastado", () => {
  const renglones = normalizarRenglones2026([
    fila("01 01 00 00 00", NOMBRES_ADMIN, "26100", "11-001-01", "10", { inicial: 100_000, ejecutado: 60_000, comprometido: 30_000 }),
  ], 2026);
  const mitad = { ...parametros, fechaCorte: new Date(2026, 5, 30) };
  const [rec] = analizarRecomendaciones({ renglones, compromisos: [], borrador: borrador(), parametros: mitad }).recomendaciones;
  // Lo comprometido (30 000) no entra en lo gastado; solo cuenta si es una CxP pendiente.
  assert.equal(rec.base, 60_000);
  assert.ok(!rec.explicacion.some((linea) => linea.startsWith("Gasto fijo")));
});

test("un monto sugerido modificado a mano se respeta tal cual y descuenta el techo antes que el resto", () => {
  const renglones = normalizarRenglones2026([
    fila("01 01 00 00 00", NOMBRES_ADMIN, "11100", "11-001-01", "10", { inicial: 600, ejecutado: 600 }),
    fila("01 01 00 00 00", NOMBRES_ADMIN, "21100", "11-001-01", "10", { inicial: 300, ejecutado: 300 }),
  ], 2026);
  const ajustes = { [renglones[1].codigo]: 500 };
  const resultado = analizarRecomendaciones({ renglones, compromisos: [], borrador: borrador({ funcionamiento: 800 }), parametros, ajustes });
  const [personal, energia] = resultado.recomendaciones;
  assert.equal(energia.modificado, true);
  assert.equal(energia.calculado, 300);
  assert.equal(energia.sugerido, 500);
  assert.equal(energia.recorte, 0);
  // Lo modificado va primero; los sueldos se recortan a lo que queda.
  assert.equal(personal.sugerido, 300);
  assert.equal(resultado.techos.find((item) => item.nivel === "tipo_inversion").quedaria, 0);
});

test("un monto modificado que excede el techo no se recorta: el techo queda en negativo", () => {
  const renglones = normalizarRenglones2026([
    fila("01 01 00 00 00", NOMBRES_ADMIN, "21100", "11-001-01", "10", { inicial: 300, ejecutado: 300 }),
  ], 2026);
  const resultado = analizarRecomendaciones({ renglones, compromisos: [], borrador: borrador({ funcionamiento: 800 }), parametros, ajustes: { [renglones[0].codigo]: 1_000 } });
  assert.equal(resultado.recomendaciones[0].sugerido, 1_000);
  assert.equal(resultado.techos.find((item) => item.nivel === "tipo_inversion").quedaria, -200);
});

test("al aprobar, el renglón deja de sugerirse y el ajuste manual ya no cuenta en los techos", () => {
  const renglones = normalizarRenglones2026([
    fila("01 01 00 00 00", NOMBRES_ADMIN, "21100", "11-001-01", "10", { inicial: 300, ejecutado: 300 }),
  ], 2026);
  const registrado = { id: "c1", borrador_id: "b", obra_id: "o1", codigo: "1 1 0 0 0 21100 11-001-01 10", objeto: "21100", fuente: "11-001-01", tipo_inversion: "10", monto: 450, actualizado_en: "" };
  const datos = borrador({ funcionamiento: 1000, codigos: [registrado], estructura: ESTRUCTURA_ADMIN });
  datos.controlTechos[0] = { ...datos.controlTechos[0], monto_asignado: 450, monto_disponible: 550 };
  const resultado = analizarRecomendaciones({ renglones, compromisos: [], borrador: datos, parametros, ajustes: { [renglones[0].codigo]: 450 } });
  const [rec] = resultado.recomendaciones;
  assert.equal(rec.estado, "APROBADO");
  assert.equal(rec.modificado, false);
  assert.equal(rec.sugerido, 0);
  assert.equal(resultado.techos.find((item) => item.nivel === "tipo_inversion").quedaria, 550);
});

test("un renglón registrado en cero sigue pendiente de sugerencia", () => {
  const renglones = normalizarRenglones2026([
    fila("01 01 00 00 00", NOMBRES_ADMIN, "21100", "11-001-01", "10", { inicial: 300, ejecutado: 300 }),
  ], 2026);
  const vacio = { id: "c1", borrador_id: "b", obra_id: "o1", codigo: "1 1 0 0 0 21100 11-001-01 10", objeto: "21100", fuente: "11-001-01", tipo_inversion: "10", monto: 0, actualizado_en: "" };
  const [rec] = analizarRecomendaciones({ renglones, compromisos: [], borrador: borrador({ codigos: [vacio], estructura: ESTRUCTURA_ADMIN }), parametros }).recomendaciones;
  assert.equal(rec.aprobado, null);
  assert.equal(rec.ubicacion.codigoExistente.id, "c1");
  assert.equal(rec.sugerido, 300);
});

const VIVIENDAS = {
  subprogramas: [{ id: "s9", codigo: "1 3", fragmento: "3", nombre: "Viviendas", programa_id: "p1" }],
  proyectos: [], actividades: [], obras: [],
};
const NOMBRES_MEJORA = ["Administración", "Mejora de viviendas", "Techos dignos", "SIN ACTIVIDAD", "SIN OBRA"];

test("una sugerencia llevada a un subprograma del mismo nivel se une a él", () => {
  const renglones = normalizarRenglones2026([
    fila("01 05 01 00 00", NOMBRES_MEJORA, "21100", "11-001-01", "10", { inicial: 100, ejecutado: 100 }),
  ], 2026);
  const reubicaciones = { "SubPrograma|01/01 05": { nivel: "SubPrograma", id: "s9" } };
  const [rec] = analizarRecomendaciones({ renglones, compromisos: [], borrador: borrador({ estructura: VIVIENDAS }), parametros, reubicaciones }).recomendaciones;
  assert.equal(rec.ubicacion.pasos[0].existente.id, "p1");
  assert.equal(rec.ubicacion.pasos[1].existente.id, "s9");
  assert.equal(rec.ubicacion.pasos[2].existente, null);
  assert.deepEqual(rec.renglon.ruta.map((paso) => paso.nombre), ["Administración", "Viviendas", "Techos dignos", "SIN ACTIVIDAD", "SIN OBRA"]);
  assert.equal(rec.renglon.ruta[1].id, "s9");
  assert.deepEqual(rec.reubicacion, { clave: "SubPrograma|01/01 05", profundidad: 2 });
  // La clasificación sigue saliendo del nombre original («Mejora…» es recurrente).
  assert.equal(rec.clasificacion, "RECURRENTE");
});

test("una sugerencia llevada a un nivel superior queda dentro de él con su propio nombre", () => {
  const renglones = normalizarRenglones2026([
    fila("01 05 01 00 00", NOMBRES_MEJORA, "21100", "11-001-01", "10", { inicial: 100, ejecutado: 100 }),
  ], 2026);
  const reubicaciones = { "Proyecto|01/01 05/01 05 01": { nivel: "SubPrograma", id: "s9" } };
  const [rec] = analizarRecomendaciones({ renglones, compromisos: [], borrador: borrador({ estructura: VIVIENDAS }), parametros, reubicaciones }).recomendaciones;
  assert.deepEqual(rec.renglon.ruta.map((paso) => paso.nombre), ["Administración", "Viviendas", "Techos dignos", "SIN ACTIVIDAD", "SIN OBRA"]);
  assert.equal(rec.reubicacion.profundidad, 2);
});

test("gana la reubicación más específica y se ignoran destinos inválidos o borrados", () => {
  const renglones = normalizarRenglones2026([
    fila("01 05 01 00 00", NOMBRES_MEJORA, "21100", "11-001-01", "10", { inicial: 100, ejecutado: 100 }),
  ], 2026);
  const estructura = { ...VIVIENDAS, subprogramas: [...VIVIENDAS.subprogramas, { id: "s8", codigo: "1 4", fragmento: "4", nombre: "Barrios", programa_id: "p1" }] };
  const analizar = (reubicaciones) => analizarRecomendaciones({ renglones, compromisos: [], borrador: borrador({ estructura }), parametros, reubicaciones }).recomendaciones[0];
  assert.equal(analizar({ "SubPrograma|01/01 05": { nivel: "SubPrograma", id: "s9" }, [`Codigo|${renglones[0].codigo}`]: { nivel: "SubPrograma", id: "s8" } }).renglon.ruta[1].id, "s8");
  // Un programa no se puede llevar dentro de un subprograma.
  assert.equal(analizar({ "Programa|01": { nivel: "SubPrograma", id: "s9" } }).reubicacion, null);
  // Si el destino ya no existe, vuelve a su lugar.
  const sinDestino = analizar({ "SubPrograma|01/01 05": { nivel: "SubPrograma", id: "borrado" } });
  assert.equal(sinDestino.reubicacion, null);
  assert.equal(sinDestino.renglon.ruta[1].nombre, "Mejora de viviendas");
  assert.equal(puedeReubicar("Codigo", "Obra"), true);
  assert.equal(puedeReubicar("Proyecto", "Actividad"), false);
});

test("emparejar prefiere el id del destino sobre el nombre", () => {
  const candidatos = [{ id: "a", codigo: "1 1", nombre: "Viviendas" }, { id: "b", codigo: "1 2", nombre: "Otro" }];
  assert.equal(emparejar(candidatos, { nivel: "SubPrograma", codigo: "x", fragmento: "1", nombre: "Viviendas", id: "b" }).id, "b");
  assert.equal(emparejar(candidatos, { nivel: "SubPrograma", codigo: "x", fragmento: "1", nombre: "Viviendas", id: "no-existe" }).id, "a");
});

test("lo que no se sabe si se repite queda por revisar y no descuenta techos hasta confirmarlo", () => {
  const renglones = normalizarRenglones2026([
    fila("11 01 01 01 01", ["Infraestructura", "Obras", "Proyecto Aldea El Rosario", "Ejecución", "SIN OBRA"], "35100", "11-001-01", "20", { inicial: 50_000, ejecutado: 10_000 }),
  ], 2026);
  const analizar = (confirmadas) => analizarRecomendaciones({ renglones, compromisos: [], borrador: borrador({ inversion: 30_000 }), parametros, confirmadas });
  const pendiente = analizar({});
  assert.equal(pendiente.recomendaciones[0].revision, "POR_DEFINIR");
  assert.equal(pendiente.recomendaciones[0].estado, "POR_CONFIRMAR");
  assert.equal(pendiente.recomendaciones[0].sugerido, 0);
  assert.equal(pendiente.recomendaciones[0].necesidad, 10_000);
  assert.equal(pendiente.techos.find((item) => item.nivel === "programa").quedaria, 30_000);
  const confirmada = analizar({ [renglones[0].codigo]: true });
  assert.equal(confirmada.recomendaciones[0].estado, "SUGERIDO");
  assert.equal(confirmada.techos.find((item) => item.nivel === "programa").quedaria, 20_000);
});

test("una obra puntual ya ejecutada queda por revisar y al confirmarla repite lo gastado", () => {
  const renglones = normalizarRenglones2026([
    fila("11 01 01 01 01", ["Infraestructura", "Obras", "Construcción de puente", "Ejecución", "SIN OBRA"], "35100", "11-001-01", "20", { inicial: 80_000, ejecutado: 75_000 }),
  ], 2026);
  const [pendiente] = analizarRecomendaciones({ renglones, compromisos: [], borrador: borrador(), parametros }).recomendaciones;
  assert.equal(pendiente.revision, "PUNTUAL");
  assert.equal(pendiente.necesidad, 75_000);
  assert.equal(pendiente.sugerido, 0);
  const [confirmada] = analizarRecomendaciones({ renglones, compromisos: [], borrador: borrador(), parametros, confirmadas: { [renglones[0].codigo]: true } }).recomendaciones;
  assert.equal(confirmada.sugerido, 75_000);
});

test("una puntual con deuda no queda por revisar: arrastra lo que se debe", () => {
  const renglones = normalizarRenglones2026([
    fila("11 01 01 01 01", ["Infraestructura", "Obras", "Construcción de puente", "Ejecución", "SIN OBRA"], "35100", "11-001-01", "20", { inicial: 80_000, ejecutado: 75_000 }),
  ], 2026);
  const compromisos = [{ codigo: renglones[0].codigo, noCxp: "1", tipoCxp: "CXP", descripcion: "Estimación", monto: 5_000 }];
  const [rec] = analizarRecomendaciones({ renglones, compromisos, borrador: borrador(), parametros }).recomendaciones;
  assert.equal(rec.revision, null);
  assert.equal(rec.sugerido, 5_000);
});

test("sin gasto queda por revisar con propuesta cero; con un monto a mano y confirmada se sugiere", () => {
  const renglones = normalizarRenglones2026([
    fila("01 01 00 00 00", NOMBRES_ADMIN, "21100", "11-001-01", "10", { inicial: 5_000, ejecutado: 0 }),
    fila("01 01 00 00 00", NOMBRES_ADMIN, "22100", "11-001-01", "10", { inicial: 0, ejecutado: 0 }),
  ], 2026);
  const [pendiente, vacio] = analizarRecomendaciones({ renglones, compromisos: [], borrador: borrador(), parametros }).recomendaciones;
  assert.equal(pendiente.revision, "SIN_GASTO");
  assert.equal(pendiente.necesidad, 0);
  // Sin presupuesto, sin gasto y sin deuda no hay nada que revisar.
  assert.equal(vacio.revision, null);
  const codigo = renglones[0].codigo;
  const [confirmada] = analizarRecomendaciones({ renglones, compromisos: [], borrador: borrador(), parametros, ajustes: { [codigo]: 2_000 }, confirmadas: { [codigo]: true } }).recomendaciones;
  assert.equal(confirmada.sugerido, 2_000);
});

test("una sin techo llevada a un programa con techo sigue por revisar hasta confirmarla", () => {
  const renglones = normalizarRenglones2026([
    fila("12 01 01 01 01", ["Otro", "Sub", "Mantenimiento de red", "Act", "Obra"], "35100", "11-001-01", "20", { inicial: 100, ejecutado: 100 }),
  ], 2026);
  const reubicaciones = { "Programa|12": { nivel: "Programa", id: "p11" } };
  const [movida] = analizarRecomendaciones({ renglones, compromisos: [], borrador: borrador(), parametros, reubicaciones }).recomendaciones;
  assert.equal(movida.revision, "SIN_TECHO");
  assert.equal(movida.aprobable, true);
  assert.equal(movida.sugerido, 0);
  const [confirmada] = analizarRecomendaciones({ renglones, compromisos: [], borrador: borrador(), parametros, reubicaciones, confirmadas: { [renglones[0].codigo]: true } }).recomendaciones;
  assert.equal(confirmada.sugerido, 100);
  assert.ok(confirmada.techos.includes("11-001-01|programa|11"));
});

test("niveles con el mismo fragmento en programas distintos no se confunden (datos reales: «02», «03»)", () => {
  const filaCorta = (programa, nombres, objeto) => ({
    codigo: `${programa}-02-03-00-00-${objeto}`, programa_id: programa, programa_nombre: nombres[0],
    sub_programa_id: "02", subprograma_nombre: nombres[1], proyecto_id: "03", proyecto_nombre: "Proyecto",
    actividad_id: "00", actividad_nombre: "SIN ACTIVIDAD", obra_id: "00", obra_nombre: "SIN OBRA",
    objeto, fuente: "11-001-01", tipo_inversion: "20", ejercicio_fiscal: 2026, presupuesto_inicial: 100, ejecutado: 100,
  });
  const renglones = normalizarRenglones2026([
    filaCorta("01", ["Administración", "Mejora de viviendas"], "35100"),
    filaCorta("11", ["Infraestructura", "Caminos"], "35200"),
  ], 2026);
  const [primero, segundo] = analizarRecomendaciones({ renglones, compromisos: [], borrador: borrador({ estructura: VIVIENDAS }), parametros }).recomendaciones;
  assert.notEqual(primero.clavesNivel[1], segundo.clavesNivel[1]);
  // Llevar «Mejora de viviendas» (subprograma 02 del programa 01) no arrastra el 02 del programa 11.
  const reubicaciones = { [primero.clavesNivel[1]]: { nivel: "SubPrograma", id: "s9" } };
  const [movido, quieto] = analizarRecomendaciones({ renglones, compromisos: [], borrador: borrador({ estructura: VIVIENDAS }), parametros, reubicaciones }).recomendaciones;
  assert.equal(movido.renglon.ruta[1].nombre, "Viviendas");
  assert.equal(quieto.reubicacion, null);
  assert.equal(quieto.renglon.ruta[1].nombre, "Caminos");
});
