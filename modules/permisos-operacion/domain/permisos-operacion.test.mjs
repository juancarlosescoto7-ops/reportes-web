import assert from "node:assert/strict";
import test from "node:test";

import {
  coincideBusquedaPermiso,
  construirUrlVerificacion,
  datosVaciosPermiso,
  esUrlLocal,
  estadoVigenciaPermiso,
  formatearFechaPermiso,
  formatearNumeroPermiso,
  puedeGestionarPermisosOperacion,
  validarDatosPermiso,
} from "./permisos-operacion.ts";

test("formatea el correlativo con prefijo y dígitos configurables", () => {
  assert.equal(formatearNumeroPermiso("N°", 4, 7), "N°0007");
  assert.equal(formatearNumeroPermiso("N°", 4, 12345), "N°12345");
  assert.equal(formatearNumeroPermiso("PO-", 6, 42), "PO-000042");
  assert.equal(formatearNumeroPermiso("", 1, 3), "3");
});

test("formatea la fecha con el estilo del vencimiento impreso", () => {
  assert.equal(formatearFechaPermiso("2026-12-08"), "8 DE DICIEMBRE 2026");
  assert.equal(formatearFechaPermiso("2027-01-31"), "31 DE ENERO 2027");
  assert.equal(formatearFechaPermiso(""), "");
  assert.equal(formatearFechaPermiso("2027-13-01"), "");
});

test("construye la dirección del QR sin barras duplicadas", () => {
  assert.equal(
    construirUrlVerificacion("https://sistema.talanga.hn/", "0123456789abcdef0123"),
    "https://sistema.talanga.hn/verificar-permiso/0123456789abcdef0123"
  );
  assert.equal(esUrlLocal("http://localhost:3000"), true);
  assert.equal(esUrlLocal("http://192.168.1.20:3000"), true);
  assert.equal(esUrlLocal("https://sistema.talanga.hn"), false);
});

test("exige todos los campos del permiso", () => {
  const errores = validarDatosPermiso(datosVaciosPermiso("2026-12-08"));
  assert.deepEqual(Object.keys(errores).sort(), [
    "actividad_principal",
    "clase_negocio",
    "nombre_negocio",
    "propietario",
    "rtn_rtm",
    "ubicacion",
  ]);

  const completos = {
    nombre_negocio: "Pulpería",
    propietario: "Ana",
    ubicacion: "Centro",
    clase_negocio: "Comercial",
    actividad_principal: "Abarrotes",
    rtn_rtm: "0801",
    fecha_expedicion: "2026-12-08",
  };
  assert.deepEqual(validarDatosPermiso(completos), {});
  assert.ok(validarDatosPermiso({ ...completos, fecha_expedicion: "" }).fecha_expedicion);
  assert.ok(validarDatosPermiso({ ...completos, rtn_rtm: "x".repeat(41) }).rtn_rtm);
});

test("calcula vigencia: anulado prevalece y vence después de la fecha", () => {
  const permiso = { estado: "EMITIDO", fecha_vencimiento: "2027-12-31" };
  assert.equal(estadoVigenciaPermiso(permiso, "2027-12-31"), "VIGENTE");
  assert.equal(estadoVigenciaPermiso(permiso, "2028-01-01"), "VENCIDO");
  assert.equal(estadoVigenciaPermiso({ ...permiso, estado: "ANULADO" }, "2027-01-01"), "ANULADO");
});

test("solo Tributación, Administración o el permiso explícito gestionan permisos", () => {
  assert.equal(puedeGestionarPermisosOperacion([], "TRIBUTACION"), true);
  assert.equal(puedeGestionarPermisosOperacion([], "ADMIN"), true);
  assert.equal(puedeGestionarPermisosOperacion(["EMITIR_PERMISOS_OPERACION"], "OTRO"), true);
  assert.equal(puedeGestionarPermisosOperacion(["VER_INGRESOS"], "TESORERIA"), false);
  assert.equal(puedeGestionarPermisosOperacion(null, null), false);
});

test("busca sin distinguir tildes ni mayúsculas", () => {
  const permiso = {
    numero: 7,
    numero_formateado: "N°0007",
    nombre_negocio: "Pulpería La Bendición",
    propietario: "José Núñez",
    rtn_rtm: "0801199012345",
    ubicacion: "Centro",
    actividad_principal: "Abarrotes",
    clase_negocio: "Comercial",
  };
  assert.equal(coincideBusquedaPermiso(permiso, "pulperia"), true);
  assert.equal(coincideBusquedaPermiso(permiso, "NUNEZ"), true);
  assert.equal(coincideBusquedaPermiso(permiso, "0007"), true);
  assert.equal(coincideBusquedaPermiso(permiso, "ferreteria"), false);
});
