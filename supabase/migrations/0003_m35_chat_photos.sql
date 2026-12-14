-- M3.5. Чат пары + фото к задачам
-- Применяется в Supabase SQL Editor (или через Management API).

-- ─────────────────────────── Сообщения ───────────────────────────
-- Общий чат пары и обсуждение дела — одна таблица:
--   task_id is null  → сообщение в общем чате;
--   task_id задан    → обсуждение дела (или сообщение-ссылка на дело,
--                      тогда text пустой — на экране рисуется карточка).
-- При удалении дела его обсуждение и ссылки исчезают вместе с ним.
create table if not exists messages (
  id         text primary key,
  pair_id    uuid not null references pairs (id) on delete cascade,
  sender_id  uuid not null references profiles (id),
  task_id    text references tasks (id) on delete cascade,
  text       text not null default '' check (char_length(text) <= 2000),
  created_at timestamptz not null default now()
);
create index if not exists messages_pair_idx on messages (pair_id, created_at);
create index if not exists messages_task_idx on messages (task_id, created_at);

alter table messages enable row level security;

drop policy if exists "pair members read messages" on messages;
create policy "pair members read messages" on messages
  for select using (pair_id = public.my_pair_id());

drop policy if exists "pair members insert messages" on messages;
create policy "pair members insert messages" on messages
  for insert with check (pair_id = public.my_pair_id() and sender_id = auth.uid());

revoke all on table messages from anon, authenticated;
grant select, insert on table messages to authenticated;

-- ───────────────────── Фото к задачам (Storage) ─────────────────────
-- Путь объекта: {pair_id}/{task_id}/{имя файла}.
-- Первый сегмент пути сверяется с парой: чужая пара не читает,
-- не загружает и не удаляет наши фото. Бакет публичный — фото
-- открываются обычной ссылкой <img> без подписанных URL.
insert into storage.buckets (id, name, public)
values ('task-photos', 'task-photos', true)
on conflict (id) do nothing;

drop policy if exists "pair members read task photos" on storage.objects;
create policy "pair members read task photos" on storage.objects
  for select using (
    bucket_id = 'task-photos'
    and (storage.foldername(name))[1] = public.my_pair_id()::text
  );

drop policy if exists "pair members upload task photos" on storage.objects;
create policy "pair members upload task photos" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'task-photos'
    and (storage.foldername(name))[1] = public.my_pair_id()::text
  );

drop policy if exists "pair members delete task photos" on storage.objects;
create policy "pair members delete task photos" on storage.objects
  for delete using (
    bucket_id = 'task-photos'
    and (storage.foldername(name))[1] = public.my_pair_id()::text
  );

-- ──────────────────── Фото в карточке дела ────────────────────
-- Пути вида {pair_id}/{task_id}/{file}; до 3 штук (ограничивает клиент).
alter table tasks add column if not exists photos text[];
