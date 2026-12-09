create table if not exists licencje.admin_allowlist(email text primary key,created_at timestamptz not null default now());
alter table licencje.admin_allowlist enable row level security;
insert into licencje.admin_allowlist(email) values('konradszewcctvg@gmail.com') on conflict(email) do nothing;
create or replace function public.license_admin_check(p_email text) returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from licencje.admin_allowlist a where lower(a.email)=lower(coalesce(p_email,''))); $$;
create or replace function public.license_admin_dashboard() returns jsonb language plpgsql security definer set search_path=''
as $$
declare v jsonb;
begin
 select jsonb_build_object(
 'programs',(select count(*) from licencje.programs),'keys',(select count(*) from licencje.cd_keys),
 'licenses_active',(select count(*) from licencje.licenses where status='active'),
 'devices',(select count(*) from licencje.devices where deactivated_at is null),
 'subscriptions',(select count(*) from licencje.subscriptions),'payments',(select count(*) from licencje.payments),
 'program_list',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (select id,name,slug,description,max_devices,is_active,created_at from licencje.programs order by created_at desc limit 100)x),'[]'::jsonb),
 'key_list',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (select id,program_id,key_hint,duration_days,max_devices_override,status,expires_at,created_at from licencje.cd_keys order by created_at desc limit 100)x),'[]'::jsonb),
 'license_list',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (select id,program_id,user_id,cd_key_id,source,status,starts_at,expires_at,max_devices,created_at from licencje.licenses order by created_at desc limit 100)x),'[]'::jsonb),
 'device_list',coalesce((select jsonb_agg(to_jsonb(x) order by x.last_seen_at desc) from (select id,license_id,device_name,first_activated_at,last_seen_at,deactivated_at from licencje.devices order by last_seen_at desc limit 100)x),'[]'::jsonb),
 'subscription_list',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (select id,program_id,user_id,license_id,stripe_customer_id,stripe_subscription_id,stripe_price_id,status,current_period_end,cancel_at_period_end,created_at from licencje.subscriptions order by created_at desc limit 100)x),'[]'::jsonb),
 'payment_list',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (select id,subscription_id,user_id,stripe_invoice_id,amount_minor,currency,status,paid_at,created_at from licencje.payments order by created_at desc limit 100)x),'[]'::jsonb)
 ) into v; return v;
end; $$;
create or replace function public.license_admin_create_program(p_name text,p_slug text,p_description text,p_max_devices integer)
returns jsonb language plpgsql security definer set search_path=''
as $$ declare v_id uuid; begin
 if length(trim(coalesce(p_name,'')))=0 or length(trim(coalesce(p_slug,'')))=0 or coalesce(p_max_devices,0)<1 then raise exception 'Nieprawidłowe dane programu'; end if;
 insert into licencje.programs(name,slug,description,max_devices) values(trim(p_name),lower(trim(p_slug)),nullif(trim(coalesce(p_description,'')),''),p_max_devices) returning id into v_id;
 return jsonb_build_object('id',v_id); end; $$;
create or replace function public.license_admin_create_key(p_program_id uuid,p_duration_days integer,p_max_devices integer)
returns jsonb language plpgsql security definer set search_path=''
as $$ declare v_key text;v_id uuid;v_hash text; begin
 if p_duration_days is not null and p_duration_days<1 then raise exception 'Czas licencji musi być dodatni'; end if;
 if p_max_devices is not null and p_max_devices<1 then raise exception 'Limit urządzeń musi być dodatni'; end if;
 if not exists(select 1 from licencje.programs where id=p_program_id and is_active) then raise exception 'Program nie istnieje lub jest nieaktywny'; end if;
 v_key:=upper(encode(gen_random_bytes(4),'hex')||'-'||encode(gen_random_bytes(4),'hex')||'-'||encode(gen_random_bytes(4),'hex')||'-'||encode(gen_random_bytes(4),'hex'));
 v_hash:=encode(digest(v_key,'sha256'),'hex');
 insert into licencje.cd_keys(program_id,key_hash,key_hint,duration_days,max_devices_override,status) values(p_program_id,v_hash,right(v_key,4),p_duration_days,p_max_devices,'available') returning id into v_id;
 return jsonb_build_object('id',v_id,'license_key',v_key); end; $$;
create or replace function public.license_activate(p_key_hash text,p_product_code text,p_device_hash text,p_device_name text)
returns jsonb language plpgsql security definer set search_path=''
as $$ declare p licencje.programs%rowtype;k licencje.cd_keys%rowtype;l licencje.licenses%rowtype;d licencje.devices%rowtype;v_count integer;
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
 select * into d from licencje.devices where license_id=l.id and device_fingerprint_hash=p_device_hash and deactivated_at is null;
 if found then update licencje.devices set last_seen_at=now(),device_name=nullif(p_device_name,'') where id=d.id;
 else select count(*) into v_count from licencje.devices where license_id=l.id and deactivated_at is null;
  if v_count>=l.max_devices then
   insert into licencje.activation_logs(program_id,license_id,device_fingerprint_hash,event_type,success,details) values(p.id,l.id,p_device_hash,'device_limit_reached',false,jsonb_build_object('limit',l.max_devices));
   return jsonb_build_object('valid',false,'message','Osiągnięto limit urządzeń.'); end if;
  insert into licencje.devices(license_id,device_fingerprint_hash,device_name) values(l.id,p_device_hash,nullif(p_device_name,'')); end if;
 insert into licencje.activation_logs(program_id,license_id,device_fingerprint_hash,event_type,success) values(p.id,l.id,p_device_hash,'activation',true);
 return jsonb_build_object('valid',true,'message','Licencja aktywna.','expires_at',l.expires_at);
end; $$;
revoke all on function public.license_admin_check(text) from public,anon,authenticated;
revoke all on function public.license_admin_dashboard() from public,anon,authenticated;
revoke all on function public.license_admin_create_program(text,text,text,integer) from public,anon,authenticated;
revoke all on function public.license_admin_create_key(uuid,integer,integer) from public,anon,authenticated;
revoke all on function public.license_activate(text,text,text,text) from public,anon,authenticated;
grant execute on function public.license_admin_check(text) to service_role;
grant execute on function public.license_admin_dashboard() to service_role;
grant execute on function public.license_admin_create_program(text,text,text,integer) to service_role;
grant execute on function public.license_admin_create_key(uuid,integer,integer) to service_role;
grant execute on function public.license_activate(text,text,text,text) to service_role;