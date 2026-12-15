import Link from "next/link";

export default function NotFound() {
  return (
    <main className="girih grid min-h-dvh place-items-center px-6">
      <div className="max-w-md rounded-[18px] border bg-card p-8 text-center">
        <p className="figure text-5xl text-primary">404</p>
        <h1 className="mt-4 text-xl font-semibold">Страница не найдена</h1>
        <p className="mt-2 text-sm text-muted-foreground">Возможно, ссылка устарела. Вернитесь к обзору финансов.</p>
        <Link href="/dashboard" className="mt-6 inline-flex h-10 items-center rounded-[10px] bg-primary px-4 text-sm font-medium text-primary-foreground">
          К обзору
        </Link>
      </div>
    </main>
  );
}
