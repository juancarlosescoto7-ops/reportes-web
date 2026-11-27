-- Diagnóstico (SOLO LECTURA) de la Orden de Pago No. 8094.
-- Ejecutar en el SQL Editor de Supabase antes del reverso. No modifica nada.
-- Devuelve una sola fila con todo lo que la orden afectó.

with op as (select 8094::bigint as n),
pagos as (
  select h.*
  from public.bitacora_cxp h, op
  where h.accion in ('pago_parcial_con_compromiso', 'pago_multiple_con_compromiso')
    and h.metadata->>'no_orden' = op.n::text
)
select
  (select jsonb_agg(to_jsonb(e) order by e.id)
     from public.egresos e, op where e.no_orden = op.n) as egresos,
  (select jsonb_agg(to_jsonb(p) order by p.fecha_registro) from pagos p) as bitacora_pagos,
  (select jsonb_agg(to_jsonb(cp) order by cp.id)
     from public.cuentas_por_pagar cp
    where cp.no_orden_pago = (select n from op)
       or exists (select 1 from pagos p
                   where p.no_cxp = cp.no_cxp
                     and coalesce(p.tipo_movimiento, '') = coalesce(cp.tipo_movimiento, ''))
  ) as cuentas_por_pagar,
  (select jsonb_agg(to_jsonb(c))
     from public.compromisos_presupuestarios c
    where exists (select 1 from pagos p
                   where p.no_cxp = c.cxp_id
                     and coalesce(p.tipo_movimiento, '') = coalesce(c.tipo_compromiso, ''))
  ) as compromisos_actuales,
  (select jsonb_agg(to_jsonb(ep))
     from public.ejecuciones_presupuestarias ep, op where ep.orden_pago_id = op.n) as ejecuciones,
  (select jsonb_agg(to_jsonb(h) order by h.fecha_registro)
     from public.bitacora_cxp h
    where exists (select 1 from pagos p
                   where p.no_cxp = h.no_cxp
                     and coalesce(p.tipo_movimiento, '') = coalesce(h.tipo_movimiento, '')
                     and h.fecha_registro > p.fecha_registro)
  ) as bitacora_posterior_al_pago,
  (select count(*)
     from public.documentos_faltantes_orden_pago d, op where d.no_orden = op.n) as documentos_faltantes,
  (select jsonb_agg(to_jsonb(a))
     from public.orden_pago_archivos a, op where a.orden_pago = op.n) as pdf_orden,
  (select max(no_orden) from public.egresos) as ultima_orden;
