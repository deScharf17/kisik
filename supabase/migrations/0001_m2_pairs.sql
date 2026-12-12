-- M2. Вход и пара: pairs, profiles, RLS, RPC create_pair/join_pair/leave_pair
-- Применяется в Supabase SQL Editor (или через Management API).

-- ───────────────────────────── Пары ─────────────────────────────
create table if not exists pairs (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique check (code ~ '^[0-9]{6}$'),
  timezone      text not null default 'Europe/Moscow',
  usual_arrival time not null default '18:30',   -- «обычное время прихода» = дедлайн по умолчанию
  created_at    timestamptz not null default now()
);

-- ─────────────────────────── Участники ───────────────────────────
create table if not exists profiles (
  id               uuid primary key references auth.users (id) on delete cascade,
  pair_id          uuid references pairs (id) on delete cascade,
  display_name     text not null check (char_length(display_name) between 1 and 40),
  photo            text check (photo is null or char_length(photo) <= 400000), -- dataURL JPEG 256×256
  color            text not null default 'blue' check (color in ('blue', 'orange')),
  reminder_minutes int not null default 60,
  created_at       timestamptz not null default now()
);
create index if not exists profiles_pair_id_idx on profiles (pair_id);

-- Хелпер для политик: security definer, поэтому RLS внутри не применяется
-- и нет рекурсии «политика ссылается на свою же таблицу».
create or replace function public.my_pair_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$ select pair_id from profiles where id = auth.uid() $$;

-- ────────────────────────────── RLS ──────────────────────────────
alter table pairs enable row level security;
alter table profiles enable row level security;

drop policy if exists "pair members read pair" on pairs;
create policy "pair members read pair" on pairs
  for select using (id = public.my_pair_id());

drop policy if exists "pair members read profiles" on profiles;
create policy "pair members read profiles" on profiles
  for select using (id = auth.uid() or pair_id = public.my_pair_id());

-- Запись в profiles — только через RPC (security definer): pair_id/color меняет сервер,
-- а клиенту разрешены только свои display_name/photo/reminder_minutes (колоночные привилегии).
drop policy if exists "update own profile" on profiles;
create policy "update own profile" on profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

revoke all on table pairs from anon, authenticated;
revoke all on table profiles from anon, authenticated;
grant select on table pairs to authenticated;
grant select on table profiles to authenticated;
grant update (display_name, photo, reminder_minutes) on table profiles to authenticated;
grant execute on function public.my_pair_id() to authenticated;
-- INSERT/DELETE по таблицам клиенту не даём вообще: делает только RPC.

-- ──────────────────────────── RPC ────────────────────────────

-- Создать пару: возвращает 6-значный код. Первый участник — синий.
create or replace function public.create_pair(p_name text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid  uuid := auth.uid();
  v_code text;
  v_pair uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if p_name is null or length(trim(p_name)) = 0 then
    raise exception 'name_required';
  end if;
  if exists (select 1 from profiles where id = v_uid and pair_id is not null) then
    raise exception 'already_in_pair';
  end if;

  loop
    v_code := lpad((floor(random() * 1000000))::int::text, 6, '0');
    exit when not exists (select 1 from pairs where code = v_code);
  end loop;

  insert into pairs (code) values (v_code) returning id into v_pair;

  insert into profiles (id, pair_id, display_name, color)
  values (v_uid, v_pair, left(trim(p_name), 40), 'blue')
  on conflict (id) do update
    set pair_id      = excluded.pair_id,
        display_name = excluded.display_name,
        color        = 'blue';

  return v_code;
end;
$$;

-- Присоединиться к паре по коду: возвращает id пары. Второй участник — оранжевый.
create or replace function public.join_pair(p_code text, p_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid   uuid := auth.uid();
  v_pair  uuid;
  v_color text;
  v_name  text := left(trim(p_name), 40);
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if v_name = '' then
    raise exception 'name_required';
  end if;

  select id into v_pair from pairs where code = trim(p_code);
  if v_pair is null then
    raise exception 'pair_not_found';
  end if;

  if exists (select 1 from profiles where id = v_uid and pair_id is not null and pair_id <> v_pair) then
    raise exception 'already_in_pair';
  end if;

  if (select count(*) from profiles where pair_id = v_pair) >= 2
     and not exists (select 1 from profiles where id = v_uid and pair_id = v_pair) then
    raise exception 'pair_full';
  end if;

  if exists (select 1 from profiles where id = v_uid and pair_id = v_pair) then
    -- уже в этой паре: обновляем только имя
    update profiles set display_name = v_name where id = v_uid;
  else
    -- новый участник: цвет — по наличию синего в паре
    select case when count(*) filter (where color = 'blue') > 0 then 'orange' else 'blue' end
      into v_color
      from profiles where pair_id = v_pair;

    if exists (select 1 from profiles where id = v_uid) then
      update profiles
         set pair_id = v_pair, display_name = v_name, color = v_color
       where id = v_uid;
    else
      insert into profiles (id, pair_id, display_name, color)
      values (v_uid, v_pair, v_name, v_color);
    end if;
  end if;

  return v_pair;
end;
$$;

-- Выйти из пары (с подтверждением на клиенте). Второй участник остаётся в паре.
create or replace function public.leave_pair()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  update profiles set pair_id = null where id = v_uid;
end;
$$;

grant execute on function public.create_pair(text) to authenticated;
grant execute on function public.join_pair(text, text) to authenticated;
grant execute on function public.leave_pair() to authenticated;
