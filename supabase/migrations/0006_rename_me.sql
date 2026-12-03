-- Cada persona puede cambiar su propio nombre en el piso.
create or replace function public.rename_me(p_household uuid, p_name text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := my_member(p_household);
begin
  if v_me is null then raise exception 'forbidden'; end if;
  if coalesce(btrim(p_name), '') = '' then raise exception 'name_required'; end if;
  update members set name = btrim(p_name) where id = v_me;
end;
$$;
revoke execute on function public.rename_me(uuid, text) from public, anon, authenticated;
grant execute on function public.rename_me(uuid, text) to authenticated;
