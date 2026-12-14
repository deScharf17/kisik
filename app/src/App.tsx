import { useEffect, useState } from 'react'
import Today from './screens/Today'
import Chat from './screens/Chat'
import Calendar from './screens/Calendar'
import Stats from './screens/Stats'
import Settings from './screens/Settings'
import CreateTask from './screens/CreateTask'
import TaskDetail from './screens/TaskDetail'
import ProfileScreen from './screens/Profile'
import Onboarding from './screens/Onboarding'
import { AuthProvider, useAuth } from './lib/auth'
import type { Assignee } from './lib/types'

type Route = 'today' | 'chat' | 'calendar' | 'stats' | 'settings'

const TABS = [
  { id: 'today', label: 'Сегодня', icon: '📋' },
  { id: 'chat', label: 'Чат', icon: '💬' },
  { id: 'calendar', label: 'Календарь', icon: '📅' },
  { id: 'stats', label: 'Статистика', icon: '📊' },
  { id: 'settings', label: 'Настройки', icon: '⚙️' },
] as const

function routeFromHash(): Route {
  const h = location.hash.replace(/^#\/?/, '')
  return (TABS.some((t) => t.id === h) ? h : 'today') as Route
}

function Splash({ text }: { text: string }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 text-center">
      <div className="text-4xl">🐱</div>
      <div className="text-sm font-semibold text-ink2">{text}</div>
    </div>
  )
}

function Shell() {
  const { ready, error, me } = useAuth()
  const [route, setRoute] = useState<Route>(routeFromHash)
  const [dark, setDark] = useState<boolean>(() => {
    const saved = localStorage.getItem('kisik-theme')
    if (saved) return saved === 'dark'
    return window.matchMedia('(prefers-color-scheme: dark)').matches
  })
  const [creating, setCreating] = useState(false)
  const [profile, setProfile] = useState<Assignee | null>(null)
  const [openTask, setOpenTask] = useState<string | null>(null)

  useEffect(() => {
    const onHash = () => setRoute(routeFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    localStorage.setItem('kisik-theme', dark ? 'dark' : 'light')
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', dark ? '#1e1b2e' : '#8b5cf6')
  }, [dark])

  if (!ready) return <Splash text="Проверяем сессию…" />
  if (error)
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
        <div className="text-4xl">🙀</div>
        <p className="max-w-xs text-sm font-semibold text-ink2">{error}</p>
        <button
          onClick={() => window.location.reload()}
          className="rounded-2xl bg-accent px-6 py-3 text-sm font-bold text-white shadow-lg"
        >
          Попробовать снова
        </button>
      </div>
    )
  if (!me || !me.pair_id) return <Onboarding />

  return (
    <div className="min-h-dvh bg-surface text-ink">
      {route === 'chat' ? (
        // Чат живёт на всю высоту: лента скроллится сама, поле ввода над навигацией
        <Chat onOpen={setOpenTask} />
      ) : (
        <div className="mx-auto w-full max-w-lg px-4 pt-3 pb-28">
          {route === 'today' && (
            <Today onCreate={() => setCreating(true)} onProfile={setProfile} onOpen={setOpenTask} />
          )}
          {route === 'calendar' && <Calendar />}
          {route === 'stats' && <Stats />}
          {route === 'settings' && <Settings dark={dark} setDark={setDark} />}
        </div>
      )}

      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-lg">
          {TABS.map((t) => {
            const active = route === t.id
            return (
              <button
                key={t.id}
                onClick={() => {
                  location.hash = '#/' + t.id
                }}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-1 flex-col items-center gap-0.5 py-2.5 text-[11px] font-semibold transition-colors ${
                  active ? 'text-accent' : 'text-ink2'
                }`}
              >
                <span className="text-lg leading-none">{t.icon}</span>
                {t.label}
              </button>
            )
          })}
        </div>
      </nav>

      {/* Полноэкранные модалки */}
      {creating && <CreateTask onClose={() => setCreating(false)} />}
      {openTask && (
        <TaskDetail taskId={openTask} onClose={() => setOpenTask(null)} onProfile={setProfile} />
      )}
      {profile && <ProfileScreen who={profile} onClose={() => setProfile(null)} />}
    </div>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  )
}
