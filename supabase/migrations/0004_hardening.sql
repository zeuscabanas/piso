-- Endurecimiento tras la revisión de seguridad.

-- 1) Permisos mínimos. Supabase da por defecto TODOS los permisos de tabla al
--    rol authenticated; RLS ya bloqueaba el acceso, pero se retiran igualmente
--    (incluido TRUNCATE, que RLS no cubre) y se deja solo lo que la app usa.
revoke all on all tables in schema public from anon, authenticated;
grant select on public.households, public.members, public.member_devices,
                public.expense_shares, public.activity, public.event_assignees to authenticated;
grant select, insert, update, delete on public.shopping_items to authenticated;
grant select, delete on public.expenses, public.events to authenticated;
grant select, insert, delete on public.event_done to authenticated;

-- Las tablas y funciones que se creen en el futuro nacen cerradas
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- 2) Quién hizo qué lo decide el servidor, no el cliente: nadie puede apuntar
--    una compra o una tarea hecha a nombre de otra persona.
create or replace function public.trg_items_stamp()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.added_by := my_member(new.household_id);
    new.done_by := case when new.done then new.added_by end;
    new.done_at := case when new.done then now() end;
  else
    new.household_id := old.household_id;
    new.added_by := old.added_by;
    new.created_at := old.created_at;
    if new.done is distinct from old.done then
      new.done_by := case when new.done then my_member(old.household_id) end;
      new.done_at := case when new.done then now() end;
    else
      new.done_by := old.done_by;
      new.done_at := old.done_at;
    end if;
  end if;
  return new;
end;
$$;
create trigger items_stamp before insert or update on public.shopping_items
  for each row execute function public.trg_items_stamp();

create or replace function public.trg_event_done_stamp()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.done_by := my_member(new.household_id);
  new.done_at := now();
  return new;
end;
$$;
create trigger event_done_stamp before insert on public.event_done
  for each row execute function public.trg_event_done_stamp();

-- 3) Suplantación: quien ha guardado su cuenta con Google no puede ser
--    "reclamado" por otro dispositivo solo con el código del piso.
create or replace function public.member_is_protected(p_member uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from member_devices d join auth.users u on u.id = d.user_id
    where d.member_id = p_member
      and d.user_id <> auth.uid()
      and not coalesce(u.is_anonymous, false)
  );
$$;

create or replace function public.household_preview(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  h households;
begin
  if auth.uid() is null then raise exception 'no_session'; end if;
  select * into h from households where join_code = normalize_code(p_code);
  if not found then raise exception 'bad_code'; end if;
  return jsonb_build_object(
    'household_id', h.id,
    'name', h.name,
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', id, 'name', name, 'protected', member_is_protected(id)) order by created_at)
      from members where household_id = h.id and active), '[]'::jsonb)
  );
end;
$$;

create or replace function public.join_household(
  p_code text, p_member_id uuid default null, p_name text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  h households;
  m members;
  is_new boolean := false;
begin
  if auth.uid() is null then raise exception 'no_session'; end if;
  select * into h from households where join_code = normalize_code(p_code);
  if not found then raise exception 'bad_code'; end if;

  if p_member_id is not null then
    select * into m from members where id = p_member_id and household_id = h.id;
    if not found then raise exception 'bad_member'; end if;
  else
    if coalesce(btrim(p_name), '') = '' then raise exception 'name_required'; end if;
    select * into m from members
      where household_id = h.id and lower(name) = lower(btrim(p_name));
    if not found then
      if (select count(*) from members where household_id = h.id) >= 30 then
        raise exception 'household_full';
      end if;
      insert into members (household_id, name)
        values (h.id, btrim(p_name)) returning * into m;
      is_new := true;
    end if;
  end if;

  if not is_new and member_is_protected(m.id) then
    raise exception 'member_protected';
  end if;

  if not m.active then
    update members set active = true where id = m.id;
  end if;

  insert into member_devices (user_id, household_id, member_id)
    values (auth.uid(), h.id, m.id)
    on conflict (user_id, household_id) do update set member_id = excluded.member_id;

  insert into activity (household_id, member_id, kind, data)
    values (h.id, m.id, case when is_new then 'member_joined' else 'device_joined' end,
            jsonb_build_object('name', m.name));
  return jsonb_build_object('household_id', h.id, 'member_id', m.id);
end;
$$;

-- 4) Echar a alguien de verdad: al marcar que ya no vive en el piso, sus
--    dispositivos pierden el acceso (antes seguían pudiendo leerlo todo).
create or replace function public.set_member_active(p_member uuid, p_active boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  m members;
begin
  select * into m from members where id = p_member;
  if not found or not is_member(m.household_id) then raise exception 'forbidden'; end if;
  if not p_active and p_member = my_member(m.household_id) then raise exception 'forbidden'; end if;
  update members set active = p_active where id = p_member;
  if not p_active then
    delete from member_devices where member_id = p_member;
  end if;
  perform log_activity(m.household_id,
    case when p_active then 'member_back' else 'member_left' end,
    jsonb_build_object('name', m.name));
end;
$$;

-- 5) Cambiar el código del piso: el anterior deja de servir para entrar.
create or replace function public.rotate_join_code(p_household uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_code text;
begin
  if not is_member(p_household) then raise exception 'forbidden'; end if;
  v_code := new_join_code();
  update households set join_code = v_code where id = p_household;
  perform log_activity(p_household, 'code_rotated', '{}'::jsonb);
  return v_code;
end;
$$;

revoke execute on function
  public.trg_items_stamp(), public.trg_event_done_stamp(), public.member_is_protected(uuid),
  public.rotate_join_code(uuid), public.household_preview(text),
  public.join_household(text, uuid, text), public.set_member_active(uuid, boolean)
from public, anon, authenticated;
grant execute on function
  public.rotate_join_code(uuid), public.household_preview(text),
  public.join_household(text, uuid, text), public.set_member_active(uuid, boolean)
to authenticated;
