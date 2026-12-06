begin;
create function public.intercom_backup() returns jsonb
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
   'events',coalesce((select jsonb_agg(e order by e.id) from public.intercom_events e),'[]'::jsonb));
end $$;
revoke all on function public.intercom_backup() from public, anon, authenticated;
grant execute on function public.intercom_backup() to authenticated;
commit;
