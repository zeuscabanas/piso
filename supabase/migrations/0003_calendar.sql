-- Calendario: eventos y tareas, únicos o repetidos, para una o varias personas.
-- Una fila de "events" es la serie entera; las repeticiones se calculan en la app.

create table public.events (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households on delete cascade,
  kind         text not null default 'event' check (kind in ('event', 'task')),
  title        text not null check (char_length(title) between 1 and 80),
  notes        text check (notes is null or char_length(notes) <= 300),
  starts_on    date not null,
  start_time   time,                       -- null = todo el día
  freq         text not null default 'none' check (freq in ('none', 'daily', 'weekly', 'monthly')),
  every        integer not null default 1 check (every between 1 and 52),
  until        date,                       -- null = sin fecha de fin
  rotate       boolean not null default false,  -- tareas por turnos entre los asignados
  created_by   uuid references public.members on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (until is null or until >= starts_on)
);
create index events_house_idx on public.events (household_id, starts_on);

-- Para quién es. Sin filas = para todo el piso.
create table public.event_assignees (
  event_id     uuid not null references public.events on delete cascade,
  member_id    uuid not null references public.members on delete cascade,
  household_id uuid not null references public.households on delete cascade,
  position     integer not null default 0,
  primary key (event_id, member_id)
);
create index event_assignees_house_idx on public.event_assignees (household_id);

-- Tareas hechas: una fila por tarea y día
create table public.event_done (
  event_id     uuid not null references public.events on delete cascade,
  occurs_on    date not null,
  household_id uuid not null references public.households on delete cascade,
  done_by      uuid references public.members on delete set null,
  done_at      timestamptz not null default now(),
  primary key (event_id, occurs_on)
);
create index event_done_house_idx on public.event_done (household_id, occurs_on);

alter table public.events          enable row level security;
alter table public.event_assignees enable row level security;
alter table public.event_done      enable row level security;

-- Altas y cambios por save_event(); lectura y borrado directos
create policy events_select on public.events
  for select to authenticated using (public.is_member(household_id));
create policy events_delete on public.events
  for delete to authenticated using (public.is_member(household_id));

create policy event_assignees_select on public.event_assignees
  for select to authenticated using (public.is_member(household_id));

create policy event_done_select on public.event_done
  for select to authenticated using (public.is_member(household_id));
create policy event_done_insert on public.event_done
  for insert to authenticated with check (
    public.is_member(household_id)
    and exists (select 1 from public.events e
                where e.id = event_id and e.household_id = event_done.household_id));
create policy event_done_delete on public.event_done
  for delete to authenticated using (public.is_member(household_id));

create or replace function public.save_event(
  p_household  uuid,
  p_id         uuid,
  p_kind       text,
  p_title      text,
  p_notes      text,
  p_starts_on  date,
  p_start_time time,
  p_freq       text,
  p_every      integer,
  p_until      date,
  p_rotate     boolean,
  p_assignees  uuid[])
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := p_id;
  v_is_new boolean := (p_id is null);
  v_ids uuid[] := coalesce(p_assignees, '{}');
begin
  if not is_member(p_household) then raise exception 'forbidden'; end if;
  if exists (select 1 from unnest(v_ids) a
             where not exists (select 1 from members m
                               where m.id = a and m.household_id = p_household)) then
    raise exception 'bad_member';
  end if;

  if v_is_new then
    insert into events (household_id, kind, title, notes, starts_on, start_time,
                        freq, every, until, rotate, created_by)
      values (p_household, coalesce(p_kind, 'event'), btrim(p_title), nullif(btrim(p_notes), ''),
              p_starts_on, p_start_time, coalesce(p_freq, 'none'), coalesce(p_every, 1),
              p_until, coalesce(p_rotate, false), my_member(p_household))
      returning id into v_id;
  else
    update events set
        kind = coalesce(p_kind, kind), title = btrim(p_title),
        notes = nullif(btrim(p_notes), ''), starts_on = p_starts_on,
        start_time = p_start_time, freq = coalesce(p_freq, 'none'),
        every = coalesce(p_every, 1), until = p_until,
        rotate = coalesce(p_rotate, false), updated_at = now()
      where id = p_id and household_id = p_household;
    if not found then raise exception 'not_found'; end if;
    delete from event_assignees where event_id = v_id;
  end if;

  insert into event_assignees (event_id, member_id, household_id, position)
  select v_id, a, p_household, (ord - 1)::integer
  from unnest(v_ids) with ordinality as t(a, ord)
  on conflict do nothing;

  perform log_activity(p_household,
    case when v_is_new then 'event_added' else 'event_updated' end,
    jsonb_build_object('title', btrim(p_title), 'kind', coalesce(p_kind, 'event'),
                       'starts_on', p_starts_on, 'freq', coalesce(p_freq, 'none')));
  return v_id;
end;
$$;

create or replace function public.trg_event_activity()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'event_done' then
    perform log_activity(new.household_id, 'task_done',
      jsonb_build_object('title', (select title from events where id = new.event_id),
                         'occurs_on', new.occurs_on));
  elsif exists (select 1 from households where id = old.household_id) then
    perform log_activity(old.household_id, 'event_deleted',
      jsonb_build_object('title', old.title, 'kind', old.kind));
  end if;
  return null;
end;
$$;

create trigger event_done_activity after insert on public.event_done
  for each row execute function public.trg_event_activity();
create trigger event_deleted_activity after delete on public.events
  for each row execute function public.trg_event_activity();

revoke all on public.events, public.event_assignees, public.event_done from anon, authenticated;
grant select, delete on public.events to authenticated;
grant select on public.event_assignees to authenticated;
grant select, insert, delete on public.event_done to authenticated;

revoke execute on function public.trg_event_activity() from public, anon, authenticated;
revoke execute on function
  public.save_event(uuid, uuid, text, text, text, date, time, text, integer, date, boolean, uuid[])
from public, anon;
grant execute on function
  public.save_event(uuid, uuid, text, text, text, date, time, text, integer, date, boolean, uuid[])
to authenticated;

alter publication supabase_realtime add table
  public.events, public.event_assignees, public.event_done;
