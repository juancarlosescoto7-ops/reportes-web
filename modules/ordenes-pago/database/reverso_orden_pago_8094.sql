-- Reverso completo de la Orden de Pago No. 8094: deja todo como si nunca se
-- hubiera pagado. Deshace lo que hizo procesar_pago_multiple_cxp_con_compromiso:
--   * cuentas_por_pagar: devuelve debe, estado, fecha_pago y no_orden_pago.
--   * compromisos_presupuestarios: restaura el compromiso consumido por el pago.
--   * ejecuciones_presupuestarias, egresos, documentos_faltantes_orden_pago:
--     elimina las filas de la orden.
--   * bitacora_cxp: quita el evento de pago (el reporte mensual lo contaba) y
--     deja un evento 'reverso_orden_pago' para trazabilidad.
--   * egresos_cuentas_bancarias y auditoria_recomendaciones: elimina la fila
--     de la orden, si existe.
-- Todo lo modificado o borrado se copia antes en
-- public.respaldo_reversos_orden_pago.
--
-- USO
--   1. Si la orden tiene PDF, elimínelo primero desde "Documentación de
--      órdenes de pago" (así se borra también del Storage). Si no, el script
--      se detiene.
--   2. Ejecute el script tal cual: corre en SIMULACIÓN, hace todo, muestra un
--      resumen como error y deshace los cambios.
--   3. Si el resumen es correcto, cambie c_aplicar a true y ejecútelo de nuevo.
--
-- Es un único bloque DO: o se aplica completo o no se aplica nada.

do $reverso$
declare
  c_no_orden constant bigint  := 8094;
  c_aplicar  constant boolean := true;   -- false = simulación (no guarda nada)
  c_usuario  constant text    := 'reverso_orden_pago_8094';

  v_total_egreso  numeric;
  v_total_pagos   numeric;
  v_total_ejec    numeric;
  v_filas_ejec    integer;
  v_n             integer;
  v_suma          numeric;
  v_dif           numeric;
  v_completos     integer;
  v_resumen       text := '';
  r               record;
begin
  -- ---------------------------------------------------------------- validaciones
  if not exists (select 1 from public.egresos where no_orden = c_no_orden) then
    raise exception 'No existe la orden de pago % en egresos.', c_no_orden;
  end if;

  if exists (select 1 from public.orden_pago_archivos where orden_pago = c_no_orden) then
    raise exception 'La orden % tiene un PDF registrado. Elimínelo primero desde '
      'Documentación de órdenes de pago y vuelva a ejecutar.', c_no_orden;
  end if;

  create table if not exists public.respaldo_reversos_orden_pago (
    id bigserial primary key,
    no_orden bigint not null,
    tabla text not null,
    fila jsonb not null,
    respaldado_en timestamptz not null default now()
  );
  alter table public.respaldo_reversos_orden_pago enable row level security;
  revoke all on public.respaldo_reversos_orden_pago from anon, authenticated;

  drop table if exists pg_temp.tmp_rev, pg_temp.tmp_aporte;

  -- Pagos de CxP que hizo la orden, tomados de la bitácora del pago.
  create temporary table tmp_rev on commit drop as
  select
    h.id::text                                    as bitacora_id,
    h.fecha_registro,
    h.no_cxp,
    coalesce(h.tipo_movimiento, '')               as tipo_movimiento,
    (h.metadata->>'monto_pago')::numeric          as monto_pago,
    (h.metadata->>'saldo_nuevo')::numeric         as saldo_nuevo_bitacora,
    coalesce(
      (h.metadata->>'ejercicio_fiscal')::integer,
      (select max(ep.ejercicio_fiscal)
         from public.ejecuciones_presupuestarias ep
        where ep.orden_pago_id = c_no_orden)
    )                                             as ejercicio_fiscal,
    null::numeric                                 as saldo_antes,
    null::numeric                                 as saldo_despues
  from public.bitacora_cxp h
  where h.accion in ('pago_parcial_con_compromiso', 'pago_multiple_con_compromiso')
    and h.metadata->>'no_orden' = c_no_orden::text;

  if not exists (select 1 from tmp_rev) then
    if exists (select 1 from public.cuentas_por_pagar where no_orden_pago = c_no_orden)
       or exists (select 1 from public.egresos
                   where no_orden = c_no_orden and coalesce(origen, '') like 'cxp%') then
      raise exception 'La orden % viene de CxP pero no tiene evento de pago en '
        'bitacora_cxp; no se puede reconstruir con seguridad.', c_no_orden;
    end if;
  end if;

  if exists (select 1 from tmp_rev
              where monto_pago is null or monto_pago <= 0 or ejercicio_fiscal is null) then
    raise exception 'Hay eventos de pago sin monto_pago o ejercicio_fiscal en la bitácora.';
  end if;

  if exists (select 1 from tmp_rev group by no_cxp, tipo_movimiento having count(*) > 1) then
    raise exception 'La bitácora registra la misma CxP más de una vez en la orden %.', c_no_orden;
  end if;

  if exists (
    select 1 from tmp_rev t
     where (select count(*) from public.cuentas_por_pagar cp
             where cp.no_cxp = t.no_cxp
               and coalesce(cp.tipo_movimiento, '') = t.tipo_movimiento) <> 1
  ) then
    raise exception 'Alguna CxP de la orden no existe o está duplicada.';
  end if;

  perform 1
    from public.cuentas_por_pagar cp
    join tmp_rev t on t.no_cxp = cp.no_cxp
                  and t.tipo_movimiento = coalesce(cp.tipo_movimiento, '')
     for update of cp;

  update tmp_rev t
     set saldo_despues = coalesce(cp.haber, 0) - coalesce(cp.debe, 0),
         saldo_antes   = coalesce(cp.haber, 0) - coalesce(cp.debe, 0) + t.monto_pago
    from public.cuentas_por_pagar cp
   where cp.no_cxp = t.no_cxp
     and coalesce(cp.tipo_movimiento, '') = t.tipo_movimiento;

  -- La CxP no debe haber cambiado después de este pago.
  if exists (
    select 1 from tmp_rev t
      join public.cuentas_por_pagar cp
        on cp.no_cxp = t.no_cxp and coalesce(cp.tipo_movimiento, '') = t.tipo_movimiento
     where coalesce(cp.estado, '') = 'anulado'
        or coalesce(cp.debe, 0) < t.monto_pago
        or (t.saldo_nuevo_bitacora is not null
            and round(t.saldo_despues, 2) <> round(t.saldo_nuevo_bitacora, 2))
        or (cp.no_orden_pago is not null and cp.no_orden_pago <> c_no_orden)
  ) then
    raise exception 'Alguna CxP cambió después del pago (anulada, otro pago u otra orden). '
      'Revise el diagnóstico; no se reversa automáticamente.';
  end if;

  if exists (
    select 1 from tmp_rev t
      join public.bitacora_cxp h
        on h.no_cxp = t.no_cxp and coalesce(h.tipo_movimiento, '') = t.tipo_movimiento
     where h.fecha_registro > t.fecha_registro
       and (h.accion like 'pago%' or h.accion like 'depuracion%' or h.accion like 'anula%')
  ) then
    raise exception 'Hay pagos, depuraciones o anulaciones posteriores sobre alguna CxP '
      'de la orden %. No se reversa automáticamente.', c_no_orden;
  end if;

  select coalesce(sum(coalesce(haber, 0) - coalesce(debe, 0)), 0)
    into v_total_egreso
    from public.egresos where no_orden = c_no_orden;

  select coalesce(sum(monto_pago), 0) into v_total_pagos from tmp_rev;

  select coalesce(sum(monto_ejecutado), 0), count(*)
    into v_total_ejec, v_filas_ejec
    from public.ejecuciones_presupuestarias where orden_pago_id = c_no_orden;

  if exists (select 1 from tmp_rev) then
    if round(v_total_egreso, 2) <> round(v_total_pagos, 2) then
      raise exception 'El egreso (%) no cuadra con los pagos de CxP en bitácora (%).',
        v_total_egreso, v_total_pagos;
    end if;
    if abs(v_total_ejec - v_total_pagos) > 0.01 * greatest(v_filas_ejec, 1) then
      raise exception 'La ejecución presupuestaria (%) no cuadra con los pagos (%).',
        v_total_ejec, v_total_pagos;
    end if;
  end if;

  -- ---------------------------------------------------------------- respaldo
  insert into public.respaldo_reversos_orden_pago (no_orden, tabla, fila)
  select c_no_orden, 'egresos', to_jsonb(e)
    from public.egresos e where e.no_orden = c_no_orden
  union all
  select c_no_orden, 'ejecuciones_presupuestarias', to_jsonb(ep)
    from public.ejecuciones_presupuestarias ep where ep.orden_pago_id = c_no_orden
  union all
  select c_no_orden, 'documentos_faltantes_orden_pago', to_jsonb(d)
    from public.documentos_faltantes_orden_pago d where d.no_orden = c_no_orden
  union all
  select c_no_orden, 'cuentas_por_pagar', to_jsonb(cp)
    from public.cuentas_por_pagar cp
    join tmp_rev t on t.no_cxp = cp.no_cxp
                  and t.tipo_movimiento = coalesce(cp.tipo_movimiento, '')
  union all
  select c_no_orden, 'compromisos_presupuestarios', to_jsonb(c)
    from public.compromisos_presupuestarios c
    join tmp_rev t on t.no_cxp = c.cxp_id
                  and t.tipo_movimiento = coalesce(c.tipo_compromiso, '')
                  and t.ejercicio_fiscal = c.ejercicio_fiscal
  union all
  select c_no_orden, 'bitacora_cxp', to_jsonb(h)
    from public.bitacora_cxp h
    join tmp_rev t on t.bitacora_id = h.id::text;

  -- ---------------------------------------------------------------- compromisos
  -- Aporte de cada CxP parcial a la ejecución, por código, para separar lo que
  -- corresponde a la CxP pagada por completo.
  create temporary table tmp_aporte on commit drop as
  select codigo_presupuestario, actividad_id, proyecto_id, monto_ejecutado
    from public.ejecuciones_presupuestarias with no data;

  -- CxP abonadas parcialmente: el pago redujo el compromiso proporcionalmente.
  for r in select * from tmp_rev where round(saldo_despues, 2) > 0 loop
    select count(*), coalesce(sum(monto_ejecutado), 0) into v_n, v_suma
      from public.compromisos_presupuestarios c
     where c.cxp_id = r.no_cxp
       and coalesce(c.tipo_compromiso, '') = r.tipo_movimiento
       and c.ejercicio_fiscal = r.ejercicio_fiscal;

    if v_n = 0 or abs(v_suma - r.saldo_despues) > 0.01 * v_n then
      raise exception 'El compromiso de la CxP % (%) es % y su saldo es %; no cuadran.',
        r.no_cxp, r.tipo_movimiento, v_suma, r.saldo_despues;
    end if;

    insert into tmp_aporte
    select c.codigo_presupuestario, c.actividad_id, c.proyecto_id,
           round(c.monto_ejecutado * r.saldo_antes / r.saldo_despues, 2) - c.monto_ejecutado
      from public.compromisos_presupuestarios c
     where c.cxp_id = r.no_cxp
       and coalesce(c.tipo_compromiso, '') = r.tipo_movimiento
       and c.ejercicio_fiscal = r.ejercicio_fiscal;

    update public.compromisos_presupuestarios c
       set monto_ejecutado = round(c.monto_ejecutado * r.saldo_antes / r.saldo_despues, 2)
     where c.cxp_id = r.no_cxp
       and coalesce(c.tipo_compromiso, '') = r.tipo_movimiento
       and c.ejercicio_fiscal = r.ejercicio_fiscal;

    select r.saldo_antes - sum(monto_ejecutado) into v_dif
      from public.compromisos_presupuestarios c
     where c.cxp_id = r.no_cxp
       and coalesce(c.tipo_compromiso, '') = r.tipo_movimiento
       and c.ejercicio_fiscal = r.ejercicio_fiscal;

    if v_dif <> 0 then
      update public.compromisos_presupuestarios
         set monto_ejecutado = monto_ejecutado + v_dif
       where id = (select c.id from public.compromisos_presupuestarios c
                    where c.cxp_id = r.no_cxp
                      and coalesce(c.tipo_compromiso, '') = r.tipo_movimiento
                      and c.ejercicio_fiscal = r.ejercicio_fiscal
                    order by c.monto_ejecutado desc limit 1);
    end if;

    v_resumen := v_resumen || format(E'\n  CxP %s (%s): compromiso %s -> %s',
      r.no_cxp, r.tipo_movimiento, v_suma, r.saldo_antes);
  end loop;

  -- CxP liquidadas por la orden: el pago borró su compromiso; se recrea con
  -- la ejecución de la orden menos el aporte de las CxP parciales.
  select count(*) into v_completos from tmp_rev where round(saldo_despues, 2) <= 0;

  if v_completos > 1 then
    raise exception 'La orden liquidó % CxP. La ejecución está agrupada por código y no '
      'se puede repartir automáticamente entre ellas; hay que reconstruir los '
      'compromisos a mano.', v_completos;
  end if;

  if v_completos = 1 then
    select * into r from tmp_rev where round(saldo_despues, 2) <= 0;

    if exists (select 1 from public.compromisos_presupuestarios c
                where c.cxp_id = r.no_cxp
                  and coalesce(c.tipo_compromiso, '') = r.tipo_movimiento
                  and c.ejercicio_fiscal = r.ejercicio_fiscal) then
      raise exception 'La CxP % quedó liquidada pero todavía tiene compromiso; '
        'estado inesperado.', r.no_cxp;
    end if;

    insert into public.compromisos_presupuestarios (
      cxp_id, tipo_compromiso, codigo_presupuestario, actividad_id, proyecto_id,
      monto_ejecutado, fecha_ejecucion, ejercicio_fiscal, usuario_registro, fecha_registro
    )
    select
      r.no_cxp,
      cp.tipo_movimiento,
      x.codigo_presupuestario, x.actividad_id, x.proyecto_id,
      round(x.monto, 2),
      coalesce(cp.fecha, x.fecha_ejecucion),
      r.ejercicio_fiscal,
      c_usuario,
      now()
    from (
      select ep.codigo_presupuestario, ep.actividad_id, ep.proyecto_id,
             min(ep.fecha_ejecucion) as fecha_ejecucion,
             sum(ep.monto_ejecutado) - coalesce((
               select sum(a.monto_ejecutado) from tmp_aporte a
                where a.codigo_presupuestario = ep.codigo_presupuestario
                  and a.actividad_id is not distinct from ep.actividad_id
                  and a.proyecto_id is not distinct from ep.proyecto_id
             ), 0) as monto
        from public.ejecuciones_presupuestarias ep
       where ep.orden_pago_id = c_no_orden
         and ep.ejercicio_fiscal = r.ejercicio_fiscal
       group by ep.codigo_presupuestario, ep.actividad_id, ep.proyecto_id
    ) x
    join public.cuentas_por_pagar cp
      on cp.no_cxp = r.no_cxp and coalesce(cp.tipo_movimiento, '') = r.tipo_movimiento
    where round(x.monto, 2) > 0;

    get diagnostics v_n = row_count;

    select r.saldo_antes - coalesce(sum(monto_ejecutado), 0) into v_dif
      from public.compromisos_presupuestarios c
     where c.cxp_id = r.no_cxp
       and coalesce(c.tipo_compromiso, '') = r.tipo_movimiento
       and c.ejercicio_fiscal = r.ejercicio_fiscal;

    if v_n = 0 or abs(v_dif) > 0.01 * greatest(v_filas_ejec, 1) then
      raise exception 'El compromiso reconstruido de la CxP % no cuadra con su saldo % '
        '(diferencia %).', r.no_cxp, r.saldo_antes, v_dif;
    end if;

    if v_dif <> 0 then
      update public.compromisos_presupuestarios
         set monto_ejecutado = monto_ejecutado + v_dif
       where id = (select c.id from public.compromisos_presupuestarios c
                    where c.cxp_id = r.no_cxp
                      and coalesce(c.tipo_compromiso, '') = r.tipo_movimiento
                      and c.ejercicio_fiscal = r.ejercicio_fiscal
                    order by c.monto_ejecutado desc limit 1);
    end if;

    v_resumen := v_resumen || format(E'\n  CxP %s (%s): compromiso recreado por %s en %s código(s)',
      r.no_cxp, r.tipo_movimiento, r.saldo_antes, v_n);
  end if;

  -- ---------------------------------------------------------------- cuentas por pagar
  update public.cuentas_por_pagar cp
     set debe          = coalesce(cp.debe, 0) - t.monto_pago,
         estado        = case when cp.no_orden_pago = c_no_orden then 'pendiente' else cp.estado end,
         fecha_pago    = case when cp.no_orden_pago = c_no_orden then null else cp.fecha_pago end,
         no_orden_pago = case when cp.no_orden_pago = c_no_orden then null else cp.no_orden_pago end
    from tmp_rev t
   where cp.no_cxp = t.no_cxp
     and coalesce(cp.tipo_movimiento, '') = t.tipo_movimiento;
  get diagnostics v_n = row_count;
  v_resumen := v_resumen || format(E'\n  cuentas_por_pagar devueltas: %s', v_n);

  -- ---------------------------------------------------------------- bitácora
  delete from public.bitacora_cxp h
   using tmp_rev t
   where h.id::text = t.bitacora_id;
  get diagnostics v_n = row_count;
  v_resumen := v_resumen || format(E'\n  eventos de pago quitados de bitacora_cxp: %s', v_n);

  insert into public.bitacora_cxp (no_cxp, tipo_movimiento, accion, detalle, usuario, metadata)
  select t.no_cxp, nullif(t.tipo_movimiento, ''), 'reverso_orden_pago',
         format('Se reversó la orden de pago %s; la CxP vuelve al estado previo al pago.', c_no_orden),
         c_usuario,
         jsonb_build_object('no_orden_reversada', c_no_orden, 'monto_devuelto', t.monto_pago,
                            'saldo_restaurado', t.saldo_antes)
    from tmp_rev t;

  -- ---------------------------------------------------------------- orden de pago
  delete from public.ejecuciones_presupuestarias where orden_pago_id = c_no_orden;
  get diagnostics v_n = row_count;
  v_resumen := v_resumen || format(E'\n  ejecuciones_presupuestarias eliminadas: %s (total %s)', v_n, v_total_ejec);

  delete from public.documentos_faltantes_orden_pago where no_orden = c_no_orden;
  get diagnostics v_n = row_count;
  v_resumen := v_resumen || format(E'\n  documentos_faltantes_orden_pago eliminados: %s', v_n);

  if to_regclass('public.egresos_cuentas_bancarias') is not null then
    execute 'insert into public.respaldo_reversos_orden_pago (no_orden, tabla, fila)
             select $1, ''egresos_cuentas_bancarias'', to_jsonb(x)
               from public.egresos_cuentas_bancarias x where x.no_orden = $1'
      using c_no_orden;
    execute 'delete from public.egresos_cuentas_bancarias where no_orden = $1' using c_no_orden;
    get diagnostics v_n = row_count;
    v_resumen := v_resumen || format(E'\n  cuenta bancaria asignada eliminada: %s', v_n);
  end if;

  if to_regclass('public.auditoria_recomendaciones') is not null then
    execute 'insert into public.respaldo_reversos_orden_pago (no_orden, tabla, fila)
             select $1, ''auditoria_recomendaciones'', to_jsonb(x)
               from public.auditoria_recomendaciones x where x.no_orden = $1'
      using c_no_orden;
    execute 'delete from public.auditoria_recomendaciones where no_orden = $1' using c_no_orden;
    get diagnostics v_n = row_count;
    v_resumen := v_resumen || format(E'\n  recomendación de auditoría eliminada: %s', v_n);
  end if;

  delete from public.egresos where no_orden = c_no_orden;
  get diagnostics v_n = row_count;
  v_resumen := v_resumen || format(E'\n  filas de egresos eliminadas: %s (total %s)', v_n, v_total_egreso);

  v_resumen := format('Orden %s, %s CxP:', c_no_orden, (select count(*) from tmp_rev)) || v_resumen;

  if not c_aplicar then
    raise exception E'SIMULACIÓN OK, no se guardó nada. Cambie c_aplicar a true para aplicar.\n%', v_resumen;
  end if;

  raise notice E'REVERSO APLICADO.\n%', v_resumen;
end;
$reverso$;
