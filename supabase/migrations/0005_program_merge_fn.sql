-- 0005: атомарное применение merge-результата анализа программы.
-- Раньше сдвиг позиций/обновления/вставки шли отдельными REST-запросами;
-- падение посередине оставляло позиции 1001+. Функция делает всё в одной
-- транзакции.

create or replace function apply_program_merge(
  p_program_id bigint,
  p_updates jsonb,  -- [{id, grammar, vocab_theme, source_refs, position}]
  p_inserts jsonb   -- [{position, title, grammar, vocab_theme, source_refs}]
) returns void
language plpgsql
as $$
begin
  update chapters
  set position = position + 1000
  where program_id = p_program_id;

  update chapters c
  set grammar     = array(select jsonb_array_elements_text(u.value->'grammar')),
      vocab_theme = u.value->>'vocab_theme',
      source_refs = u.value->'source_refs',
      position    = (u.value->>'position')::int
  from jsonb_array_elements(p_updates) as u
  where c.id = (u.value->>'id')::bigint
    and c.program_id = p_program_id;

  insert into chapters (program_id, position, title, grammar, vocab_theme, source_refs, status)
  select p_program_id,
         (v.value->>'position')::int,
         v.value->>'title',
         array(select jsonb_array_elements_text(v.value->'grammar')),
         v.value->>'vocab_theme',
         v.value->'source_refs',
         'new'
  from jsonb_array_elements(p_inserts) as v;
end;
$$;

grant execute on function apply_program_merge(bigint, jsonb, jsonb) to service_role;
