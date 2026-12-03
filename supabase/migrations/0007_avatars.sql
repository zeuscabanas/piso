-- Fotos de perfil. Se guardan pequeñas (la app las reduce a 192 px) dentro de
-- la base de datos, protegidas por las mismas reglas que el resto: solo las ve
-- quien está en el piso. Cada persona cambia únicamente la suya.

alter table public.members add column avatar_at timestamptz;

create table public.member_avatars (
  member_id    uuid primary key references public.members on delete cascade,
  household_id uuid not null references public.households on delete cascade,
  data         text not null check (
                 char_length(data) <= 60000
                 and data ~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$'),
  updated_at   timestamptz not null default now()
);
create index member_avatars_house_idx on public.member_avatars (household_id);

alter table public.member_avatars enable row level security;
create policy member_avatars_select on public.member_avatars
  for select to authenticated using (public.is_member(household_id));

revoke all on public.member_avatars from anon, authenticated;
grant select on public.member_avatars to authenticated;

-- p_data nulo = quitar la foto
create or replace function public.set_my_avatar(p_household uuid, p_data text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := my_member(p_household);
begin
  if v_me is null then raise exception 'forbidden'; end if;
  if p_data is null then
    delete from member_avatars where member_id = v_me;
    update members set avatar_at = null where id = v_me;
  else
    insert into member_avatars (member_id, household_id, data)
      values (v_me, p_household, p_data)
      on conflict (member_id) do update set data = excluded.data, updated_at = now();
    update members set avatar_at = now() where id = v_me;
  end if;
end;
$$;
revoke execute on function public.set_my_avatar(uuid, text) from public, anon, authenticated;
grant execute on function public.set_my_avatar(uuid, text) to authenticated;
