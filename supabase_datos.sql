-- =====================================================================
-- Sherlock Paws · Ahorro de datos (miniaturas y caché de fotos)
-- Pegar completo en Supabase → SQL Editor → Run. Se puede correr varias veces.
-- =====================================================================

-- 1) Permiso para guardar miniaturas en la carpeta t/ del bucket sp-fotos
--    (t/<carpeta de la foto>/<archivo>.jpg)
drop policy if exists "sp_fotos_mini_subir"         on storage.objects;
drop policy if exists "sp_fotos_mini_subir_publico" on storage.objects;
drop policy if exists "sp_fotos_mini_borrar"        on storage.objects;

-- Voluntarios: miniaturas de sus propias fotos. Administradores: de cualquier foto
-- (para crear las de fotos anteriores desde 👥 Equipo → 🧹 Mantenimiento).
create policy "sp_fotos_mini_subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'sp-fotos' and (storage.foldername(name))[1] = 't'
              and public.sp_es_voluntario()
              and ((storage.foldername(name))[2] = auth.uid()::text
                   or (storage.foldername(name))[2] = 'publico'
                   or public.sp_es_admin()));

-- Formulario público: solo miniaturas de fotos públicas
create policy "sp_fotos_mini_subir_publico" on storage.objects for insert to anon
  with check (bucket_id = 'sp-fotos' and (storage.foldername(name))[1] = 't'
              and (storage.foldername(name))[2] = 'publico');

-- Borrar miniatura junto con su foto
create policy "sp_fotos_mini_borrar" on storage.objects for delete to authenticated
  using (bucket_id = 'sp-fotos' and (storage.foldername(name))[1] = 't'
         and public.sp_es_voluntario()
         and ((storage.foldername(name))[2] = auth.uid()::text
              or (storage.foldername(name))[2] = 'publico'
              or public.sp_es_admin()));

-- 2) Que los celulares guarden las fotos ya bajadas (1 año) en lugar de volver a
--    preguntar por ellas cada hora. Las fotos nunca cambian (cada una tiene nombre único).
update storage.objects
   set metadata = jsonb_set(coalesce(metadata, '{}'::jsonb), '{cacheControl}', '"max-age=31536000"')
 where bucket_id = 'sp-fotos'
   and coalesce(metadata->>'cacheControl', '') <> 'max-age=31536000';

-- 3) Comprobación: deben salir 3 ✅
select '✅ ' || policyname as listo from pg_policies
 where schemaname = 'storage' and tablename = 'objects'
   and policyname in ('sp_fotos_mini_subir','sp_fotos_mini_subir_publico','sp_fotos_mini_borrar');
