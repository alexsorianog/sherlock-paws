-- =====================================================================
--  Sherlock Paws · Privacidad (diciembre 2026)
--  Borrado automático de documentos de adopción (INE y comprobante):
--    - Solicitud rechazada o cancelada: 30 días después de su última actualización
--    - Solicitud aprobada: 180 días (6 meses) después de su última actualización
--    - Solicitud sin terminar y sin movimiento: 180 días
--  El borrado lo hace la app cuando entra un administrador (una vez al día).
--  Los plazos deben coincidir con el aviso de privacidad (privacidad.html).
--  Copia TODO en Supabase → SQL Editor → New query → Run.
--  Se puede ejecutar varias veces sin romper nada.
-- =====================================================================

-- Los documentos ya pueden quedar vacíos (cuando se borran)
alter table public.sp_solicitudes add column if not exists docs_borrados_at timestamptz;
alter table public.sp_solicitudes alter column ine_path drop not null;
alter table public.sp_solicitudes alter column comprobante_path drop not null;
alter table public.sp_solicitudes drop constraint if exists sp_solicitudes_valores_check;
alter table public.sp_solicitudes add constraint sp_solicitudes_valores_check check (
  estado in ('nueva','en_revision','visita','aprobada','rechazada','cancelada') and
  char_length(nombre) between 3 and 120 and char_length(telefono) between 10 and 20 and
  coalesce(char_length(email),0) <= 120 and pg_column_size(respuestas) < 20000 and
  coalesce(char_length(notas),0) <= 3000 and
  (ine_path is null or ine_path like 'solicitudes/%') and
  (comprobante_path is null or comprobante_path like 'solicitudes/%')
);

-- Al enviar una solicitud, los dos documentos siguen siendo obligatorios
drop policy if exists "sp_sol_publico_crear" on public.sp_solicitudes;
create policy "sp_sol_publico_crear" on public.sp_solicitudes for insert to anon, authenticated
  with check (estado = 'nueva' and notas is null and revisado_por is null
              and ine_path is not null and comprobante_path is not null and docs_borrados_at is null);

-- Documentos que ya cumplieron su plazo (solo administradores)
create or replace function public.sp_docs_vencidos()
returns table (id uuid, ine_path text, comprobante_path text, estado text, actualizado timestamptz)
language sql stable security definer set search_path = public as $$
  select s.id, s.ine_path, s.comprobante_path, s.estado, s.updated_at
  from public.sp_solicitudes s
  where public.sp_es_admin()
    and s.docs_borrados_at is null
    and (s.ine_path is not null or s.comprobante_path is not null)
    and ( (s.estado in ('rechazada','cancelada') and s.updated_at < now() - interval '30 days')
       or (s.estado = 'aprobada' and s.updated_at < now() - interval '180 days')
       or (s.estado in ('nueva','en_revision','visita') and s.updated_at < now() - interval '180 days') )
  order by s.updated_at
  limit 200;
$$;

-- Anotar que ya se borraron (después de borrar los archivos)
create or replace function public.sp_docs_marcar_borrados(p_ids uuid[]) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.sp_es_admin() then raise exception 'Solo administradores' using errcode = '42501'; end if;
  update public.sp_solicitudes
     set ine_path = null, comprobante_path = null, docs_borrados_at = now()
   where id = any(p_ids) and docs_borrados_at is null;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.sp_docs_vencidos()              from public, anon;
revoke all on function public.sp_docs_marcar_borrados(uuid[]) from public, anon;
grant execute on function public.sp_docs_vencidos()              to authenticated;
grant execute on function public.sp_docs_marcar_borrados(uuid[]) to authenticated;

-- ---------- Comprobación (deben salir 2 ✅) ----------
select '✅ documentos pueden borrarse' as listo where exists (select 1 from information_schema.columns where table_name = 'sp_solicitudes' and column_name = 'docs_borrados_at')
union all select '✅ borrado automático' where exists (select 1 from pg_proc where proname = 'sp_docs_vencidos');
