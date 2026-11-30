-- Piso: lista de la compra + gastos compartidos
-- Acceso: cada dispositivo entra con sesión anónima de Supabase y se une a un
-- piso con su código. Todo el acceso a datos pasa por RLS (is_member).

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------- tablas

create table public.households (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 60),
  join_code  text not null unique,
  created_at timestamptz not null default now()
);

create table public.members (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households on delete cascade,
  name         text not null check (char_length(name) between 1 and 30),
  active       boolean not null default true,
  created_at   timestamptz not null default now()
);
create unique index members_name_uq on public.members (household_id, lower(name));

-- Qué persona del piso es cada dispositivo (sesión anónima)
create table public.member_devices (
  user_id      uuid not null references auth.users on delete cascade,
  household_id uuid not null references public.households on delete cascade,
  member_id    uuid not null references public.members on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (user_id, household_id)
);
create index member_devices_member_idx on public.member_devices (member_id);

create table public.shopping_items (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households on delete cascade,
  name         text not null check (char_length(name) between 1 and 80),
  note         text check (note is null or char_length(note) <= 120),
  done         boolean not null default false,
  added_by     uuid references public.members on delete set null,
  done_by      uuid references public.members on delete set null,
  created_at   timestamptz not null default now(),
  done_at      timestamptz
);
create index shopping_items_house_idx on public.shopping_items (household_id, done, created_at);

create table public.expenses (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households on delete cascade,
  title        text not null check (char_length(title) between 1 and 80),
  amount_cents integer not null check (amount_cents > 0 and amount_cents <= 100000000),
  paid_by      uuid not null references public.members on delete restrict,
  spent_on     date not null default current_date,
  kind         text not null default 'expense' check (kind in ('expense', 'settlement')),
  created_by   uuid references public.members on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index expenses_house_idx on public.expenses (household_id, spent_on desc, created_at desc);

create table public.expense_shares (
  expense_id   uuid not null references public.expenses on delete cascade,
  member_id    uuid not null references public.members on delete restrict,
  household_id uuid not null references public.households on delete cascade,
  share_cents  integer not null check (share_cents >= 0),
  primary key (expense_id, member_id)
);
create index expense_shares_house_idx on public.expense_shares (household_id);

create table public.activity (
  id           bigint generated always as identity primary key,
  household_id uuid not null references public.households on delete cascade,
  member_id    uuid references public.members on delete set null,
  kind         text not null,
  data         jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);
create index activity_house_idx on public.activity (household_id, id desc);

-- ------------------------------------------------------------- helpers

create or replace function public.is_member(p_household uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from member_devices
    where user_id = auth.uid() and household_id = p_household
  );
$$;

create or replace function public.my_member(p_household uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select member_id from member_devices
  where user_id = auth.uid() and household_id = p_household;
$$;

create or replace function public.log_activity(p_household uuid, p_kind text, p_data jsonb)
returns void language sql security definer set search_path = public as $$
  insert into activity (household_id, member_id, kind, data)
  values (p_household, my_member(p_household), p_kind, p_data);
$$;
revoke execute on function public.log_activity(uuid, text, jsonb) from public, anon, authenticated;

-- ----------------------------------------------------------------- RLS

alter table public.households      enable row level security;
alter table public.members         enable row level security;
alter table public.member_devices  enable row level security;
alter table public.shopping_items  enable row level security;
alter table public.expenses        enable row level security;
alter table public.expense_shares  enable row level security;
alter table public.activity        enable row level security;

create policy households_select on public.households
  for select to authenticated using (public.is_member(id));

create policy members_select on public.members
  for select to authenticated using (public.is_member(household_id));

create policy devices_select on public.member_devices
  for select to authenticated using (user_id = auth.uid());

create policy items_select on public.shopping_items
  for select to authenticated using (public.is_member(household_id));
create policy items_insert on public.shopping_items
  for insert to authenticated with check (public.is_member(household_id));
create policy items_update on public.shopping_items
  for update to authenticated using (public.is_member(household_id))
  with check (public.is_member(household_id));
create policy items_delete on public.shopping_items
  for delete to authenticated using (public.is_member(household_id));

-- Gastos: lectura y borrado directos; altas y cambios solo por save_expense()
create policy expenses_select on public.expenses
  for select to authenticated using (public.is_member(household_id));
create policy expenses_delete on public.expenses
  for delete to authenticated using (public.is_member(household_id));

create policy shares_select on public.expense_shares
  for select to authenticated using (public.is_member(household_id));

create policy activity_select on public.activity
  for select to authenticated using (public.is_member(household_id));

-- ------------------------------------------------------------- funciones

create or replace function public.new_join_code()
returns text language plpgsql volatile set search_path = public, extensions as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; -- sin 0/O/1/I/L
  code text;
  b bytea;
begin
  loop
    b := gen_random_bytes(8);
    code := '';
    for i in 0..7 loop
      code := code || substr(alphabet, (get_byte(b, i) % length(alphabet)) + 1, 1);
    end loop;
    exit when not exists (select 1 from households where join_code = code);
  end loop;
  return code;
end;
$$;
revoke execute on function public.new_join_code() from public, anon, authenticated;

create or replace function public.normalize_code(p_code text)
returns text language sql immutable as $$
  select upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
$$;

-- Crea un piso y te apunta como primera persona
create or replace function public.create_household(p_name text, p_member text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  h households;
  m members;
begin
  if auth.uid() is null then raise exception 'no_session'; end if;
  if (select count(*) from member_devices where user_id = auth.uid()) >= 5 then
    raise exception 'too_many_households';
  end if;
  insert into households (name, join_code)
    values (btrim(p_name), new_join_code()) returning * into h;
  insert into members (household_id, name)
    values (h.id, btrim(p_member)) returning * into m;
  insert into member_devices (user_id, household_id, member_id)
    values (auth.uid(), h.id, m.id);
  insert into activity (household_id, member_id, kind, data)
    values (h.id, m.id, 'household_created', jsonb_build_object('name', h.name));
  return jsonb_build_object('household_id', h.id, 'member_id', m.id, 'join_code', h.join_code);
end;
$$;

-- Con el código: nombre del piso y quién vive ya, para elegir quién eres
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
      select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by created_at)
      from members where household_id = h.id and active), '[]'::jsonb)
  );
end;
$$;

-- Une este dispositivo al piso: como alguien que ya existe (p_member_id)
-- o como persona nueva (p_name)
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

  if not m.active then
    update members set active = true where id = m.id;
  end if;

  insert into member_devices (user_id, household_id, member_id)
    values (auth.uid(), h.id, m.id)
    on conflict (user_id, household_id) do update set member_id = excluded.member_id;

  if is_new then
    insert into activity (household_id, member_id, kind, data)
      values (h.id, m.id, 'member_joined', jsonb_build_object('name', m.name));
  end if;
  return jsonb_build_object('household_id', h.id, 'member_id', m.id);
end;
$$;

-- Este dispositivo deja de estar en el piso (no borra a la persona ni sus gastos)
create or replace function public.leave_household(p_household uuid)
returns void language sql security definer set search_path = public as $$
  delete from member_devices where user_id = auth.uid() and household_id = p_household;
$$;

create or replace function public.rename_household(p_household uuid, p_name text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_member(p_household) then raise exception 'forbidden'; end if;
  update households set name = btrim(p_name) where id = p_household;
end;
$$;

-- Marca a alguien como que ya no vive en el piso (sigue en los gastos antiguos)
create or replace function public.set_member_active(p_member uuid, p_active boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  m members;
begin
  select * into m from members where id = p_member;
  if not found or not is_member(m.household_id) then raise exception 'forbidden'; end if;
  update members set active = p_active where id = p_member;
  perform log_activity(m.household_id,
    case when p_active then 'member_back' else 'member_left' end,
    jsonb_build_object('name', m.name));
end;
$$;

-- Alta o edición de un gasto con su reparto, todo o nada.
-- p_shares: [{"member_id": "...", "share_cents": 123}, ...] y debe sumar el total.
create or replace function public.save_expense(
  p_household    uuid,
  p_id           uuid,
  p_title        text,
  p_amount_cents integer,
  p_paid_by      uuid,
  p_spent_on     date,
  p_kind         text,
  p_shares       jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := p_id;
  v_sum bigint;
  v_n integer;
  v_valid integer;
  v_is_new boolean := (p_id is null);
begin
  if not is_member(p_household) then raise exception 'forbidden'; end if;
  if p_amount_cents is null or p_amount_cents <= 0 then raise exception 'bad_amount'; end if;
  if not exists (select 1 from members where id = p_paid_by and household_id = p_household) then
    raise exception 'bad_payer';
  end if;

  select coalesce(sum((s->>'share_cents')::bigint), 0),
         count(*),
         count(*) filter (where (s->>'share_cents')::bigint >= 0
           and exists (select 1 from members m
                       where m.id = (s->>'member_id')::uuid and m.household_id = p_household))
    into v_sum, v_n, v_valid
  from jsonb_array_elements(coalesce(p_shares, '[]'::jsonb)) s;

  if v_n = 0 or v_valid <> v_n then raise exception 'bad_shares'; end if;
  if v_sum <> p_amount_cents then raise exception 'shares_mismatch'; end if;

  if v_is_new then
    insert into expenses (household_id, title, amount_cents, paid_by, spent_on, kind, created_by)
      values (p_household, btrim(p_title), p_amount_cents, p_paid_by,
              coalesce(p_spent_on, current_date), coalesce(p_kind, 'expense'),
              my_member(p_household))
      returning id into v_id;
  else
    update expenses set
        title = btrim(p_title), amount_cents = p_amount_cents, paid_by = p_paid_by,
        spent_on = coalesce(p_spent_on, spent_on), kind = coalesce(p_kind, kind),
        updated_at = now()
      where id = p_id and household_id = p_household;
    if not found then raise exception 'not_found'; end if;
    delete from expense_shares where expense_id = v_id;
  end if;

  insert into expense_shares (expense_id, member_id, household_id, share_cents)
  select v_id, (s->>'member_id')::uuid, p_household, (s->>'share_cents')::integer
  from jsonb_array_elements(p_shares) s;

  perform log_activity(p_household,
    case when coalesce(p_kind, 'expense') = 'settlement' then 'settlement_added'
         when v_is_new then 'expense_added' else 'expense_updated' end,
    jsonb_build_object(
      'title', btrim(p_title), 'amount_cents', p_amount_cents,
      'paid_by', p_paid_by,
      'to', case when coalesce(p_kind, 'expense') = 'settlement'
                 then (p_shares->0->>'member_id') end));
  return v_id;
end;
$$;

-- ------------------------------------------------- actividad automática

create or replace function public.trg_items_activity()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform log_activity(new.household_id, 'item_added', jsonb_build_object('name', new.name));
  elsif tg_op = 'UPDATE' and new.done and not old.done then
    perform log_activity(new.household_id, 'item_bought', jsonb_build_object('name', new.name));
  end if;
  return null;
end;
$$;

create trigger items_activity after insert or update on public.shopping_items
  for each row execute function public.trg_items_activity();

create or replace function public.trg_expense_deleted()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- si se está borrando el piso entero no hay nada que registrar
  if exists (select 1 from households where id = old.household_id) then
    perform log_activity(old.household_id, 'expense_deleted',
      jsonb_build_object('title', old.title, 'amount_cents', old.amount_cents));
  end if;
  return null;
end;
$$;

create trigger expense_deleted after delete on public.expenses
  for each row execute function public.trg_expense_deleted();

-- ------------------------------------------------------------ permisos

revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from public, anon;

grant select on public.households, public.members, public.member_devices,
                public.expense_shares, public.activity to authenticated;
grant select, insert, update, delete on public.shopping_items to authenticated;
grant select, delete on public.expenses to authenticated;

grant execute on function
  public.is_member(uuid),
  public.my_member(uuid),
  public.create_household(text, text),
  public.household_preview(text),
  public.join_household(text, uuid, text),
  public.leave_household(uuid),
  public.rename_household(uuid, text),
  public.set_member_active(uuid, boolean),
  public.save_expense(uuid, uuid, text, integer, uuid, date, text, jsonb)
to authenticated;

-- ------------------------------------------------------------ realtime

alter publication supabase_realtime add table
  public.shopping_items, public.expenses, public.expense_shares,
  public.activity, public.members, public.households;
