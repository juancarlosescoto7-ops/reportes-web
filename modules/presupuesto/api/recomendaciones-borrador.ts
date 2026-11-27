import { type NextRequest } from "next/server";

import {
  consolidarCompromisosPendientes,
  NIVELES_ESTRUCTURA,
  claveHijos,
  emparejar,
  indexarBorrador,
  siguienteFragmento,
  type FilaNivel,
  normalizarRenglones2026,
  type NivelEstructura,
  type NodoRuta,
} from "@/modules/presupuesto/domain/recomendaciones-borrador";
import {
  getSupabaseSessionContext,
  jsonWithCookies,
  readSupabaseJson,
  supabaseRest,
  type SupabaseSessionContext,
} from "@/shared/infrastructure/supabase-server";

const PAGINA = 1000;
const MAX_REGISTROS = 100_000;
const MAX_ITEMS_APROBACION = 400;

const TABLAS: Record<NivelEstructura, { tabla: string; rpc: string; padre?: string }> = {
  Programa: { tabla: "borrador_programas", rpc: "crear_programa_borrador" },
  SubPrograma: { tabla: "borrador_subprogramas", rpc: "crear_subprograma_borrador", padre: "p_programa_id" },
  Proyecto: { tabla: "borrador_proyectos", rpc: "crear_proyecto_borrador", padre: "p_subprograma_id" },
  Actividad: { tabla: "borrador_actividades", rpc: "crear_actividad_borrador", padre: "p_proyecto_id" },
  Obra: { tabla: "borrador_obras", rpc: "crear_obra_borrador", padre: "p_actividad_id" },
};

type Body = Record<string, unknown>;
type Fila = Record<string, unknown>;

function clean(value: unknown) {
  return String(value ?? "").trim();
}

function parseYear(value: unknown) {
  const number = Number(value);
  return Number.isInteger(number) && number >= 2000 && number <= 2200 ? number : null;
}

function errorMessage(data: unknown, fallback: string) {
  if (data && typeof data === "object") {
    if ("message" in data) return String(data.message);
    if ("error" in data) return String(data.error);
  }
  return fallback;
}

async function leer(response: Response, fallback: string) {
  const data = await readSupabaseJson(response);
  if (!response.ok) throw new Error(errorMessage(data, fallback));
  return data;
}

async function leerPaginado(context: SupabaseSessionContext, path: string, init: RequestInit, fallback: string) {
  const filas: Fila[] = [];
  for (let desde = 0; desde < MAX_REGISTROS; desde += PAGINA) {
    const response = await supabaseRest(context, path, {
      ...init,
      cache: "no-store",
      headers: { ...(init.headers ?? {}), "Range-Unit": "items", Range: `${desde}-${desde + PAGINA - 1}` },
    });
    const data = await leer(response, fallback);
    if (!Array.isArray(data)) throw new Error(fallback);
    filas.push(...(data as Fila[]));
    if (data.length < PAGINA) break;
  }
  return filas;
}

async function rpc(context: SupabaseSessionContext, nombre: string, payload: Record<string, unknown>, fallback: string) {
  const response = await supabaseRest(context, `rpc/${nombre}`, { method: "POST", body: JSON.stringify(payload) });
  return leer(response, fallback);
}

async function buscarBorrador(context: SupabaseSessionContext, anio: number) {
  const data = await leer(
    await supabaseRest(context, `borradores_presupuesto?select=id,estado,ejercicio_base&anio=eq.${anio}&limit=1`, { cache: "no-store" }),
    "No se pudo consultar el borrador.",
  );
  const borrador = Array.isArray(data) ? (data[0] as Fila | undefined) : undefined;
  return borrador ? { id: clean(borrador.id), estado: clean(borrador.estado), ejercicioBase: Number(borrador.ejercicio_base) } : null;
}

// ---------------------------------------------------------------------------
// GET: fuentes del análisis. El cálculo se hace en el cliente contra el borrador
// recién cargado, para que cada aprobación descuente techos al instante.

export async function GET(request: NextRequest) {
  const session = await getSupabaseSessionContext(request);
  if (!session.ok) return session.response;
  const { context } = session;

  const anio = parseYear(new URL(request.url).searchParams.get("anio"));
  if (!anio) return jsonWithCookies(context, { error: "Debe indicar un año válido." }, { status: 400 });

  try {
    const borrador = await buscarBorrador(context, anio);
    if (!borrador) return jsonWithCookies(context, { error: "Primero inicie el borrador presupuestario." }, { status: 404 });
    const ejercicio = Number.isInteger(borrador.ejercicioBase) ? borrador.ejercicioBase : anio - 1;
    const advertencias: string[] = [];

    const [filas, compromisos] = await Promise.all([
      leerPaginado(context, "rpc/rpc_presupuesto_base", {
        method: "POST",
        body: JSON.stringify({ p_busqueda: null, p_fecha_desde: null, p_fecha_hasta: null }),
      }, `No se pudo cargar el presupuesto ${ejercicio}.`),
      leerPaginado(
        context,
        `compromisos_presupuestarios?select=cxp_id,tipo_compromiso,codigo_presupuestario,monto_ejecutado&ejercicio_fiscal=eq.${ejercicio}&order=id.asc`,
        { method: "GET" },
        "No se pudieron cargar los compromisos de CxP.",
      ).catch((error: unknown) => {
        advertencias.push(`Las CxP no se consideraron: ${error instanceof Error ? error.message : "error al consultar compromisos"}.`);
        return [] as Fila[];
      }),
    ]);

    const numerosCxp = [...new Set(compromisos.map((row) => clean(row.cxp_id)).filter((value) => /^\d+$/.test(value)))];
    const cuentas: Fila[] = [];
    for (let indice = 0; indice < numerosCxp.length; indice += 150) {
      const lote = numerosCxp.slice(indice, indice + 150).join(",");
      try {
        cuentas.push(...await leerPaginado(
          context,
          `cuentas_por_pagar?select=no_cxp,tipo_movimiento,estado,descripcion,haber,debe&no_cxp=in.(${lote})`,
          { method: "GET" },
          "No se pudieron cargar las cuentas por pagar.",
        ));
      } catch {
        advertencias.push("No se pudo verificar el estado de algunas CxP; se tomaron sus compromisos como pendientes.");
        break;
      }
    }

    return jsonWithCookies(context, {
      generadoEn: new Date().toISOString(),
      ejercicioBase: ejercicio,
      borradorId: borrador.id,
      renglones: normalizarRenglones2026(filas, ejercicio),
      compromisos: consolidarCompromisosPendientes(compromisos, cuentas),
      advertencias,
    });
  } catch (error) {
    return jsonWithCookies(context, { error: error instanceof Error ? error.message : "No se pudo preparar el análisis." }, { status: 500 });
  }
}

// ---------------------------------------------------------------------------
// POST: aprobar recomendaciones (crea la estructura que falte y registra el renglón).

type ItemAprobacion = { codigo: string; ruta: NodoRuta[]; objeto: string; fuente: string; tipo: string; monto: number };

function validarItem(value: unknown): ItemAprobacion | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Body;
  const ruta = Array.isArray(item.ruta) ? item.ruta : [];
  if (ruta.length !== NIVELES_ESTRUCTURA.length) return null;
  const nodos: NodoRuta[] = [];
  for (const [indice, nodo] of ruta.entries()) {
    if (!nodo || typeof nodo !== "object") return null;
    const registro = nodo as Body;
    const nodoId = clean(registro.id);
    const parsed: NodoRuta = { nivel: NIVELES_ESTRUCTURA[indice], codigo: clean(registro.codigo), fragmento: clean(registro.fragmento), nombre: clean(registro.nombre).slice(0, 300), ...(nodoId ? { id: nodoId } : {}) };
    if (registro.nivel !== parsed.nivel || !parsed.codigo || !parsed.fragmento || !parsed.nombre) return null;
    nodos.push(parsed);
  }
  const monto = Number(item.monto);
  const result = { codigo: clean(item.codigo), ruta: nodos, objeto: clean(item.objeto), fuente: clean(item.fuente), tipo: clean(item.tipo), monto };
  if (!result.codigo || !result.objeto || !result.fuente || !result.tipo || !Number.isFinite(monto) || monto <= 0) return null;
  return result;
}

const COLUMNAS_NIVEL: Record<NivelEstructura, string> = {
  Programa: "id,codigo,nombre",
  SubPrograma: "id,codigo,nombre,fragmento,programa_id",
  Proyecto: "id,codigo,nombre,fragmento,subprograma_id",
  Actividad: "id,codigo,nombre,fragmento,proyecto_id",
  Obra: "id,codigo,nombre,fragmento,actividad_id",
};

function aFilaNivel(row: Fila): FilaNivel {
  return Object.fromEntries(Object.entries(row).map(([clave, valor]) => [clave, valor === null ? null : clean(valor)])) as FilaNivel;
}

// Usa la misma ubicación que la pantalla: niveles existentes del borrador (programa por código,
// el resto por nombre); lo que falta se crea con la numeración propia del borrador.
async function aprobar(context: SupabaseSessionContext, borradorId: string, items: ItemAprobacion[]) {
  const id = encodeURIComponent(borradorId);
  const [programas, subprogramas, proyectos, actividades, obras, codigos] = await Promise.all([
    ...NIVELES_ESTRUCTURA.map((nivel) => leerPaginado(context, `${TABLAS[nivel].tabla}?select=${COLUMNAS_NIVEL[nivel]}&borrador_id=eq.${id}`, { method: "GET" }, "No se pudo cargar la estructura del borrador.")),
    leerPaginado(context, `borrador_codigos_presupuesto?select=id,obra_id,objeto,fuente,tipo_inversion,monto&borrador_id=eq.${id}&activo=eq.true`, { method: "GET" }, "No se pudieron cargar los códigos del borrador."),
  ]);
  const indice = indexarBorrador({
    programas: programas.map(aFilaNivel),
    subprogramas: subprogramas.map(aFilaNivel),
    proyectos: proyectos.map(aFilaNivel),
    actividades: actividades.map(aFilaNivel),
    obras: obras.map(aFilaNivel),
    codigos: codigos.map((row) => ({ id: clean(row.id), obra_id: clean(row.obra_id), objeto: clean(row.objeto), fuente: clean(row.fuente), tipo_inversion: clean(row.tipo_inversion), monto: Number(row.monto) || 0 })),
  });

  const resultados: { codigo: string; ok: boolean; error?: string }[] = [];
  for (const item of items) {
    try {
      let padreId = "";
      let padreCodigo = "";
      for (const paso of item.ruta) {
        const clave = claveHijos(paso.nivel, padreId);
        const hermanos = indice.hijos.get(clave) ?? [];
        let nodo: FilaNivel | null = emparejar(hermanos, paso);
        if (!nodo) {
          const fragmento = siguienteFragmento(hermanos, paso);
          const config = TABLAS[paso.nivel];
          const payload: Record<string, unknown> = { p_borrador_id: borradorId, p_nombre: paso.nombre };
          if (paso.nivel === "Programa") payload.p_codigo = fragmento;
          else Object.assign(payload, { [config.padre!]: padreId, p_fragmento: fragmento });
          const codigo = paso.nivel === "Programa" ? fragmento : `${padreCodigo} ${fragmento}`;
          const nuevoId = clean(await rpc(context, config.rpc, payload, `No se pudo crear ${paso.nivel} «${paso.nombre}».`));
          nodo = { id: nuevoId, codigo, nombre: paso.nombre, fragmento };
          indice.hijos.set(clave, [...hermanos, nodo]);
        }
        padreId = nodo.id;
        padreCodigo = nodo.codigo;
      }
      const existentes = indice.codigosPorObra.get(padreId) ?? [];
      const existente = existentes.find((codigo) => codigo.objeto === item.objeto && codigo.fuente === item.fuente && codigo.tipo_inversion === item.tipo);
      if (existente) {
        await rpc(context, "actualizar_monto_codigo_borrador", { p_codigo_id: existente.id, p_monto: item.monto }, "No se pudo actualizar el monto.");
      } else {
        const nuevo = clean(await rpc(context, "crear_codigo_presupuesto_borrador", {
          p_borrador_id: borradorId, p_obra_id: padreId, p_objeto: item.objeto, p_fuente: item.fuente,
          p_tipo_inversion: item.tipo, p_monto: item.monto,
        }, "No se pudo registrar el renglón."));
        indice.codigosPorObra.set(padreId, [...existentes, { id: nuevo, obra_id: padreId, objeto: item.objeto, fuente: item.fuente, tipo_inversion: item.tipo, monto: item.monto }]);
      }
      resultados.push({ codigo: item.codigo, ok: true });
    } catch (error) {
      resultados.push({ codigo: item.codigo, ok: false, error: error instanceof Error ? error.message : "No se pudo aprobar." });
    }
  }
  return resultados;
}

export async function POST(request: NextRequest) {
  const session = await getSupabaseSessionContext(request);
  if (!session.ok) return session.response;
  const { context } = session;
  const body = (await request.json().catch(() => ({}))) as Body;
  const accion = clean(body.accion);
  const borradorId = clean(body.borradorId);
  if (!borradorId) return jsonWithCookies(context, { error: "Debe indicar el borrador." }, { status: 400 });

  if (accion === "aprobar") {
    const crudos = Array.isArray(body.items) ? body.items : [];
    if (!crudos.length || crudos.length > MAX_ITEMS_APROBACION) {
      return jsonWithCookies(context, { error: `Debe enviar entre 1 y ${MAX_ITEMS_APROBACION} renglones.` }, { status: 400 });
    }
    const items = crudos.map(validarItem);
    if (items.some((item) => item === null)) {
      return jsonWithCookies(context, { error: "Hay renglones con estructura o monto inválido." }, { status: 400 });
    }
    try {
      const resultados = await aprobar(context, borradorId, items as ItemAprobacion[]);
      return jsonWithCookies(context, { resultados });
    } catch (error) {
      return jsonWithCookies(context, { error: error instanceof Error ? error.message : "No se pudo aprobar." }, { status: 500 });
    }
  }

  return jsonWithCookies(context, { error: "Operación no reconocida." }, { status: 400 });
}
