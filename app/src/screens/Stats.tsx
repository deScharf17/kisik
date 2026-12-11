export default function Stats() {
  return (
    <div>
      <h1 className="text-xl font-bold">Статистика</h1>
      <div className="mt-6 rounded-2xl border border-line bg-card p-6 text-center">
        <div className="text-4xl">📊</div>
        <p className="mt-3 font-semibold">Счёт «кто сколько сделал» — этап M6</p>
        <p className="mt-1 text-sm text-ink2">
          Выполнено каждым за неделю и месяц, доля дел вовремя и лента последних
          событий — без ссор, только цифры
        </p>
      </div>
      <p className="mt-4 text-center text-xs text-ink2">
        Пока заглушка · Кисик 🐱
      </p>
    </div>
  )
}
