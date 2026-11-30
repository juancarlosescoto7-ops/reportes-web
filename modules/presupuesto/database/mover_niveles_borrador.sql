-- Mover niveles y renglones del borrador a otro padre, con todo lo que contienen y sus montos.
-- Los códigos de la rama se recalculan; no elimina datos al instalarse.

grant update(fragmento, codigo, programa_id) on public.borrador_subprogramas to authenticated;
grant update(fragmento, codigo, subprograma_id) on public.borrador_proyectos to authenticated;
grant update(fragmento, codigo, proyecto_id) on public.borrador_actividades to authenticated;
grant update(fragmento, codigo, actividad_id) on public.borrador_obras to authenticated;

-- Lleva un subprograma, proyecto, actividad u obra bajo otro padre del nivel superior. Conserva su
-- número si está libre en el destino; si no, toma el siguiente. Devuelve su nuevo código.
create or replace function public.mover_nivel_borrador(p_nivel text, p_nivel_id uuid, p_padre_id uuid)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  v_tabla text; v_tabla_padre text; v_columna_padre text;
  v_borrador uuid; v_estado text; v_padre_actual uuid;
  v_fragmento text; v_codigo_padre text; v_nuevo text;
  v_subprogramas uuid[]; v_proyectos uuid[]; v_actividades uuid[]; v_obras uuid[];
begin
  select t, tp, cp into v_tabla, v_tabla_padre, v_columna_padre from (values
    ('SubPrograma', 'borrador_subprogramas', 'borrador_programas', 'programa_id'),
    ('Proyecto', 'borrador_proyectos', 'borrador_subprogramas', 'subprograma_id'),
    ('Actividad', 'borrador_actividades', 'borrador_proyectos', 'proyecto_id'),
    ('Obra', 'borrador_obras', 'borrador_actividades', 'actividad_id')
  ) as v(n, t, tp, cp) where n = p_nivel;
  if v_tabla is null or p_nivel_id is null or p_padre_id is null then
    raise exception 'Debe indicar el nivel a mover y su nuevo destino.';
  end if;
  if auth.uid() is null or not exists(select 1 from public.obtener_mis_permisos() p where p.permiso_codigo='VER_PRESUPUESTO') then
    raise exception 'No tiene permiso para editar el borrador.';
  end if;
  execute format('select borrador_id from public.%I where id=$1', v_tabla) into v_borrador using p_nivel_id;
  if v_borrador is null then raise exception 'El nivel ya no está disponible.'; end if;
  select estado into v_estado from public.borradores_presupuesto where id=v_borrador and creado_por=auth.uid() for update;
  if v_estado is distinct from 'BORRADOR' then raise exception 'Solo puede mover elementos de borradores creados por usted.'; end if;

  execute format('select %I, fragmento from public.%I where id=$1 and borrador_id=$2 for update', v_columna_padre, v_tabla)
    into v_padre_actual, v_fragmento using p_nivel_id, v_borrador;
  execute format('select codigo from public.%I where id=$1 and borrador_id=$2 for update', v_tabla_padre)
    into v_codigo_padre using p_padre_id, v_borrador;
  if v_codigo_padre is null then raise exception 'El destino ya no está disponible en el borrador.'; end if;
  if v_padre_actual = p_padre_id then
    execute format('select codigo from public.%I where id=$1', v_tabla) into v_nuevo using p_nivel_id;
    return v_nuevo;
  end if;

  v_nuevo := v_codigo_padre || ' ' || v_fragmento;
  if exists(select 1 from public.borrador_programas where borrador_id=v_borrador and codigo=v_nuevo)
    or exists(select 1 from public.borrador_subprogramas where borrador_id=v_borrador and codigo=v_nuevo)
    or exists(select 1 from public.borrador_proyectos where borrador_id=v_borrador and codigo=v_nuevo)
    or exists(select 1 from public.borrador_actividades where borrador_id=v_borrador and codigo=v_nuevo)
    or exists(select 1 from public.borrador_obras where borrador_id=v_borrador and codigo=v_nuevo) then
    execute format('select (coalesce(max(fragmento::bigint), 0) + 1)::text from public.%I where borrador_id=$1 and %I=$2 and fragmento ~ ''^[0-9]+$''', v_tabla, v_columna_padre)
      into v_fragmento using v_borrador, p_padre_id;
    v_nuevo := v_codigo_padre || ' ' || v_fragmento;
  end if;

  execute format('update public.%I set %I=$1, fragmento=$2, codigo=$3 where id=$4', v_tabla, v_columna_padre)
    using p_padre_id, v_fragmento, v_nuevo, p_nivel_id;

  -- La rama completa, de arriba hacia abajo: cada hijo toma el código nuevo de su padre.
  if p_nivel = 'SubPrograma' then v_subprogramas := array[p_nivel_id]; end if;
  if p_nivel = 'Proyecto' then v_proyectos := array[p_nivel_id]; end if;
  if p_nivel = 'Actividad' then v_actividades := array[p_nivel_id]; end if;
  if p_nivel = 'Obra' then v_obras := array[p_nivel_id]; end if;

  if v_subprogramas is not null then
    with cambiados as (
      update public.borrador_proyectos h set codigo = p.codigo || ' ' || h.fragmento
      from public.borrador_subprogramas p
      where p.id = h.subprograma_id and h.borrador_id = v_borrador and h.subprograma_id = any(v_subprogramas)
      returning h.id
    ) select array_agg(id) into v_proyectos from cambiados;
  end if;
  if v_proyectos is not null then
    with cambiados as (
      update public.borrador_actividades h set codigo = p.codigo || ' ' || h.fragmento
      from public.borrador_proyectos p
      where p.id = h.proyecto_id and h.borrador_id = v_borrador and h.proyecto_id = any(v_proyectos)
      returning h.id
    ) select array_agg(id) into v_actividades from cambiados;
  end if;
  if v_actividades is not null then
    with cambiados as (
      update public.borrador_obras h set codigo = p.codigo || ' ' || h.fragmento
      from public.borrador_actividades p
      where p.id = h.actividad_id and h.borrador_id = v_borrador and h.actividad_id = any(v_actividades)
      returning h.id
    ) select array_agg(id) into v_obras from cambiados;
  end if;

  -- Los renglones conservan su monto; el trigger recalcula su código y valida la fuente y el techo
  -- del programa nuevo. Los retirados también se actualizan para no dejar códigos viejos.
  if v_obras is not null then
    update public.borrador_codigos_presupuesto c
    set codigo = o.codigo || ' ' || c.objeto || ' ' || c.fuente || ' ' || c.tipo_inversion
    from public.borrador_obras o
    where o.id = c.obra_id and c.borrador_id = v_borrador and c.obra_id = any(v_obras);
  end if;

  update public.borradores_presupuesto set actualizado_en=now() where id=v_borrador;
  return v_nuevo;
end $$;

-- Lleva un renglón a otra obra con su monto. Si la obra ya tiene el mismo objeto, fuente y tipo,
-- los montos se suman en ese renglón. Devuelve el renglón que queda con el monto.
create or replace function public.mover_codigo_borrador(p_codigo_id uuid, p_obra_id uuid)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_codigo public.borrador_codigos_presupuesto%rowtype;
  v_estado text; v_existente uuid;
begin
  if p_codigo_id is null or p_obra_id is null then raise exception 'Debe indicar el renglón y la obra de destino.'; end if;
  if auth.uid() is null or not exists(select 1 from public.obtener_mis_permisos() p where p.permiso_codigo='VER_PRESUPUESTO') then
    raise exception 'No tiene permiso para editar el borrador.';
  end if;
  select * into v_codigo from public.borrador_codigos_presupuesto where id=p_codigo_id and activo;
  if v_codigo.id is null then raise exception 'El renglón ya no está disponible.'; end if;
  select estado into v_estado from public.borradores_presupuesto where id=v_codigo.borrador_id and creado_por=auth.uid() for update;
  if v_estado is distinct from 'BORRADOR' then raise exception 'Solo puede mover renglones de borradores creados por usted.'; end if;
  perform 1 from public.borrador_codigos_presupuesto where id=p_codigo_id for update;
  if not exists(select 1 from public.borrador_obras where id=p_obra_id and borrador_id=v_codigo.borrador_id) then
    raise exception 'La obra de destino ya no está disponible en el borrador.';
  end if;
  if v_codigo.obra_id = p_obra_id then return p_codigo_id; end if;

  select id into v_existente from public.borrador_codigos_presupuesto
  where borrador_id=v_codigo.borrador_id and obra_id=p_obra_id and activo
    and objeto=v_codigo.objeto and fuente=v_codigo.fuente and tipo_inversion=v_codigo.tipo_inversion
  for update;
  if v_existente is not null then
    update public.borrador_codigos_presupuesto set activo=false where id=p_codigo_id;
    update public.borrador_codigos_presupuesto set monto=monto+v_codigo.monto where id=v_existente;
    update public.borradores_presupuesto set actualizado_en=now() where id=v_codigo.borrador_id;
    return v_existente;
  end if;

  update public.borrador_codigos_presupuesto set obra_id=p_obra_id where id=p_codigo_id;
  update public.borradores_presupuesto set actualizado_en=now() where id=v_codigo.borrador_id;
  return p_codigo_id;
end $$;

revoke all on function public.mover_nivel_borrador(text,uuid,uuid) from public, anon;
revoke all on function public.mover_codigo_borrador(uuid,uuid) from public, anon;
grant execute on function public.mover_nivel_borrador(text,uuid,uuid) to authenticated;
grant execute on function public.mover_codigo_borrador(uuid,uuid) to authenticated;
notify pgrst, 'reload schema';
