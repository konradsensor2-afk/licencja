create or replace function public.license_activate(p_key_hash text,p_product_code text,p_device_hash text,p_device_name text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare p licencje.programs%rowtype;k licencje.cd_keys%rowtype;l licencje.licenses%rowtype;d licencje.devices%rowtype;v_count integer;
begin
 select * into p from licencje.programs where slug=lower(trim(p_product_code)) and is_active for share;
 if not found then return jsonb_build_object('valid',false,'message','Nie znaleziono aktywnego programu.'); end if;
 select * into k from licencje.cd_keys where key_hash=p_key_hash and program_id=p.id for update;
 if not found or k.status in('revoked','expired') or(k.expires_at is not null and k.expires_at<now()) then
  insert into licencje.activation_logs(program_id,event_type,success,details) values(p.id,'activation_denied',false,'{"reason":"invalid_or_expired_key"}'::jsonb);
  return jsonb_build_object('valid',false,'message','Klucz jest nieprawidłowy lub wygasł.'); end if;
 select * into l from licencje.licenses where cd_key_id=k.id for update;
 if not found then
  insert into licencje.licenses(program_id,cd_key_id,source,status,starts_at,expires_at,max_devices)
  values(p.id,k.id,'cd_key','active',now(),case when k.duration_days is null then k.expires_at else now()+make_interval(days=>k.duration_days) end,coalesce(k.max_devices_override,p.max_devices,1)) returning * into l;
  update licencje.cd_keys set status='assigned' where id=k.id;
 end if;
 if l.status<>'active' or(l.expires_at is not null and l.expires_at<now()) then
  insert into licencje.activation_logs(program_id,license_id,event_type,success,details) values(p.id,l.id,'activation_denied',false,'{"reason":"license_inactive"}'::jsonb);
  return jsonb_build_object('valid',false,'message','Licencja nie jest aktywna.'); end if;
 select * into d from licencje.devices where license_id=l.id and device_fingerprint_hash=p_device_hash;
 if found and d.deactivated_at is null then update licencje.devices set last_seen_at=now(),device_name=nullif(p_device_name,'') where id=d.id;
 elsif found then select count(*) into v_count from licencje.devices where license_id=l.id and deactivated_at is null;
  if v_count>=l.max_devices then return jsonb_build_object('valid',false,'message','Osiągnięto limit urządzeń.'); end if;
  update licencje.devices set deactivated_at=null,last_seen_at=now(),device_name=nullif(p_device_name,'') where id=d.id;
 else select count(*) into v_count from licencje.devices where license_id=l.id and deactivated_at is null;
  if v_count>=l.max_devices then
   insert into licencje.activation_logs(program_id,license_id,device_fingerprint_hash,event_type,success,details) values(p.id,l.id,p_device_hash,'device_limit_reached',false,jsonb_build_object('limit',l.max_devices));
   return jsonb_build_object('valid',false,'message','Osiągnięto limit urządzeń.'); end if;
  insert into licencje.devices(license_id,device_fingerprint_hash,device_name) values(l.id,p_device_hash,nullif(p_device_name,'')); end if;
 insert into licencje.activation_logs(program_id,license_id,device_fingerprint_hash,event_type,success) values(p.id,l.id,p_device_hash,'activation',true);
 return jsonb_build_object('valid',true,'message','Licencja aktywna.','expires_at',l.expires_at);
end; $$;
revoke all on function public.license_activate(text,text,text,text) from public,anon,authenticated;
grant execute on function public.license_activate(text,text,text,text) to service_role;
