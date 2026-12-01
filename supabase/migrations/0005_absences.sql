-- Ausencias: días en que alguien no va a estar en el piso.
-- Cada persona apunta, cambia y borra solo las suyas.

create table public.absences (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households on delete cascade,
  member_id    uuid not null references public.members on delete cascade,
  starts_on    date not null,
  ends_on      date not null,
  note         text check (note is null or char_length(note) <= 80),
  created_at   timestamptz not null default now(),
  check (ends_on >= starts_on),
  check (ends_on - starts_on <= 366)
);
create index absences_house_idx on public.absences (household_id, ends_on);

alter table public.absences enable row level security;

create policy absences_select on public.absences
  for select to authenticated using (public.is_member(household_id));
create policy absences_insert on public.absences
  for insert to authenticated with check (public.is_member(household_id));
create policy absences_update on public.absences
  for update to authenticated
  using (member_id = public.my_member(household_id))
  with check (member_id = public.my_member(household_id));
create policy absences_delete on public.absences
  for delete to authenticated using (member_id = public.my_member(household_id));

-- El servidor decide de quién es la ausencia: siempre de quien la apunta
create or replace function public.trg_absence_stamp()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.member_id := my_member(new.household_id);
    if new.member_id is null then raise exception 'forbidden'; end if;
    if (select count(*) from absences where member_id = new.member_id) >= 200 then
      raise exception 'too_many';
    end if;
  else
    new.household_id := old.household_id;
    new.member_id := old.member_id;
    new.created_at := old.created_at;
  end if;
  new.note := nullif(btrim(new.note), '');
  return new;
end;
$$;
create trigger absence_stamp before insert or update on public.absences
  for each row execute function public.trg_absence_stamp();

create or replace function public.trg_absence_activity()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform log_activity(new.household_id, 'absence_added',
    jsonb_build_object('starts_on', new.starts_on, 'ends_on', new.ends_on));
  return null;
end;
$$;
create trigger absence_activity after insert on public.absences
  for each row execute function public.trg_absence_activity();

revoke all on public.absences from anon, authenticated;
grant select, insert, delete on public.absences to authenticated;
grant update (starts_on, ends_on, note) on public.absences to authenticated;
revoke execute on function public.trg_absence_stamp(), public.trg_absence_activity()
  from public, anon, authenticated;

alter publication supabase_realtime add table public.absences;
