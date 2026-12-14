-- M3. Дела пары: tasks + task_events + RLS
-- Применяется в Supabase SQL Editor (или через Management API).

-- ───────────────────────────── Дела ─────────────────────────────
-- id — клиентский (текстовый): локальные и серверные id совпадают,
-- поэтому локальные дела не теряются при первой синхронизации.
create table if not exists tasks (
  id              text primary key,
  pair_id         uuid not null references pairs (id) on delete cascade,
  creator_id      uuid not null references profiles (id),
  assignee_color  text not null check (assignee_color in ('blue', 'orange')),
  emoji           text not null default '📌' check (char_length(emoji) <= 8),
  title           text not null check (char_length(title) between 1 and 120),
  type            text not null check (type in ('personal', 'partner', 'shared', 'cat')),
  due_date        date not null,
  due_time        time not null,
  comment         text not null default '' check (char_length(comment) <= 1000),
  rooms           text[],
  recurrence      jsonb,
  status          text not null default 'new'
                  check (status in ('new', 'in_progress', 'done', 'cancelled')),
  created_at      timestamptz not null default now(),
  completed_at    timestamptz,
  counted_on_time boolean
);
create index if not exists tasks_pair_due_idx on tasks (pair_id, due_date, due_time);
create index if not exists tasks_pair_status_idx on tasks (pair_id, status);

-- ──────────────────────────── История ────────────────────────────
create table if not exists task_events (
  id         text primary key,
  task_id    text not null references tasks (id) on delete cascade,
  pair_id    uuid not null references pairs (id) on delete cascade,
  actor_id   uuid not null references profiles (id),
  action     text not null check (action in
             ('created', 'started', 'completed', 'reopened', 'cancelled',
              'rescheduled', 'edited')),
  created_at timestamptz not null default now()
);
create index if not exists task_events_task_idx on task_events (task_id, created_at);
create index if not exists task_events_pair_idx on task_events (pair_id, created_at);

-- ────────────────────────────── RLS ──────────────────────────────
alter table tasks enable row level security;
alter table task_events enable row level security;

-- Видно и можно менять только дела своей пары.
-- Кто может что — контролирует клиент (правки/удаление — только у создателя):
-- внутри пары оба участника доверены, БД следит только за границей пары.
drop policy if exists "pair members tasks" on tasks;
create policy "pair members tasks" on tasks
  for all using (pair_id = public.my_pair_id())
  with check (pair_id = public.my_pair_id());

drop policy if exists "pair members read events" on task_events;
create policy "pair members read events" on task_events
  for select using (pair_id = public.my_pair_id());

drop policy if exists "pair members insert events" on task_events;
create policy "pair members insert events" on task_events
  for insert with check (pair_id = public.my_pair_id() and actor_id = auth.uid());

revoke all on table tasks from anon, authenticated;
revoke all on table task_events from anon, authenticated;
grant select, insert, update, delete on table tasks to authenticated;
grant select, insert on table task_events to authenticated;
