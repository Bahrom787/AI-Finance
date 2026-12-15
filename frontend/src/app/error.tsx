"use client";

export default function GlobalSegmentError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="grid min-h-[60dvh] place-items-center px-6" role="alert">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold">Экран не загрузился</h1>
        <p className="mt-2 text-sm text-muted-foreground">Произошла непредвиденная ошибка интерфейса. Данные не потеряны.</p>
        {error.digest && <p className="mt-1 text-xs text-muted-foreground">Код: {error.digest}</p>}
        <button onClick={reset} className="mt-6 inline-flex h-10 items-center rounded-[10px] bg-primary px-4 text-sm font-medium text-primary-foreground">
          Попробовать снова
        </button>
      </div>
    </main>
  );
}
