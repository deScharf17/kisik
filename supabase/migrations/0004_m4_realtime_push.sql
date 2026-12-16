-- M4. Realtime + push

-- ──────────────────── Realtime: мгновенные обновления ────────────────────
-- Слушаем изменения дел и сообщений пары через Supabase Realtime
-- (postgres_changes). Публикация уважает RLS: клиент получает события
-- только по строкам, которые ему разрешено читать (политика по паре).
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tasks'
  ) then
    alter publication supabase_realtime add table tasks;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table messages;
  end if;
end $$;

-- Без REPLICA IDENTITY FULL события DELETE при RLS не проходят авторизацию
-- (в old-строке нет pair_id, политика «своя пара» не срабатывает).
-- Таблицы крошечные (пара), накладные расходы ничтожны.
alter table tasks replica identity full;
alter table messages replica identity full;

-- ──────────────────────────── Push-подписки ────────────────────────────
-- Web Push подписка браузера: endpoint пуш-сервиса (FCM на Android)
-- + ключи шифрования. Одна строка = одно устройство.
create table if not exists push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  pair_id     uuid not null references pairs (id) on delete cascade,
  profile_id  uuid not null references profiles (id) on delete cascade,
  endpoint    text not null,
  p256dh      text not null,
  auth        text not null,
  created_at  timestamptz not null default now(),
  unique (profile_id, endpoint)
);

create index if not exists push_subscriptions_pair_idx
  on push_subscriptions (pair_id);

alter table push_subscriptions enable row level security;

drop policy if exists "pair members read push subscriptions" on push_subscriptions;
create policy "pair members read push subscriptions" on push_subscriptions
  for select using (pair_id = public.my_pair_id());

drop policy if exists "own push subscriptions insert" on push_subscriptions;
create policy "own push subscriptions insert" on push_subscriptions
  for insert with check (pair_id = public.my_pair_id() and profile_id = auth.uid());

drop policy if exists "own push subscriptions delete" on push_subscriptions;
create policy "own push subscriptions delete" on push_subscriptions
  for delete using (profile_id = auth.uid());

-- Апсерту (ON CONFLICT DO UPDATE) нужны UPDATE и политика update:
-- без них сервер отвечает 403 permission denied для role authenticated
drop policy if exists "own push subscriptions update" on push_subscriptions;
create policy "own push subscriptions update" on push_subscriptions
  for update using (profile_id = auth.uid())
  with check (profile_id = auth.uid());

revoke all on table push_subscriptions from anon, authenticated;
grant select, insert, update, delete on table push_subscriptions to authenticated;
