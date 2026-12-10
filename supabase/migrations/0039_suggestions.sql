-- اقتراحات الخدام للأدمن: الخادم بيكتب ويبعت، والأدمن بيقرا ويعلّم كمقروء
create table if not exists public.suggestions (
  id          bigint generated always as identity primary key,
  by_profile  uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  body        text not null check (length(trim(body)) between 2 and 2000),
  created_at  timestamptz not null default now(),
  read_at     timestamptz
);

alter table public.suggestions enable row level security;

drop policy if exists suggestions_insert_staff on public.suggestions;
create policy suggestions_insert_staff on public.suggestions
  for insert to authenticated
  with check (by_profile = auth.uid() and public.is_staff());

drop policy if exists suggestions_select_admin on public.suggestions;
create policy suggestions_select_admin on public.suggestions
  for select to authenticated
  using (public.is_admin());

drop policy if exists suggestions_update_admin on public.suggestions;
create policy suggestions_update_admin on public.suggestions
  for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

grant insert, select, update on public.suggestions to authenticated;
grant usage, select on sequence public.suggestions_id_seq to authenticated;
