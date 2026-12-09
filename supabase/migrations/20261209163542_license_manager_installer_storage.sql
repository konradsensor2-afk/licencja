create or replace function public.license_admin_set_installer(p_program_id uuid,p_storage_path text)
returns jsonb language plpgsql security definer set search_path=''
as $$ begin update licencje.programs set installer_path=p_storage_path,updated_at=now() where id=p_program_id;
if not found then raise exception 'Program nie istnieje'; end if; return jsonb_build_object('ok',true); end; $$;
revoke all on function public.license_admin_set_installer(uuid,text) from public,anon,authenticated;
grant execute on function public.license_admin_set_installer(uuid,text) to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('license-installers','license-installers',false,524288000,array['application/vnd.microsoft.portable-executable','application/octet-stream'])
on conflict(id) do update set public=false,file_size_limit=524288000,allowed_mime_types=excluded.allowed_mime_types;