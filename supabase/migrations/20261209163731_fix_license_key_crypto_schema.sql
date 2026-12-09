create or replace function public.license_admin_create_key(p_program_id uuid,p_duration_days integer,p_max_devices integer)
returns jsonb language plpgsql security definer set search_path=''
as $$ declare v_key text;v_id uuid;v_hash text; begin
 if p_duration_days is not null and p_duration_days<1 then raise exception 'Czas licencji musi być dodatni'; end if;
 if p_max_devices is not null and p_max_devices<1 then raise exception 'Limit urządzeń musi być dodatni'; end if;
 if not exists(select 1 from licencje.programs where id=p_program_id and is_active) then raise exception 'Program nie istnieje lub jest nieaktywny'; end if;
 v_key:=upper(encode(extensions.gen_random_bytes(4),'hex')||'-'||encode(extensions.gen_random_bytes(4),'hex')||'-'||encode(extensions.gen_random_bytes(4),'hex')||'-'||encode(extensions.gen_random_bytes(4),'hex'));
 v_hash:=encode(extensions.digest(v_key,'sha256'),'hex');
 insert into licencje.cd_keys(program_id,key_hash,key_hint,duration_days,max_devices_override,status) values(p_program_id,v_hash,right(v_key,4),p_duration_days,p_max_devices,'available') returning id into v_id;
 return jsonb_build_object('id',v_id,'license_key',v_key); end; $$;
revoke all on function public.license_admin_create_key(uuid,integer,integer) from public,anon,authenticated;
grant execute on function public.license_admin_create_key(uuid,integer,integer) to service_role;