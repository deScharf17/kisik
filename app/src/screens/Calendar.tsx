export default function Calendar() {
  return (
    <div>
      <h1 className="text-xl font-bold">Календарь</h1>
      <div className="mt-6 rounded-2xl border border-line bg-card p-6 text-center">
        <div className="text-4xl">📅</div>
        <p className="mt-3 font-semibold">Месячный план — этап M5</p>
        <p className="mt-1 text-sm text-ink2">
          Месяц с делами по дням, быстрое добавление и просмотр повторяющихся
          задач («кормить кота» 🐈)
        </p>
      </div>
      <p className="mt-4 text-center text-xs text-ink2">
        Пока заглушка · Кисик 🐱
      </p>
    </div>
  )
}
