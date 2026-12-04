-- =====================================================================
--  Sherlock Paws · Mantenimiento (diciembre 2026)
--   - Espacio usado en el almacenamiento (fotos y documentos)
--   - Registro de respaldos (quién y cuándo)
--  Todo es solo para administradores.
--  Copia TODO en Supabase → SQL Editor → New query → Run.
--  Se puede ejecutar varias veces sin romper nada.
-- =====================================================================

-- ---------- Registro de respaldos ----------
create table if not exists public.sp_respaldos (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  user_id     uuid default auth.uid(),
  filas       integer
);
alter table public.sp_respaldos enable row level security;
drop policy if exists "sp_respaldos_leer"     on public.sp_respaldos;
drop policy if exists "sp_respaldos_registrar" on public.sp_respaldos;
create policy "sp_respaldos_leer" on public.sp_respaldos for select to authenticated using (public.sp_es_admin());
create policy "sp_respaldos_registrar" on public.sp_respaldos for insert to authenticated
  with check (public.sp_es_admin() and user_id = auth.uid());
grant select, insert on public.sp_respaldos to authenticated;

-- ---------- Espacio usado (todo el proyecto, incluye Tiny Desk) ----------
create or replace function public.sp_mant_espacio() returns json
language plpgsql stable security definer set search_path = public, storage as $$
declare res json;
begin
  if not public.sp_es_admin() then raise exception 'Solo administradores' using errcode = '42501'; end if;
  select json_build_object(
    'total',      coalesce(sum((metadata->>'size')::bigint), 0),
    'fotos',      coalesce(sum((metadata->>'size')::bigint) filter (where bucket_id = 'sp-fotos'), 0),
    'documentos', coalesce(sum((metadata->>'size')::bigint) filter (where bucket_id = 'sp-documentos'), 0),
    'archivos',   count(*),
    'base_datos', pg_database_size(current_database()))
  into res
  from storage.objects;
  return res;
end $$;
revoke all on function public.sp_mant_espacio() from public, anon;
grant execute on function public.sp_mant_espacio() to authenticated;

-- ---------- Comprobación (deben salir 2 ✅) ----------
select '✅ registro de respaldos' as listo where exists (select 1 from information_schema.tables where table_name = 'sp_respaldos')
union all select '✅ medidor de espacio' where exists (select 1 from pg_proc where proname = 'sp_mant_espacio');
