-- Permisos de operación de negocio.
--
-- Crea:
--   public.permisos_operacion_config   (fila única: correlativo, vigencia, calibración)
--   public.permisos_operacion          (permisos emitidos)
--   rol TRIBUTACION y permiso EMITIR_PERMISOS_OPERACION
--   RPC de gestión (solo Tributación y Administración)
--   RPC pública verificar_permiso_operacion (consultada por el QR)
--
-- Las tablas no tienen políticas RLS: todo acceso pasa por las funciones
-- security definer, que validan el rol del usuario.

begin;

create table if not exists public.permisos_operacion_config (
  id smallint primary key default 1 check (id = 1),
  prefijo text not null default 'N°',
  digitos smallint not null default 4 check (digitos between 1 and 10),
  siguiente_numero integer not null default 1 check (siguiente_numero > 0),
  anio_vigencia smallint not null default 2027,
  fecha_vencimiento date not null default date '2027-12-31',
  url_base_verificacion text,
  ajuste_horizontal_mm numeric(5,1) not null default 0 check (ajuste_horizontal_mm between -30 and 30),
  ajuste_vertical_mm numeric(5,1) not null default 0 check (ajuste_vertical_mm between -30 and 30),
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid
);

insert into public.permisos_operacion_config (id) values (1)
on conflict (id) do nothing;

create table if not exists public.permisos_operacion (
  id uuid primary key default gen_random_uuid(),
  numero integer not null check (numero > 0),
  numero_formateado text not null,
  anio_vigencia smallint not null,
  codigo_verificacion text not null unique,
  nombre_negocio text not null,
  propietario text not null,
  ubicacion text not null,
  clase_negocio text not null,
  actividad_principal text not null,
  rtn_rtm text not null,
  fecha_expedicion date not null,
  fecha_vencimiento date not null,
  estado text not null default 'EMITIDO' check (estado in ('EMITIDO', 'ANULADO')),
  motivo_anulacion text,
  anulado_en timestamptz,
  anulado_por uuid,
  impresiones integer not null default 0,
  ultima_impresion timestamptz,
  emitido_por uuid not null,
  emitido_por_nombre text,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  constraint permisos_operacion_numero_unico unique (anio_vigencia, numero)
);

create index if not exists permisos_operacion_creado_en_idx
  on public.permisos_operacion (creado_en desc);

alter table public.permisos_operacion_config enable row level security;
alter table public.permisos_operacion enable row level security;

revoke all on public.permisos_operacion_config from anon, authenticated;
revoke all on public.permisos_operacion from anon, authenticated;

-- Rol y permiso del sistema.
insert into public.roles (codigo, nombre, descripcion, activo)
select 'TRIBUTACION', 'Tributación', 'Emisión de permisos de operación de negocio', true
where not exists (select 1 from public.roles where codigo = 'TRIBUTACION');

insert into public.permisos (codigo, nombre, descripcion, modulo, ruta, activo)
select
  'EMITIR_PERMISOS_OPERACION',
  'Emitir permisos de operación',
  'Registrar, imprimir y anular permisos de operación de negocio',
  'Tributación',
  '/tributacion/permisos-operacion',
  true
where not exists (
  select 1 from public.permisos where codigo = 'EMITIR_PERMISOS_OPERACION'
);

insert into public.rol_permisos (rol_id, permiso_id)
select r.id, p.id
from public.roles r
cross join public.permisos p
where r.codigo in ('TRIBUTACION', 'ADMIN')
  and p.codigo = 'EMITIR_PERMISOS_OPERACION'
  and not exists (
    select 1 from public.rol_permisos rp
    where rp.rol_id = r.id and rp.permiso_id = p.id
  );

-- Autorización.
create or replace function public.puede_gestionar_permisos_operacion()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.obtener_mis_permisos() as permiso
    where permiso.permiso_codigo = 'EMITIR_PERMISOS_OPERACION'
       or permiso.rol_codigo in ('TRIBUTACION', 'ADMIN')
  );
$$;

create or replace function public.exigir_gestion_permisos_operacion()
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.puede_gestionar_permisos_operacion() then
    raise exception using
      errcode = '42501',
      message = 'Solo Tributación puede gestionar permisos de operación.';
  end if;
end;
$$;

create or replace function public.formatear_numero_permiso_operacion(
  p_prefijo text,
  p_digitos integer,
  p_numero integer
)
returns text
language sql
immutable
set search_path = public
as $
  select coalesce(p_prefijo, '') ||
    case
      when length(p_numero::text) >= p_digitos then p_numero::text
      else lpad(p_numero::text, p_digitos, '0')
    end;
$$;

-- Texto obligatorio, limpio y con longitud máxima.
create or replace function public.texto_permiso_operacion(
  p_datos jsonb,
  p_campo text,
  p_etiqueta text,
  p_maximo integer
)
returns text
language plpgsql
immutable
set search_path = public
as $
declare
  v_valor text := regexp_replace(trim(coalesce(p_datos ->> p_campo, '')), '\s+', ' ', 'g');
begin
  if v_valor = '' then
    raise exception 'El campo % es obligatorio.', p_etiqueta;
  end if;
  if length(v_valor) > p_maximo then
    raise exception 'El campo % no puede exceder % caracteres.', p_etiqueta, p_maximo;
  end if;
  return v_valor;
end;
$$;

-- Configuración.
create or replace function public.obtener_config_permisos_operacion()
returns setof public.permisos_operacion_config
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.exigir_gestion_permisos_operacion();
  return query select * from public.permisos_operacion_config where id = 1;
end;
$$;

create or replace function public.guardar_config_permisos_operacion(p_config jsonb)
returns setof public.permisos_operacion_config
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actual public.permisos_operacion_config;
  v_url text := nullif(trim(coalesce(p_config ->> 'url_base_verificacion', '')), '');
begin
  perform public.exigir_gestion_permisos_operacion();

  select * into v_actual from public.permisos_operacion_config where id = 1 for update;

  if v_url is not null and v_url !~* '^https?://[^\s/]+' then
    raise exception 'La dirección de verificación debe comenzar con http:// o https://';
  end if;

  update public.permisos_operacion_config set
    prefijo = left(coalesce(p_config ->> 'prefijo', v_actual.prefijo), 20),
    digitos = coalesce((p_config ->> 'digitos')::smallint, v_actual.digitos),
    siguiente_numero = coalesce((p_config ->> 'siguiente_numero')::integer, v_actual.siguiente_numero),
    anio_vigencia = coalesce((p_config ->> 'anio_vigencia')::smallint, v_actual.anio_vigencia),
    fecha_vencimiento = coalesce((p_config ->> 'fecha_vencimiento')::date, v_actual.fecha_vencimiento),
    url_base_verificacion = case
      when p_config ? 'url_base_verificacion' then rtrim(v_url, '/')
      else v_actual.url_base_verificacion
    end,
    ajuste_horizontal_mm = coalesce((p_config ->> 'ajuste_horizontal_mm')::numeric, v_actual.ajuste_horizontal_mm),
    ajuste_vertical_mm = coalesce((p_config ->> 'ajuste_vertical_mm')::numeric, v_actual.ajuste_vertical_mm),
    actualizado_en = now(),
    actualizado_por = auth.uid()
  where id = 1;

  return query select * from public.permisos_operacion_config where id = 1;
end;
$$;

-- Emisión: toma el correlativo con bloqueo para que nunca se repita.
create or replace function public.emitir_permiso_operacion(p_datos jsonb)
returns setof public.permisos_operacion
language plpgsql
security definer
set search_path = public
as $$
declare
  v_config public.permisos_operacion_config;
  v_id uuid;
  v_nombre_usuario text;
begin
  perform public.exigir_gestion_permisos_operacion();

  select * into v_config from public.permisos_operacion_config where id = 1 for update;

  if exists (
    select 1 from public.permisos_operacion
    where anio_vigencia = v_config.anio_vigencia and numero = v_config.siguiente_numero
  ) then
    raise exception 'El correlativo % ya fue utilizado en %. Ajuste el siguiente número en la configuración.',
      public.formatear_numero_permiso_operacion(v_config.prefijo, v_config.digitos, v_config.siguiente_numero),
      v_config.anio_vigencia;
  end if;

  select nombre into v_nombre_usuario from public.usuarios_sistema where id = auth.uid();

  insert into public.permisos_operacion (
    numero, numero_formateado, anio_vigencia, codigo_verificacion,
    nombre_negocio, propietario, ubicacion, clase_negocio, actividad_principal, rtn_rtm,
    fecha_expedicion, fecha_vencimiento, emitido_por, emitido_por_nombre
  ) values (
    v_config.siguiente_numero,
    public.formatear_numero_permiso_operacion(v_config.prefijo, v_config.digitos, v_config.siguiente_numero),
    v_config.anio_vigencia,
    left(replace(gen_random_uuid()::text, '-', ''), 20),
    public.texto_permiso_operacion(p_datos, 'nombre_negocio', 'nombre del negocio', 120),
    public.texto_permiso_operacion(p_datos, 'propietario', 'propietario', 120),
    public.texto_permiso_operacion(p_datos, 'ubicacion', 'ubicación', 240),
    public.texto_permiso_operacion(p_datos, 'clase_negocio', 'clase de negocio', 60),
    public.texto_permiso_operacion(p_datos, 'actividad_principal', 'actividad principal', 80),
    public.texto_permiso_operacion(p_datos, 'rtn_rtm', 'RTN/RTM', 40),
    coalesce(nullif(p_datos ->> 'fecha_expedicion', '')::date, current_date),
    v_config.fecha_vencimiento,
    auth.uid(),
    v_nombre_usuario
  )
  returning id into v_id;

  update public.permisos_operacion_config
  set siguiente_numero = v_config.siguiente_numero + 1
  where id = 1;

  return query select * from public.permisos_operacion where id = v_id;
end;
$$;

-- Corrección de datos (conserva número y código QR).
create or replace function public.actualizar_permiso_operacion(p_id uuid, p_datos jsonb)
returns setof public.permisos_operacion
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.exigir_gestion_permisos_operacion();

  update public.permisos_operacion set
    nombre_negocio = public.texto_permiso_operacion(p_datos, 'nombre_negocio', 'nombre del negocio', 120),
    propietario = public.texto_permiso_operacion(p_datos, 'propietario', 'propietario', 120),
    ubicacion = public.texto_permiso_operacion(p_datos, 'ubicacion', 'ubicación', 240),
    clase_negocio = public.texto_permiso_operacion(p_datos, 'clase_negocio', 'clase de negocio', 60),
    actividad_principal = public.texto_permiso_operacion(p_datos, 'actividad_principal', 'actividad principal', 80),
    rtn_rtm = public.texto_permiso_operacion(p_datos, 'rtn_rtm', 'RTN/RTM', 40),
    fecha_expedicion = coalesce(nullif(p_datos ->> 'fecha_expedicion', '')::date, fecha_expedicion),
    actualizado_en = now()
  where id = p_id and estado = 'EMITIDO';

  if not found then
    raise exception 'El permiso no existe o está anulado.';
  end if;

  return query select * from public.permisos_operacion where id = p_id;
end;
$$;

create or replace function public.anular_permiso_operacion(p_id uuid, p_motivo text)
returns setof public.permisos_operacion
language plpgsql
security definer
set search_path = public
as $$
declare
  v_motivo text := trim(coalesce(p_motivo, ''));
begin
  perform public.exigir_gestion_permisos_operacion();

  if length(v_motivo) < 5 then
    raise exception 'Indique el motivo de la anulación.';
  end if;

  update public.permisos_operacion set
    estado = 'ANULADO',
    motivo_anulacion = left(v_motivo, 500),
    anulado_en = now(),
    anulado_por = auth.uid(),
    actualizado_en = now()
  where id = p_id and estado = 'EMITIDO';

  if not found then
    raise exception 'El permiso no existe o ya está anulado.';
  end if;

  return query select * from public.permisos_operacion where id = p_id;
end;
$$;

create or replace function public.registrar_impresion_permiso_operacion(p_id uuid)
returns setof public.permisos_operacion
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.exigir_gestion_permisos_operacion();

  update public.permisos_operacion set
    impresiones = impresiones + 1,
    ultima_impresion = now()
  where id = p_id and estado = 'EMITIDO';

  if not found then
    raise exception 'No se puede imprimir un permiso anulado.';
  end if;

  return query select * from public.permisos_operacion where id = p_id;
end;
$$;

create or replace function public.listar_permisos_operacion()
returns setof public.permisos_operacion
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.exigir_gestion_permisos_operacion();
  return query
    select * from public.permisos_operacion
    order by anio_vigencia desc, numero desc;
end;
$$;

-- Verificación pública: solo devuelve lo que ya está impreso en el permiso.
create or replace function public.verificar_permiso_operacion(p_codigo text)
returns table (
  numero_formateado text,
  anio_vigencia smallint,
  nombre_negocio text,
  propietario text,
  ubicacion text,
  clase_negocio text,
  actividad_principal text,
  rtn_rtm text,
  fecha_expedicion date,
  fecha_vencimiento date,
  estado text,
  anulado_en timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.numero_formateado,
    p.anio_vigencia,
    p.nombre_negocio,
    p.propietario,
    p.ubicacion,
    p.clase_negocio,
    p.actividad_principal,
    p.rtn_rtm,
    p.fecha_expedicion,
    p.fecha_vencimiento,
    case
      when p.estado = 'ANULADO' then 'ANULADO'
      when (now() at time zone 'America/Tegucigalpa')::date > p.fecha_vencimiento then 'VENCIDO'
      else 'VIGENTE'
    end,
    p.anulado_en
  from public.permisos_operacion p
  where p.codigo_verificacion = lower(trim(coalesce(p_codigo, '')))
    and p_codigo ~* '^[0-9a-f]{20}$';
$$;

revoke all on function public.puede_gestionar_permisos_operacion() from public, anon;
revoke all on function public.exigir_gestion_permisos_operacion() from public, anon, authenticated;
revoke all on function public.obtener_config_permisos_operacion() from public, anon;
revoke all on function public.guardar_config_permisos_operacion(jsonb) from public, anon;
revoke all on function public.emitir_permiso_operacion(jsonb) from public, anon;
revoke all on function public.actualizar_permiso_operacion(uuid, jsonb) from public, anon;
revoke all on function public.anular_permiso_operacion(uuid, text) from public, anon;
revoke all on function public.registrar_impresion_permiso_operacion(uuid) from public, anon;
revoke all on function public.listar_permisos_operacion() from public, anon;

grant execute on function public.puede_gestionar_permisos_operacion() to authenticated;
grant execute on function public.obtener_config_permisos_operacion() to authenticated;
grant execute on function public.guardar_config_permisos_operacion(jsonb) to authenticated;
grant execute on function public.emitir_permiso_operacion(jsonb) to authenticated;
grant execute on function public.actualizar_permiso_operacion(uuid, jsonb) to authenticated;
grant execute on function public.anular_permiso_operacion(uuid, text) to authenticated;
grant execute on function public.registrar_impresion_permiso_operacion(uuid) to authenticated;
grant execute on function public.listar_permisos_operacion() to authenticated;
grant execute on function public.verificar_permiso_operacion(text) to anon, authenticated;

commit;
