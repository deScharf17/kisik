interface Props {
  dark: boolean
  setDark: (v: boolean) => void
}

function Row({
  label,
  value,
  children,
}: {
  label: string
  value?: string
  children?: React.ReactNode
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3.5">
      <div>
        <div className="text-sm font-semibold">{label}</div>
        {value && <div className="mt-0.5 text-xs text-ink2">{value}</div>}
      </div>
      {children}
    </div>
  )
}

function Stub({ text = 'появится в M2' }: { text?: string }) {
  return (
    <span className="text-xs font-medium text-ink2">{text}</span>
  )
}

export default function Settings({ dark, setDark }: Props) {
  return (
    <div>
      <h1 className="text-xl font-bold">Настройки</h1>

      <div className="mt-4 divide-y divide-line rounded-2xl border border-line bg-card">
        <Row label="Тема" value="Светлая или тёмная">
          <div className="flex overflow-hidden rounded-full border border-line text-xs font-semibold">
            <button
              onClick={() => setDark(false)}
              className={`px-3 py-1.5 transition-colors ${
                !dark ? 'bg-accent text-white' : 'text-ink2'
              }`}
            >
              ☀️ Светлая
            </button>
            <button
              onClick={() => setDark(true)}
              className={`px-3 py-1.5 transition-colors ${
                dark ? 'bg-accent text-white' : 'text-ink2'
              }`}
            >
              🌙 Тёмная
            </button>
          </div>
        </Row>
        <Row label="Имя" value="Как вас называть в паре">
          <Stub />
        </Row>
        <Row
          label="Обычное время прихода"
          value="Дедлайн по умолчанию для новых дел"
        >
          <Stub text="появится в M6" />
        </Row>
        <Row label="Напоминания" value="За сколько минут до дедлайна">
          <Stub text="появится в M6" />
        </Row>
        <Row label="Код пары" value="Подключение второго телефона">
          <Stub />
        </Row>
        <Row label="Уведомления" value="Push-статус">
          <Stub text="появится в M4" />
        </Row>
      </div>

      <p className="mt-6 text-center text-xs text-ink2">
        Кисик 🐱 v0.1 · дела для двоих · Санкт-Петербург
      </p>
    </div>
  )
}
