begin;
set local lock_timeout='3s';

alter table public.intercom_units
 add column signage_ok boolean not null default false,
 add column location_ok boolean not null default false,
 add column location_detail text not null default '',
 add column check_version integer not null default 1 check (check_version>0),
 add column check_updated_at timestamptz,
 add constraint intercom_unit_location_check
  check (char_length(location_detail)<=300 and (not location_ok or btrim(location_detail)<>''));

create table public.intercom_unit_events (
 id bigint generated always as identity primary key,
 block text not null,
 unit text not null,
 at timestamptz not null,
 actor_name text not null,
 signage_ok boolean not null,
 location_ok boolean not null,
 location_detail text not null,
 check_version integer not null,
 foreign key(block,unit) references public.intercom_units(block,unit),
 unique(block,unit,check_version)
);
alter table public.intercom_unit_events enable row level security;
revoke all on public.intercom_unit_events from public,anon,authenticated;
grant select on public.intercom_unit_events to authenticated;
grant update (signage_ok,location_ok,location_detail) on public.intercom_units to authenticated;
create policy intercom_units_update_checks on public.intercom_units for update to authenticated
 using(exists(select 1 from public.intercom_members where user_id=(select auth.uid()) and role in ('admin','tecnico')))
 with check(exists(select 1 from public.intercom_members where user_id=(select auth.uid()) and role in ('admin','tecnico')));
create policy intercom_unit_events_read on public.intercom_unit_events for select to authenticated
 using(exists(select 1 from public.intercom_members where user_id=(select auth.uid())));

create function intercom_guard.prepare_unit_check() returns trigger
language plpgsql set search_path='' as $$
begin
 new.check_version:=old.check_version+1;
 new.check_updated_at:=clock_timestamp();
 return new;
end $$;
create function intercom_guard.log_unit_check() returns trigger
language plpgsql security definer set search_path='' as $$
declare who text;
begin
 select display_name into who from public.intercom_members where user_id=auth.uid();
 insert into public.intercom_unit_events(block,unit,at,actor_name,signage_ok,location_ok,location_detail,check_version)
 values(new.block,new.unit,new.check_updated_at,coalesce(who,'Administración'),new.signage_ok,new.location_ok,new.location_detail,new.check_version);
 return null;
end $$;
revoke all on function intercom_guard.prepare_unit_check(),intercom_guard.log_unit_check() from public,anon,authenticated;
create trigger intercom_prepare_unit_checks before update on public.intercom_units
 for each row when (old.signage_ok is distinct from new.signage_ok or old.location_ok is distinct from new.location_ok or old.location_detail is distinct from new.location_detail)
 execute function intercom_guard.prepare_unit_check();
create trigger intercom_log_unit_checks after update on public.intercom_units
 for each row when (old.signage_ok is distinct from new.signage_ok or old.location_ok is distinct from new.location_ok or old.location_detail is distinct from new.location_detail)
 execute function intercom_guard.log_unit_check();

create or replace function public.intercom_backup() returns jsonb
language plpgsql stable security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.intercom_members where user_id=auth.uid() and role='admin') then
  raise exception 'Solo administración puede exportar el respaldo.' using errcode='42501';
 end if;
 return jsonb_build_object(
   'format','intercom-online-v1','created',statement_timestamp(),
   'units',coalesce((select jsonb_agg(u order by u.block,u.unit) from public.intercom_units u),'[]'::jsonb),
   'cases',coalesce((select jsonb_agg(c order by c.id) from
      (select id,project,block,unit,type,issue,owner,"next",blocker,validation,priority,due,steps,source,version,updated_at
       from public.intercom_cases) c),'[]'::jsonb),
   'events',coalesce((select jsonb_agg(e order by e.id) from public.intercom_events e),'[]'::jsonb),
   'unit_events',coalesce((select jsonb_agg(u order by u.id) from public.intercom_unit_events u),'[]'::jsonb));
end $$;
revoke all on function public.intercom_backup() from public,anon,authenticated;
grant execute on function public.intercom_backup() to authenticated;
alter publication supabase_realtime add table public.intercom_unit_events;
commit;
