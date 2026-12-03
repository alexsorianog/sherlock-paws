-- =====================================================================
--  Sherlock Paws · Equipo (diciembre 2026)
--   1) Voluntarios "en prueba": sus reportes quedan por revisar y no
--      pueden aprobar ni cambiar reportes de otros.
--   2) Panel "👥 Equipo" para administradores: dar/quitar acceso y
--      sacar del periodo de prueba sin usar el SQL Editor.
--   3) Formulario público "¿Cómo quieres ayudar?" (ayudar.html).
--   4) Ficha pública de cada reporte (ver.html) para el cartel con QR.
--  Copia TODO en Supabase → SQL Editor → New query → Run.
--  Se puede ejecutar varias veces sin romper nada.
-- =====================================================================

-- ---------- 1) Voluntarios en prueba ----------
alter table public.sp_voluntarios add column if not exists en_prueba boolean not null default false;

create or replace function public.sp_en_prueba() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.sp_voluntarios where user_id = auth.uid() and en_prueba)
     and not exists (select 1 from public.sp_admins where user_id = auth.uid());
$$;

-- Reglas para quien está en prueba (el público y los demás voluntarios no cambian)
create or replace function public.sp_reportes_prueba() returns trigger
language plpgsql set search_path = public as $$
begin
  if not public.sp_en_prueba() then return coalesce(new, old); end if;
  if tg_op = 'INSERT' then
    new.estado := 'pendiente';                       -- siempre entra a "Por revisar"
    return new;
  end if;
  if old.created_by is distinct from auth.uid() then
    raise exception 'Durante tu periodo de prueba solo puedes cambiar los reportes que tú subiste.' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if old.estado = 'pendiente' and new.estado <> 'pendiente' then
    raise exception 'Tu reporte necesita la aprobación de otro voluntario o de un administrador.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists sp_reportes_prueba on public.sp_reportes;
create trigger sp_reportes_prueba before insert or update or delete on public.sp_reportes
  for each row execute function public.sp_reportes_prueba();

-- En prueba tampoco se registran animales en adopción
create or replace function public.sp_adop_prueba() returns trigger
language plpgsql set search_path = public as $$
begin
  if public.sp_en_prueba() then
    raise exception 'Durante tu periodo de prueba aún no puedes registrar ni cambiar animales en adopción.' using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists sp_adop_prueba on public.sp_adopcion_animales;
create trigger sp_adop_prueba before insert or update or delete on public.sp_adopcion_animales
  for each row execute function public.sp_adop_prueba();

-- ---------- 2) Panel de equipo (solo administradores) ----------
create or replace function public.sp_equipo_listar()
returns table (user_id uuid, email text, en_prueba boolean, es_admin boolean, desde timestamptz, reportes bigint)
language sql stable security definer set search_path = public as $$
  select u.id, u.email::text, coalesce(v.en_prueba, false), a.user_id is not null,
         coalesce(v.created_at, u.created_at),
         (select count(*) from public.sp_reportes r where r.created_by = u.id)
  from auth.users u
  left join public.sp_voluntarios v on v.user_id = u.id
  left join public.sp_admins a      on a.user_id = u.id
  where public.sp_es_admin() and (v.user_id is not null or a.user_id is not null)
  order by (a.user_id is not null) desc, u.email;
$$;

create or replace function public.sp_equipo_agregar(p_email text, p_prueba boolean default true) returns text
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not public.sp_es_admin() then raise exception 'Solo administradores' using errcode = '42501'; end if;
  select id into v from auth.users where lower(email) = lower(trim(p_email)) limit 1;
  if v is null then return 'no_existe'; end if;
  if exists (select 1 from public.sp_voluntarios where user_id = v) then return 'ya_estaba'; end if;
  insert into public.sp_voluntarios (user_id, en_prueba) values (v, coalesce(p_prueba, true));
  return 'ok';
end $$;

create or replace function public.sp_equipo_prueba(p_user uuid, p_prueba boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.sp_es_admin() then raise exception 'Solo administradores' using errcode = '42501'; end if;
  update public.sp_voluntarios set en_prueba = coalesce(p_prueba, false) where user_id = p_user;
end $$;

create or replace function public.sp_equipo_quitar(p_user uuid) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not public.sp_es_admin() then raise exception 'Solo administradores' using errcode = '42501'; end if;
  if exists (select 1 from public.sp_admins where user_id = p_user) then return 'es_admin'; end if;
  delete from public.sp_revisores_adopcion where user_id = p_user;
  delete from public.sp_voluntarios where user_id = p_user;
  return 'ok';
end $$;

-- ---------- 3) "¿Cómo quieres ayudar?" ----------
create table if not exists public.sp_ayudantes (
  id              uuid primary key default gen_random_uuid(),
  created_at      timestamptz not null default now(),
  nombre          text not null,
  whatsapp        text not null,
  zona            text,
  roles           text[] not null default '{}',
  disponibilidad  text,
  tiene_auto      boolean not null default false,
  mensaje         text,
  estado          text not null default 'nuevo',
  notas           text,
  alerta_enviada  timestamptz
);
alter table public.sp_ayudantes drop constraint if exists sp_ayudantes_check;
alter table public.sp_ayudantes add constraint sp_ayudantes_check check (
  char_length(nombre) between 2 and 80 and
  char_length(whatsapp) between 8 and 20 and
  coalesce(char_length(zona),0)           <= 120  and
  coalesce(char_length(disponibilidad),0) <= 200  and
  coalesce(char_length(mensaje),0)        <= 1000 and
  coalesce(char_length(notas),0)          <= 1000 and
  cardinality(roles) between 1 and 10 and
  roles <@ array['busqueda','difusion','hogar_temporal','transporte','fotos','donativos','eventos','captura','otro']::text[] and
  estado in ('nuevo','contactado','activo','descartado')
);
create index if not exists sp_ayudantes_fecha_idx on public.sp_ayudantes (created_at desc);
alter table public.sp_ayudantes enable row level security;

drop policy if exists "sp_ayudantes_enviar" on public.sp_ayudantes;
drop policy if exists "sp_ayudantes_leer"   on public.sp_ayudantes;
drop policy if exists "sp_ayudantes_editar" on public.sp_ayudantes;
drop policy if exists "sp_ayudantes_borrar" on public.sp_ayudantes;
-- Cualquiera puede enviar el formulario; solo los administradores ven y gestionan los datos
create policy "sp_ayudantes_enviar" on public.sp_ayudantes for insert to anon, authenticated
  with check (estado = 'nuevo' and notas is null and alerta_enviada is null);
create policy "sp_ayudantes_leer"   on public.sp_ayudantes for select to authenticated using (public.sp_es_admin());
create policy "sp_ayudantes_editar" on public.sp_ayudantes for update to authenticated using (public.sp_es_admin()) with check (public.sp_es_admin());
create policy "sp_ayudantes_borrar" on public.sp_ayudantes for delete to authenticated using (public.sp_es_admin());

-- ---------- 4) Ficha pública de un reporte ----------
-- Los reportes del público enviados ANTES de este cambio solo aceptaron que los
-- voluntarios vieran su teléfono: a esos no se les publica en la ficha ni en el cartel.
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='sp_reportes' and column_name='contacto_publico') then
    alter table public.sp_reportes add column contacto_publico boolean not null default true;
    update public.sp_reportes set contacto_publico = false where created_by is null;
  end if;
end $$;

-- Ficha que ve cualquiera (ver.html y el QR del cartel).
-- Solo reportes ya aprobados. Ubicación redondeada (~100 m). El contacto solo se
-- muestra en "perdido" y "en resguardo" mientras sigue activo; nunca notas internas.
create or replace function public.sp_reporte_publico(p_id uuid) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'id', id, 'tipo', tipo, 'especie', especie,
    'estado', case when estado = 'activo' then 'activo' else 'reunido' end,
    'tamano', tamano, 'lat', round(lat::numeric, 3), 'lng', round(lng::numeric, 3), 'radio_km', radio_km,
    'fecha_evento', fecha_evento, 'zona', zona, 'nombre_perro', nombre_perro, 'raza', raza,
    'color', color, 'sexo', sexo, 'senas', senas, 'foto_path', foto_path, 'fuente_url', fuente_url,
    'contacto_nombre',   case when estado = 'activo' and tipo <> 'visto' and contacto_publico then contacto_nombre end,
    'contacto_telefono', case when estado = 'activo' and tipo <> 'visto' and contacto_publico then contacto_telefono end)
  from public.sp_reportes
  where id = p_id and estado in ('activo','reunido','cerrado');
$$;

-- ---------- Permisos ----------
revoke all on function public.sp_equipo_listar()                 from public, anon;
revoke all on function public.sp_equipo_agregar(text, boolean)   from public, anon;
revoke all on function public.sp_equipo_prueba(uuid, boolean)    from public, anon;
revoke all on function public.sp_equipo_quitar(uuid)             from public, anon;
grant execute on function public.sp_en_prueba()                  to authenticated;
grant execute on function public.sp_equipo_listar()              to authenticated;
grant execute on function public.sp_equipo_agregar(text, boolean) to authenticated;
grant execute on function public.sp_equipo_prueba(uuid, boolean) to authenticated;
grant execute on function public.sp_equipo_quitar(uuid)          to authenticated;
grant execute on function public.sp_reporte_publico(uuid)        to anon, authenticated;
grant insert on public.sp_ayudantes to anon, authenticated;
grant select, update, delete on public.sp_ayudantes to authenticated;
grant select, update on public.sp_ayudantes to service_role;

-- ---------- Comprobación (debe salir todo ✅) ----------
select '✅ voluntarios en prueba' as listo where exists (select 1 from information_schema.columns where table_name='sp_voluntarios' and column_name='en_prueba')
union all select '✅ regla de prueba en reportes' where exists (select 1 from pg_trigger where tgname='sp_reportes_prueba')
union all select '✅ panel de equipo' where exists (select 1 from pg_proc where proname='sp_equipo_listar')
union all select '✅ formulario ¿cómo quieres ayudar?' where exists (select 1 from information_schema.tables where table_name='sp_ayudantes')
union all select '✅ ficha pública' where exists (select 1 from pg_proc where proname='sp_reporte_publico');
