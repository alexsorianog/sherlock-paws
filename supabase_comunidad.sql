-- =====================================================================
--  Sherlock Paws · Comunidad (diciembre 2026)
--   1) Muro de agradecimiento (donativos) y negocios aliados
--   2) Liga privada para quien reporta desde el formulario público
--  Copia TODO en Supabase → SQL Editor → New query → Run.
--  Se puede ejecutar varias veces sin romper nada.
-- =====================================================================

-- ---------- 1) Donativos (solo administradores; el muro público solo muestra a quien aceptó) ----------
create table if not exists public.sp_donativos (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  created_by  uuid default auth.uid(),
  nombre      text not null,
  anonimo     boolean not null default false,
  tipo        text not null default 'especie',
  que         text,
  fecha       date not null default current_date,
  publicar    boolean not null default false,
  notas       text
);
alter table public.sp_donativos drop constraint if exists sp_donativos_check;
alter table public.sp_donativos add constraint sp_donativos_check check (
  char_length(nombre) between 1 and 80 and tipo in ('especie','dinero','servicio','otro') and
  coalesce(char_length(que),0) <= 200 and coalesce(char_length(notas),0) <= 500
);
alter table public.sp_donativos enable row level security;
drop policy if exists "sp_donativos_admin" on public.sp_donativos;
create policy "sp_donativos_admin" on public.sp_donativos for all to authenticated
  using (public.sp_es_admin()) with check (public.sp_es_admin());
grant select, insert, update, delete on public.sp_donativos to authenticated;

-- ---------- Negocios aliados ----------
create table if not exists public.sp_aliados (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  nombre      text not null,
  tipo        text not null default 'veterinaria',
  ofrece      text,
  zona        text,
  liga        text,
  whatsapp    text,
  logo_path   text,
  activo      boolean not null default true,
  orden       integer not null default 0
);
alter table public.sp_aliados drop constraint if exists sp_aliados_check;
alter table public.sp_aliados add constraint sp_aliados_check check (
  char_length(nombre) between 2 and 100 and
  tipo in ('veterinaria','tienda','estetica','albergue','negocio','otro') and
  coalesce(char_length(ofrece),0) <= 200 and coalesce(char_length(zona),0) <= 100 and
  (liga is null or (liga ~* '^https?://' and char_length(liga) <= 300)) and
  (whatsapp is null or whatsapp ~ '^[0-9+ ]{8,20}$') and
  coalesce(char_length(logo_path),0) <= 300
);
alter table public.sp_aliados enable row level security;
drop policy if exists "sp_aliados_admin" on public.sp_aliados;
create policy "sp_aliados_admin" on public.sp_aliados for all to authenticated
  using (public.sp_es_admin()) with check (public.sp_es_admin());
grant select, insert, update, delete on public.sp_aliados to authenticated;

-- Lo que ve el público (apoya.html): nombres que aceptaron aparecer (sin montos ni notas) y aliados activos
create or replace function public.sp_publico_gracias() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'donadores', (select coalesce(json_agg(json_build_object(
         'nombre', case when anonimo then null else nombre end,
         'tipo', tipo, 'anio', extract(year from fecha)::int) order by fecha desc), '[]'::json)
       from public.sp_donativos where publicar),
    'aliados', (select coalesce(json_agg(json_build_object(
         'id', id, 'nombre', nombre, 'tipo', tipo, 'ofrece', ofrece, 'zona', zona,
         'liga', liga, 'whatsapp', whatsapp, 'logo_path', logo_path) order by orden, nombre), '[]'::json)
       from public.sp_aliados where activo)
  );
$$;
grant execute on function public.sp_publico_gracias() to anon, authenticated;

-- ---------- 2) Liga privada del dueño ----------
-- Se guarda solo la "huella" (sha256) de la clave; la clave real solo la tiene quien reportó.
create extension if not exists pgcrypto with schema extensions;
alter table public.sp_reportes add column if not exists token_hash text;

create or replace function public.sp_dueno_ok(p_id uuid, p_token text) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select exists (select 1 from public.sp_reportes
                 where id = p_id and token_hash is not null and char_length(coalesce(p_token,'')) >= 20
                   and token_hash = encode(digest(p_token, 'sha256'), 'hex'));
$$;
revoke all on function public.sp_dueno_ok(uuid, text) from public, anon, authenticated;

create or replace function public.sp_dueno_ver(p_id uuid, p_token text) returns json
language plpgsql stable security definer set search_path = public as $$
declare res json;
begin
  if not public.sp_dueno_ok(p_id, p_token) then return null; end if;
  select json_build_object('id', id, 'tipo', tipo, 'especie', especie, 'tamano', tamano, 'estado', estado,
         'fecha_evento', fecha_evento, 'zona', zona, 'nombre_perro', nombre_perro, 'raza', raza,
         'color', color, 'sexo', sexo, 'senas', senas, 'foto_path', foto_path,
         'contacto_nombre', contacto_nombre, 'contacto_telefono', contacto_telefono,
         'contacto_publico', contacto_publico, 'created_at', created_at)
    into res from public.sp_reportes where id = p_id;
  return res;
end $$;

create or replace function public.sp_dueno_actualizar(p_id uuid, p_token text, p_cambios jsonb) returns json
language plpgsql security definer set search_path = public as $$
declare actual text; nuevo text;
begin
  if not public.sp_dueno_ok(p_id, p_token) then raise exception 'Liga no válida' using errcode = '42501'; end if;
  select estado into actual from public.sp_reportes where id = p_id;
  nuevo := actual;
  if p_cambios ? 'estado' and p_cambios->>'estado' in ('reunido','cerrado') and actual in ('activo','pendiente') then
    -- un reporte que nadie aprobó no se publica en "Ya están en casa": se cierra
    nuevo := case when actual = 'pendiente' then 'cerrado' else p_cambios->>'estado' end;
  end if;
  update public.sp_reportes set
    estado            = nuevo,
    contacto_publico  = case when p_cambios ? 'contacto_publico' then coalesce((p_cambios->>'contacto_publico')::boolean, contacto_publico) else contacto_publico end,
    contacto_nombre   = case when p_cambios ? 'contacto_nombre' then nullif(left(trim(p_cambios->>'contacto_nombre'), 80), '') else contacto_nombre end,
    contacto_telefono = case when p_cambios ? 'contacto_telefono' then nullif(left(regexp_replace(p_cambios->>'contacto_telefono', '[^0-9+ ]', '', 'g'), 20), '') else contacto_telefono end,
    senas             = case when p_cambios ? 'senas' then nullif(left(trim(p_cambios->>'senas'), 500), '') else senas end
  where id = p_id;
  return public.sp_dueno_ver(p_id, p_token);
end $$;

create or replace function public.sp_dueno_borrar(p_id uuid, p_token text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.sp_dueno_ok(p_id, p_token) then raise exception 'Liga no válida' using errcode = '42501'; end if;
  delete from public.sp_reportes where id = p_id;
  return true;
end $$;

grant execute on function public.sp_dueno_ver(uuid, text)                to anon, authenticated;
grant execute on function public.sp_dueno_actualizar(uuid, text, jsonb)  to anon, authenticated;
grant execute on function public.sp_dueno_borrar(uuid, text)             to anon, authenticated;

-- ---------- Comprobación (deben salir 3 ✅) ----------
select '✅ muro de agradecimiento' as listo where exists (select 1 from information_schema.tables where table_name = 'sp_donativos')
union all select '✅ negocios aliados' where exists (select 1 from information_schema.tables where table_name = 'sp_aliados')
union all select '✅ liga privada del dueño' where exists (select 1 from pg_proc where proname = 'sp_dueno_actualizar');
