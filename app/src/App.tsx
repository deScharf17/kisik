import { useEffect, useState } from 'react'
import Today from './screens/Today'
import Calendar from './screens/Calendar'
import Stats from './screens/Stats'
import Settings from './screens/Settings'
import CreateTask from './screens/CreateTask'
import ProfileScreen from './screens/Profile'
import type { Assignee } from './lib/types'

type Route = 'today' | 'calendar' | 'stats' | 'settings'

const TABS = [
  { id: 'today', label: 'Сегодня', icon: '📋' },
  { id: 'calendar', label: 'Календарь', icon: '📅' },
  { id: 'stats', label: 'Статистика', icon: '📊' },
  { id: 'settings', label: 'Настройки', icon: '⚙️' },
] as const

function routeFromHash(): Route {
  const h = location.hash.replace(/^#\/?/, '')
  return (TABS.some((t) => t.id === h) ? h : 'today') as Route
}

export default function App() {
  const [route, setRoute] = useState<Route>(routeFromHash)
  const [dark, setDark] = useState<boolean>(() => {
    const saved = localStorage.getItem('kisik-theme')
    if (saved) return saved === 'dark'
    return window.matchMedia('(prefers-color-scheme: dark)').matches
  })
  const [creating, setCreating] = useState(false)
  const [profile, setProfile] = useState<Assignee | null>(null)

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

  return (
    <div className="min-h-dvh bg-surface text-ink">
      <div className="mx-auto w-full max-w-lg px-4 pt-3 pb-28">
        {route === 'today' && <Today onCreate={() => setCreating(true)} onProfile={setProfile} />}
        {route === 'calendar' && <Calendar />}
        {route === 'stats' && <Stats />}
        {route === 'settings' && <Settings dark={dark} setDark={setDark} />}
      </div>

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
      {profile && <ProfileScreen who={profile} onClose={() => setProfile(null)} />}
    </div>
  )
}
