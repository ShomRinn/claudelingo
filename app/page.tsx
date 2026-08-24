export default function Home() {
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl bg-surface p-10 shadow-sm">
        <p className="text-sm font-medium tracking-wide text-accent uppercase">
          Lietuvių treniruoklis
        </p>
        <h1 className="mt-2 font-heading text-3xl font-semibold">
          Labas! Скоро здесь будет твоя программа
        </h1>
        <p className="mt-4 text-foreground/70">
          Каркас приложения готов: шрифты Bitter и Inter, палитра и структура
          проекта на месте. Следующий шаг — загрузка учебника.
        </p>
        <div className="mt-6 flex gap-2" aria-hidden>
          <span className="h-2 w-10 rounded-full bg-accent" />
          <span className="h-2 w-10 rounded-full bg-success" />
          <span className="h-2 w-10 rounded-full bg-danger" />
        </div>
      </div>
    </main>
  );
}
