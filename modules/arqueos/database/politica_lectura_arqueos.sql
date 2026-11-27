-- Restablece la lectura de arqueos para usuarios autenticados.
--
-- Problema: public.arqueos tenía RLS activada sin ninguna política, por lo
-- que toda lectura devolvía 0 filas sin error. Como los ingresos se leen
-- siempre unidos a su arqueo (RPC reporte_arqueo_detallado_todos, que es
-- security invoker, y la consulta arqueos!inner del módulo Ingresos), ningún
-- módulo mostraba ingresos aunque public.ingresos tuviera 1,680 registros.
--
-- Solo se concede SELECT: la creación y eliminación de arqueos se hacen con
-- funciones security definer (crear_arqueo_con_depositos,
-- eliminar_arqueo_con_depositos), que no dependen de estas políticas.

begin;

alter table public.arqueos enable row level security;

grant select on table public.arqueos to authenticated;

drop policy if exists arqueos_lectura_autenticados on public.arqueos;

create policy arqueos_lectura_autenticados
  on public.arqueos
  for select
  to authenticated
  using (true);

commit;

-- Verificación (ejecutar después): debe listar la política nueva.
-- select policyname, cmd, roles from pg_policies
-- where schemaname = 'public' and tablename = 'arqueos';