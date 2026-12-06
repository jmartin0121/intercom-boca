begin;
create table public.intercom_members (
 user_id uuid primary key references auth.users(id) on delete cascade,
 role text not null check (role in ('admin','tecnico','consulta')),
 display_name text not null check (char_length(display_name) between 1 and 100)
);
create table public.intercom_units (
 block text not null check (char_length(block) between 1 and 65),
 unit text not null check (char_length(unit) between 1 and 80),
 findings jsonb not null check (jsonb_typeof(findings)='array' and jsonb_array_length(findings)>0),
 primary key(block,unit)
);
create table public.intercom_cases (
 id text primary key check (id ~ '^[A-Za-z0-9_-]{8,80}$'),
 project text not null default 'Intercom' check (project='Intercom'),
 block text not null check (char_length(btrim(block)) between 1 and 65),
 unit text not null check (char_length(btrim(unit)) between 1 and 80),
 type text not null check (char_length(btrim(type)) between 1 and 90),
 issue text not null check (char_length(btrim(issue)) between 1 and 1200),
 owner text not null default '' check (char_length(owner)<=100),
 "next" text not null default '' check (char_length("next")<=180),
 blocker text not null default '' check (char_length(blocker)<=180),
 validation text not null default '' check (char_length(validation)<=500),
 priority text not null default 'Normal' check (priority in ('Normal','Alta','Crítica')),
 due date check (due between '1900-01-01' and '2200-12-31'),
 steps boolean[] not null default array[false,false,false,false]
   check (array_ndims(steps)=1 and array_lower(steps,1)=1 and cardinality(steps)=4 and array_position(steps,null) is null),
 source text not null default '' check (char_length(source)<=100),
 version integer not null default 1 check (version>=1),
 updated_at timestamptz not null default now(),
 change_note text not null default '' check (char_length(change_note)<=600),
 check (not steps[4] or (steps[1] and steps[2] and steps[3] and btrim(blocker)='' and btrim(validation)<>'')),
 unique (project,block,unit,type,issue)
);
create table public.intercom_events (
 id bigint generated always as identity primary key,
 case_id text not null references public.intercom_cases(id),
 at timestamptz not null default now(),
 actor_name text not null,
 what text not null,
 note text not null default '',
 version integer not null,
 unique (case_id,version)
);
create index intercom_cases_block_idx on public.intercom_cases(block,unit);
create index intercom_events_at_idx on public.intercom_events(at desc,id desc);
alter table public.intercom_members enable row level security;
alter table public.intercom_units enable row level security;
alter table public.intercom_cases enable row level security;
alter table public.intercom_events enable row level security;

revoke all on public.intercom_members,public.intercom_units,public.intercom_cases,public.intercom_events from public,anon,authenticated;
grant select on public.intercom_members,public.intercom_units,public.intercom_events to authenticated;
grant select (id,project,block,unit,type,issue,owner,"next",blocker,validation,priority,due,steps,source,version,updated_at) on public.intercom_cases to authenticated;
grant insert (id,project,block,unit,type,issue,owner,"next",blocker,validation,priority,due,steps,change_note)
 on public.intercom_cases to authenticated;
grant update (type,issue,owner,"next",blocker,validation,priority,due,steps,change_note)
 on public.intercom_cases to authenticated;

create policy intercom_own_membership on public.intercom_members for select to authenticated using (user_id=(select auth.uid()));
create policy intercom_units_read on public.intercom_units for select to authenticated
 using (exists(select 1 from public.intercom_members where user_id=(select auth.uid())));
create policy intercom_cases_read on public.intercom_cases for select to authenticated
 using (exists(select 1 from public.intercom_members where user_id=(select auth.uid())));
create policy intercom_cases_insert on public.intercom_cases for insert to authenticated
 with check (exists(select 1 from public.intercom_members where user_id=(select auth.uid()) and role='admin'));
create policy intercom_cases_update on public.intercom_cases for update to authenticated
 using (exists(select 1 from public.intercom_members where user_id=(select auth.uid()) and role in ('admin','tecnico')))
 with check (exists(select 1 from public.intercom_members where user_id=(select auth.uid()) and role in ('admin','tecnico')));
create policy intercom_events_read on public.intercom_events for select to authenticated
 using (exists(select 1 from public.intercom_members where user_id=(select auth.uid())));

create schema if not exists intercom_guard;
revoke all on schema intercom_guard from public,anon,authenticated;
create function intercom_guard.prepare_case() returns trigger
language plpgsql set search_path='' as $$
begin
 if tg_op='UPDATE' then
  if old.steps[4] and not new.steps[4] and (coalesce(btrim(new.change_note),'')='' or new.change_note is not distinct from old.change_note) then
   raise exception 'Indica el motivo de reapertura.' using errcode='23514';
  end if;
  if new.type is distinct from old.type and (true=any(old.steps)) and true=any(new.steps) then
   raise exception 'Para cambiar el tipo, desmarca los hitos y anota el motivo.' using errcode='23514';
  end if;
  new.version:=old.version+1;
 else
  new.version:=1;
 end if;
 new.updated_at:=clock_timestamp();
 return new;
end $$;
create function intercom_guard.log_case() returns trigger
language plpgsql security definer set search_path='' as $$
declare who text; details text; tag text;
begin
 select display_name into who from public.intercom_members where user_id=auth.uid();
 if tg_op='INSERT' then
  tag :=case when new.source<>'' then 'Cargado desde el Word' else 'Caso registrado' end;
  details:=btrim(new.change_note);
 else
  tag:=case when not old.steps[4] and new.steps[4] then 'Cierre verificado'
      when old.steps[4] and not new.steps[4] then 'Caso reabierto'
      when old.steps is distinct from new.steps then 'Hitos actualizados'
      when old.blocker is distinct from new.blocker then 'Bloqueo actualizado'
      else 'Ficha actualizada' end;
  details:=concat_ws(' · ',case when new.change_note is distinct from old.change_note then nullif(btrim(new.change_note),'') end,
     case when old.steps is distinct from new.steps then 'Hitos completados: '||
       (select count(*) from unnest(new.steps) as s(done) where done) || '/4' end,
     case when not old.steps[4] and new.steps[4] then 'Validación: '||new.validation end,
     case when old.blocker is distinct from new.blocker and new.blocker<>'' then 'Bloqueo: '||new.blocker end);
 end if;
 insert into public.intercom_events(case_id,at,actor_name,what,note,version)
  values (new.id,new.updated_at,coalesce(who,'Importación inicial / administración'),tag,coalesce(details,''),new.version);
 return null;
end $$;
revoke all on function intercom_guard.prepare_case(),intercom_guard.log_case() from public,anon,authenticated;
create trigger intercom_prepare before insert or update on public.intercom_cases for each row execute function intercom_guard.prepare_case();
create trigger intercom_log after insert or update on public.intercom_cases for each row execute function intercom_guard.log_case();

-- Realtime sends authorized INSERT events; the client refreshes its dashboard from the Data API.
alter publication supabase_realtime add table public.intercom_events;
commit;
