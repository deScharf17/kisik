# Архитектура. «Кисик»

## 1. Общая схема

```
┌───────────────────────────┐        ┌───────────────────────────┐
│  Телефон участника А      │        │  Телефон участника Б      │
│  PWA: Chrome (Android)    │        │  PWA: Chrome (Android)    │
│  ┌─────────────────────┐  │        │  ┌─────────────────────┐  │
│  │ React-приложение    │  │        │  │ React-приложение    │  │
│  │ + service worker    │  │        │  │ + service worker    │  │
│  └─────────┬───────────┘  │        │  └─────────┬───────────┘  │
└────────────┼──────────────┘        └────────────┼──────────────┘
             │  HTTPS (статика)                   │
             ▼                                    ▼
┌─────────────────────────────────────────────────────────────────┐
│  GitHub Pages — хостинг PWA (0 ₽, доступен из РФ)               │
│  index.html · JS-бандл · service worker · манифест · иконки     │
└────────────────────────────┬────────────────────────────────────┘
                             │  supabase-js: REST + WebSocket + Auth
                             ▼
┌─────────────────────────────────────────────────────────────────┐
│  Supabase — free tier (0 ₽), сервер Frankfurt (ближе к СПб)      │
│  ├─ Auth          анонимные пользователи + сессии               │
│  ├─ Postgres      пары, дела, события + RLS (изоляция пар)      │
│  ├─ Realtime      мгновенная синхронизация списков (WebSocket)  │
│  ├─ pg_cron       расписание фоновых задач                      │
│  └─ Edge Functions (Deno):                                      │
│       ├─ send-push        web push (VAPID) по подпискам         │
│       ├─ reminders        cron: напоминания и просрочки         │
│       └─ generate-repeats cron: экземпляры повторяющихся дел    │
└─────────────────────────────────────────────────────────────────┘
                             │
              Web Push (VAPID)│
                             ▼
        ┌──────────────────────────────────────────┐
        │  FCM (Firebase Cloud Messaging) —        │
        │  доставка на Android, через Google Play  │
        │  services; работает в РФ штатно           │
        └──────────────────────────────────────────┘
```

**Принцип:** браузер — только отрисовка и ввод; все «умные» вещи (доставка уведомлений, фоновая генерация дел, права доступа) — на сервере. Так приложение переживает закрытие вкладки и не зависит от того, открыт ли телефон.

## 2. Компоненты

| Компонент | Технология | Ответственность |
|---|---|---|
| Клиент | React 18 + TypeScript + Vite | Экраны, состояние, ввод |
| Стили | Tailwind CSS | Дизайн-система, светлая/тёмная тема |
| PWA-слой | vite-plugin-pwa (Workbox) | Манифест, иконки, service worker, офлайн-кэш оболочки |
| Push на клиенте | Service Worker (`push` + `notificationclick`) | Приём уведомления и открытие нужного экрана |
| Хостинг | GitHub Pages | Статика, HTTPS, автодеплой через GitHub Actions |
| БД | PostgreSQL (Supabase) | Данные + изоляция через RLS |
| Авторизация | Supabase Auth (анонимная) | Сессия устройства, привязка к паре |
| Realtime | Supabase Realtime | Живое обновление списков |
| Серверная логика | Edge Functions (Deno) | Отправка push, cron-джобы |
| Доставка уведомлений | Web Push (VAPID) → FCM | Нативные уведомления Android |
| CI/CD | GitHub Actions → GitHub Pages | push в main → автодеплой |

## 3. Стек: выбор и альтернативы

| Слой | Выбор | Почему | Альтернатива |
|---|---|---|---|
| Формат | **PWA** | 0 ₽, нет магазинов и платных аккаунтов, мгновенные обновления, один код | Telegram-бот (быстрее, но «не своё» приложение), натив (платно) |
| Фронт | React + TS + Vite | Максимум готовых решений и примеров для ИИ-разработки, быстрый старт | Svelte (легче, меньше экосистема), Vue |
| Стили | Tailwind | Стильный UI без ручного CSS, темы из коробки | CSS-модули |
| Хостинг | **GitHub Pages** | Бесплатно, HTTPS, авто-деплой, **доступен из РФ**, аккаунт уже есть | Российский хостинг (Timeweb) при деградации GitHub; **Cloudflare Pages — нельзя: `*.pages.dev` заблокирован в РФ с 05.2024** |
| Бэкенд | **Supabase** | БД + auth + realtime + функции в одном; обычный SQL; free tier щедрый; **доступен из РФ**; лёгкий переезд | Firebase (NoSQL, привязка к Google — тоже работает в РФ), self-hosted (нужен VPS) |
| Push | Web Push (VAPID) → FCM | Стандарт для веба, **штатно работает в РФ** через Google Play services, без магазинов | RuStore Push (только для приложений из RuStore), Telegram-бот (план Б) |
| Cron | pg_cron + pg_net → Edge Functions | Внутри Supabase, бесплатно | Планировщик на клиенте (ненадёжно) |

## 4. Модель данных

```sql
-- Пары
create table pairs (
  id               uuid primary key default gen_random_uuid(),
  code             text not null unique,           -- 6-значный код связки
  timezone         text not null default 'Europe/Moscow',
  usual_arrival    time not null default '18:30',  -- время прихода = дедлайн по умолчанию
  created_at       timestamptz not null default now()
);

-- Участники (анонимные пользователи Supabase Auth)
create table profiles (
  id               uuid primary key references auth.users on delete cascade,
  pair_id          uuid references pairs(id) on delete cascade,
  display_name     text not null check (char_length(display_name) <= 40),
  reminder_minutes int not null default 60,         -- напоминать за N минут до дедлайна
  morning_digest   boolean not null default false,  -- утренний план
  created_at       timestamptz not null default now()
);
create index on profiles(pair_id);

-- Push-подписки (один профиль — несколько устройств)
create table push_subscriptions (
  id           uuid primary key default gen_random_uuid(),
  profile_id   uuid not null references profiles(id) on delete cascade,
  endpoint     text not null unique,
  p256dh       text not null,
  auth         text not null,
  last_seen_at timestamptz not null default now(),
  created_at   timestamptz not null default now()
);

-- Дела
create type task_status as enum ('new', 'in_progress', 'done', 'cancelled');

create table tasks (
  id                  uuid primary key default gen_random_uuid(),
  pair_id             uuid not null references pairs(id) on delete cascade,
  creator_id          uuid not null references profiles(id),
  assignee_id         uuid not null references profiles(id),
  title               text not null check (char_length(title) <= 120),
  comment             text check (char_length(comment) <= 1000),
  category            text not null default 'other'
                      check (category in ('kitchen','chores','shopping','pets','laundry','other')),
  due_at              timestamptz not null,
  status              task_status not null default 'new',
  recurrence          jsonb,           -- null = разовое; иначе {freq, days[], time}
  template_id         uuid references tasks(id) on delete set null, -- экземпляр шаблона
  reminder_sent_at    timestamptz,
  overdue_notified_at timestamptz,
  created_at          timestamptz not null default now(),
  started_at          timestamptz,
  completed_at        timestamptz,
  cancelled_at        timestamptz
);
create index on tasks(pair_id, due_at);
create index on tasks(pair_id, status);
create index on tasks(pair_id, due_at) where status in ('new','in_progress');

-- Журнал событий (история дела и статистика)
create table task_events (
  id         uuid primary key default gen_random_uuid(),
  task_id    uuid references tasks(id) on delete cascade,
  pair_id    uuid not null references pairs(id) on delete cascade,
  actor_id   uuid references profiles(id),
  action     text not null check
             (action in ('created','started','completed','cancelled','rescheduled','commented')),
  created_at timestamptz not null default now()
);
create index on task_events(pair_id, created_at);
```

**Служебные RPC** (защищённые функции Postgres):
- `create_pair(display_name)` — создаёт пару, привязывает меня, возвращает код;
- `join_pair(code, display_name)` — присоединяет к существующей паре;
- `reset_pair()` — выходит из пары (с подтверждением).

**Пример политики RLS** (суть: видно только своя пара):

```sql
alter table tasks enable row level security;

create policy "pair members read tasks" on tasks
  for select using (
    pair_id in (select pair_id from profiles where id = auth.uid())
  );

create policy "pair members insert tasks" on tasks
  for insert with check (
    pair_id = (select pair_id from profiles where id = auth.uid())
    and creator_id = auth.uid()
  );
-- аналогично update/delete; task_events — так же; push_subscriptions — только своя запись
```

## 5. Ключевые потоки

### 5.1 Создание дела и доставка просьбы
```
Телефон А                 Supabase                    Телефон Б
    │  INSERT tasks (RLS: своя пара)                    │
    ├──────────────────────────────►│                    │
    │  functions.invoke('send-push')│                    │
    ├──────────────────────────────►│  web-push → FCM    │
    │                               ├───────────────────►│  💤 push на экран блокировки
    │  Realtime: INSERT tasks       │                    │  клик → открыть «Сегодня»
    │◄──────────────────────────────┤  (если открыто)    │  список обновляется сам ≤2 c
```

1. Клиент А создаёт дело (INSERT проходит RLS, если мы в паре).
2. Клиент А сразу вызывает edge-функцию `send-push` (она проверяет JWT, находит подписки Б, шлёт web push, чистит протухшие).
3. Если приложение Б открыто — Realtime-событие обновляет список мгновенно.
4. Если закрыто — service worker получает `push`, показывает уведомление, по клику открывает приложение на нужном экране.

### 5.2 Напоминания и просрочки (cron каждую 1–5 мин)
```
pg_cron → pg_net → edge-function reminders:
  • due_at ∈ [now, now + reminder_minutes] AND reminder_sent_at IS NULL AND status = 'new'
      → push исполнителю, reminder_sent_at = now
  • due_at < now AND overdue_notified_at IS NULL AND status не в ('done','cancelled')
      → push исполнителю, overdue_notified_at = now   (строго один раз)
  • тихие часы → всё, кроме просроченного, подавляется
```

### 5.3 Повторяющиеся дела (cron раз в час)
```
pg_cron → edge-function generate-repeats:
  для каждой пары, timezone = pairs.timezone:
    взять шаблоны (recurrence not null, не отключённые)
    для сегодняшней даты: если экземпляр (template_id, date) не существует → INSERT
    due_at = сегодня + recurrence.time
```
Экземпляр ссылается на `template_id`; статусы у экземпляров независимы; правки шаблона действуют на будущие экземпляры.

### 5.4 Вход и связка
```
Экран входа → supabase.auth.signInAnonymously() → профиль создаётся через RPC:
  «Создать пару»  → create_pair() → код на экране
  «Присоединиться»→ join_pair(code) → оба профиля в одной паре
Повторный вход: сессия в localStorage; потеряли — вводите код пары заново.
```

## 6. Push: детали реализации

1. **Ключи VAPID** генерируются один раз (`npx web-push generate-vapid-keys`), приватная часть хранится только в секретах Supabase Edge Functions.
2. Клиент при каждом входе/открытии запрашивает разрешение и регистрирует подписку (endpoint + p256dh + auth) в `push_subscriptions`; «мёртвые» подписки удаляются при ошибке отправки.
3. **Service worker** (`public/sw.js`): обработчик `push` → `showNotification`, `notificationclick` → открыть приложение с deep-link (`#/today`, `#/task/<id>`).
4. **Android (RF):** доставка через FCM — тот же механизм, что у большинства приложений в РФ; работает, если на телефоне есть Google Play services. Статус подписки виден в настройках («Уведомления: ✓»).
5. **Телефоны без Google services** (некоторые Huawei/китайские сборки): push не придёт → план Б — уведомления в Telegram-бот (бесплатно, в РФ работает всегда). Включаем в v1, только если такой телефон обнаружен.
6. Отправка **только с сервера** — приватный VAPID-ключ в браузер не попадает.

## 7. Безопасность

- **RLS на всех таблицах** — доступ строго внутри пары (см. §4). Тест: сторонний аккаунт не читает чужие дела.
- **HTTPS** везде (обязательное условие service worker и push).
- **Секреты** (VAPID, service-role key) — только в серверных секретах, никогда в клиенте. Репозиторий публичный — в нём секретов нет (anon-key публичен по дизайну Supabase).
- **Минимум данных:** имя и технические подписки; email не собираем.
- **Удаление:** «удалить пару и данные» → каскадно всё исчезает.
- Анонимная авторизация: нет паролей, которые можно украсть; восстановление — код пары.

## 8. Офлайн и обновления

- Service worker кэширует оболочку (app shell) → приложение открывается без сети.
- Последний загруженный список хранится в кэше/IndexedDB → виден офлайн с пометкой.
- Действия офлайн блокируются с подсказкой «нет сети» (просто и честно; очередь действий — в v1.1).
- **Hash-роутинг** (`#/today`) — чтобы прямые ссылки не давали 404 на GitHub Pages.
- Обновление: push в GitHub → GitHub Actions → GitHub Pages → при следующем открытии подтягивается новая версия (service worker обновляется сам).

## 9. Стоимость — 0 ₽/мес

| Сервис | Назначение | Free-лимит | Наш расход |
|---|---|---|---|
| GitHub | Код + хостинг (Pages) + CI (Actions) | Публичные репозитории, безлимитный трафик, `*.github.io`; Actions — безлимит для публичных репо | десятки МБ |
| Supabase | БД, auth, realtime, функции | 2 проекта, 500 МБ БД, 5 ГБ трафика, 50k MAU, 500k вызовов функций/мес; **оплата не нужна** (карты РФ и не понадобятся) | < 50 МБ, сотни вызовов |
| Web Push | Уведомления | Протокол бесплатен (VAPID), лимиты — на стороне FCM/ОС | десятки в день |
| **Итого** | | | **0 ₽** |

## 10. Почему не другие варианты

| Вариант | Почему нет |
|---|---|
| **Cloudflare Pages** | **`*.pages.dev` заблокирован в РФ с 05.2024 (реестр РКН); с 06.2025 провайдеры режут трафик Cloudflare («16-КБ занавес»)** |
| Натив (Kotlin/Swift) | Платные аккаунты разработчиков, два кода вместо одного — нарушает «0 ₽» и план |
| Telegram-бот как основной интерфейс | Не «своё» приложение: нет статусов/календаря/статистики, интерфейс шаблонный (но хороший план Б для уведомлений) |
| Firebase | Тоже бесплатно и работает в РФ, но NoSQL + жёсткая привязка; сложнее логика «пары» и агрегатов на SQL |
| Self-hosted (VPS) | VPS — это деньги и администрирование |
| Google Sheets / общие заметки | Не push-уведомления, не статусы, не история — задача не решается |
| Локально без бэкенда | Два телефона не синхронизируются — невозможно |

## 11. Запас прочности и переезд

- **GitHub Pages деградирует** (бывали волны в 05–07.2026): запасной вариант — российский статический хостинг (Timeweb Cloud, бесплатный тариф) или любой другой; статика переносится без изменения кода.
- **Supabase недоступен/исчерпан лимит:** база — обычный Postgres, дамп переносится на любой хост; или self-hosted Supabase (docker compose) на российском облаке — код не меняется.
- Логика push изолирована в edge-функциях — их перенос самый дешёвый.
- Если захотим строго по 152-ФЗ — self-hosted Supabase в РФ (см. ТЗ §10.5).

## 12. Работа в России: проверка рисков (декабрь 2026)

| Сервис | Статус в РФ | Наше решение |
|---|---|---|
| `*.pages.dev` (Cloudflare Pages) | **Заблокирован** с 05.2024 (реестр РКН) | Не используем → GitHub Pages |
| Cloudflare CDN в целом | С 09.06.2025 провайдеры режут трафик (16 КБ на ресурс) | Не используем Cloudflare |
| GitHub / `github.io` | Не блокируется официально; бывают волны деградации (05–07.2026) | GitHub Pages + запасной российский хостинг |
| Supabase (`supabase.com`, `*.supabase.co`) | Доступен (пробы мониторинга в т.ч. из Санкт-Петербурга, 09.2026) | Сервер — **Frankfurt, ближайший к Санкт-Петербургу** (русс. регионов у Supabase нет); **M0 — реальная проверка с вашего телефона в Петербурге** |
| FCM (push) | Работает — штатный механизм почти всех приложений в РФ | Требует Google Play services; план Б — Telegram-бот |
| Оплата зарубежных сервисов | Карты РФ не проходят в Stripe | Не нужна: всё в free tier |

**Правило M0:** перед началом разработки — smoke-тест с обоих телефонов **из Петербурга** (без VPN): открыть заглушку на GitHub Pages, запрос к Supabase, позже в M4 — тестовый push. Если что-то не проходит — план Б до старта, а не после.

**Локация и время:** пользователи — **Санкт-Петербург, UTC+3**. В настройках пары часовой пояс `Europe/Moscow` (совпадает с Петербургом, перехода на летнее время нет) — дедлайны и повторяющиеся дела считаются по петербургскому времени.

## 13. Структура проекта

```
kisik/
├─ docs/                     # ТЗ, план, архитектура (эти файлы)
├─ app/
│  ├─ public/
│  │  ├─ icons/              # иконки PWA (192, 512, маска-кот 🐱)
│  │  ├─ manifest.webmanifest
│  │  └─ sw.js               # service worker (push + кэш)
│  ├─ src/
│  │  ├─ screens/            # Today, Calendar, Stats, Settings, Onboarding
│  │  ├─ components/         # UI-кит (кнопки, карточки, чипы, модалки)
│  │  ├─ lib/                # supabase-клиент, push, форматирование времени
│  │  ├─ styles/             # темы Tailwind
│  │  └─ App.tsx
│  ├─ .env.local             # URL и anon-key Supabase (не секреты)
│  └─ vite.config.ts         # vite-plugin-pwa, hash-роутинг
└─ supabase/
   ├─ migrations/            # SQL-схема и RLS
   └─ functions/
      ├─ send-push/          # отправка web push (VAPID → FCM)
      ├─ reminders/          # cron: напоминания/просрочки
      └─ generate-repeats/   # cron: повторяющиеся дела
```
