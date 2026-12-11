# Кисик 🐱

**Бытовые задачи для пары.** Попроси партнёра сделать дело до прихода домой — просьба дойдёт как push-уведомление.

Личный некоммерческий проект. **Стоимость: 0 ₽.**

## Платформа

- **PWA для Android** (Chrome) — устанавливается на рабочий стол как обычное приложение
- Работает **в России, из Санкт-Петербурга** (проверено: GitHub Pages, Supabase, FCM — доступны без VPN)
- iOS в первой версии не поддерживается

## Стек

| Слой | Технология |
|---|---|
| Интерфейс | React 19 + TypeScript + Vite + Tailwind CSS 4 |
| PWA | vite-plugin-pwa (манифест, service worker, push) |
| Хостинг | GitHub Pages (автодеплой через GitHub Actions) |
| Бэкенд | Supabase: PostgreSQL + RLS + Auth + Realtime + Edge Functions |
| Уведомления | Web Push (VAPID) → FCM |
| Дизайн | Палитра «Лаванда», светлая и тёмная темы (см. `docs/palettes.html`) |

## Структура

```
├─ docs/            # ТЗ, план работ, архитектура, мокапы
├─ app/             # Фронтенд (PWA)
└─ supabase/        # SQL-схема, политики RLS, edge-функции (push, cron)
```

## Разработка

```bash
cd app
npm install
npm run dev        # локальный сервер разработки
npm run build      # production-сборка в app/dist
npm run typecheck  # проверка типов
```

## Документы

- [`docs/01-tz.md`](docs/01-tz.md) — техническое задание
- [`docs/02-plan.md`](docs/02-plan.md) — план работ (этапы M0–M7)
- [`docs/03-architecture.md`](docs/03-architecture.md) — архитектура и риски в РФ
