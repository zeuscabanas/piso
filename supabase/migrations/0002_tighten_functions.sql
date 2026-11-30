-- Las funciones internas (triggers, normalizar código) no se llaman desde fuera.
alter function public.normalize_code(text) set search_path = '';
revoke execute on function
  public.normalize_code(text),
  public.new_join_code(),
  public.log_activity(uuid, text, jsonb),
  public.trg_items_activity(),
  public.trg_expense_deleted()
from public, anon, authenticated;
