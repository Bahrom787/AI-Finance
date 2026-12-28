# CLAUDE.md — Smart Finance

Постоянные инструкции для разработки проекта. **Обновляй этот файл при существенных архитектурных
изменениях** (новый сервис, новая библиотека эффектов, смена способа авторизации, новые команды).
Не удаляй существующие полезные инструкции — дополняй и уточняй их.

## 1. Что это за проект

Smart Finance — веб-приложение для личного бюджета: кошельки в UZS/USD/EUR/RUB с ручными курсами,
операции, категории, месячные бюджеты, цели, подписки и повторяющиеся операции, календарь платежей,
импорт CSV-выписок, экспорт отчётов, аналитика и ИИ-аналитика через OpenRouter.

Жёсткие продуктовые ограничения:

- **Никаких реальных денежных переводов и автоматических инвестиционных операций.**
- ИИ даёт **информационную аналитику**, не гарантирует результатов и не рекомендует конкретные
  финансовые продукты. Дисклеймер добавляется на сервере (`DISCLAIMER` в `backend/app/services/ai/service.py`)
  и хранится вместе с отчётом (поэтому попадает и в печать/экспорт); UI его просто рендерит.
- **Не имитировать ответы ИИ.** Без `OPENROUTER_API_KEY` эндпоинты `/api/ai/*` возвращают `503` с
  `code: "ai_not_configured"`, UI показывает `AINotConfigured`. Детерминированная статистика
  (`services/anomalies.py`) — это не ИИ и так и подписывается в интерфейсе.
- Демо-данные всегда помечены: `users.is_demo = true` → жёлтая плашка «Демо-режим» в шапке.

## 2. Структура

```
smart-finance/
├── backend/                  FastAPI + SQLAlchemy 2 + Alembic + PostgreSQL
│   ├── app/main.py           фабрика приложения, CSRF-middleware, security headers
│   ├── app/core/             config (pydantic-settings), security (Argon2id, JWT), rate_limit
│   ├── app/api/deps.py       сессия БД, текущий пользователь, get_owned() — проверка владельца
│   ├── app/api/routes/       auth, wallets, categories, transactions, planning (rates/budgets/goals),
│   │                         recurring (+calendar), analytics, data_io (CSV import/export), ai
│   ├── app/services/         бизнес-логика без HTTP: analytics, anomalies, currency, recurring,
│   │                         csv_import, demo, defaults, periods, ai/{openrouter,service}
│   ├── app/models/__init__.py все ORM-модели
│   ├── app/schemas/__init__.py все Pydantic-схемы (валидация входа — здесь)
│   ├── alembic/versions/     миграции (никогда не правь применённые — создавай новые)
│   └── tests/                test_unit.py (чистые функции), test_api.py (HTTP + реальный PostgreSQL)
├── frontend/                 Next.js 16 (App Router) + React 19 + Tailwind v4 + shadcn-паттерны
│   ├── src/app/(auth)/       login, register — публичные
│   ├── src/app/(app)/        все экраны приложения (за авторизацией), рендер только в браузере
│   ├── src/app/api/[...path]/route.ts   BFF-прокси на FastAPI (BACKEND_URL читается в рантайме)
│   ├── src/proxy.ts          оптимистичный редирект на /login без cookie (Next 16: proxy вместо middleware)
│   ├── src/components/ui/    примитивы (button, input, dialog, menu, card, misc, switch) на radix-ui
│   ├── src/components/       layout/, shared/, charts/, forms/, dashboard/, ai/, effects/, brand/
│   ├── src/hooks/use-api.ts  все TanStack Query-хуки + useFinanceMutation (инвалидация + toast)
│   ├── src/lib/              api-клиент, types, format, month, schemas (zod), auth
│   └── src/vendor/           сторонний код, адаптированный под проект (с лицензиями)
└── CLAUDE.md
```

## 3. Команды

```bash
# Backend (из backend/)
pip install -r requirements-dev.txt
alembic upgrade head                 # миграции
python -m app.seed                   # демо-аккаунт demo@smartfinance.app / DemoFinance2026
uvicorn app.main:app --reload --port 8000   # Swagger: http://localhost:8000/api/docs
pytest                               # нужен PostgreSQL; TEST_DATABASE_URL, по умолчанию smart_finance_test
ruff check . && ruff format --check . && mypy app

# Frontend (из frontend/)
npm ci
BACKEND_URL=http://localhost:8000 npm run dev    # http://localhost:3000
npm run lint && npm run typecheck && npm test     # eslint, tsc, vitest
npm run build && npm start                        # production-сервер
npm run test:e2e                                  # Playwright (нужны запущенные backend :8000 и frontend :3000;
                                                  # для повторных прогонов backend с RATE_LIMIT_DEMO_PER_HOUR=200)

# Всё вместе
docker compose up --build
```

### Развёртывание на Vercel

`vercel.json` (Vercel Services, бета): `frontend` публичный, `backend` приватный, доступен только через
binding `BACKEND_URL`. База — Neon (`DATABASE_URL`, `DATABASE_URL_UNPOOLED`; схема `postgres://` нормализуется в
`postgresql+psycopg://`, prepared statements отключены из-за пулера). Миграции — `AUTO_MIGRATE=true`
(`app/db/migrate.py`, advisory lock). Переменные проекта: `JWT_SECRET`, `ENVIRONMENT=production`,
`COOKIE_SECURE=true`, `AUTO_MIGRATE=true`, опционально `OPENROUTER_API_KEY`.

## 4. Архитектурные правила

- **Безопасность.** Сессия — JWT в `httpOnly`, `SameSite=Lax` cookie `sf_session`; каждый изменяющий
  запрос обязан иметь заголовок `X-Requested-With: smart-finance` (CSRF). Пароли — Argon2id.
  `token_version` у пользователя инвалидирует все сессии при смене пароля.
- **Каждый доступ к пользовательскому ресурсу — через `get_owned()` или фильтр `user_id`.**
  Чужой объект → 404, а не 403 (не раскрываем существование).
- Rate limiting: `limit_by_ip` (auth), `enforce` (ИИ — на пользователя, демо — на IP) **плюс лимиты, не зависящие
  от IP**: попытки входа на аккаунт и глобальный лимит демо-песочниц. IP клиента можно подделать (Next ставит
  `X-Forwarded-For`, только если его нет; прокси берёт правое значение) — никогда не полагайся только на per-IP.
  Хранилище in-process с LRU-ограничением; при нескольких инстансах заменить на Redis с тем же интерфейсом.
- CSRF-проверка пропускается только для чистого `Authorization: Bearer` **без** cookie сессии.
- Редирект после входа — только через `safeNextPath()` (парсинг URL, запрет `//`, управляющих символов).
- CSP задаётся в `next.config.ts`. Не добавляй внешние хосты в `img-src`/`connect-src` без необходимости.
- Текст от третьих лиц (описания операций из выписок) — потенциальная prompt-инъекция: он не должен попадать
  в промпты отчётов, а Markdown от ИИ рендерится без картинок и кликабельных ссылок.
- Секреты только в переменных окружения; `.env` не коммитится; шаблоны — `.env.example`.
- Деньги: `Numeric(18,2)` / `Decimal` на сервере, в JSON — числа (`Amount`-сериализатор). Сумма операции
  всегда положительна, направление — в `kind`. Валюта операции = валюта кошелька.
- Курсы: «сколько UZS за 1 единицу» (UZS — опорная). У курса есть история (`rate_history`, `valid_from`): операция
  пересчитывается по курсам на **свою дату** (`convert_on`), остатки кошельков и прогнозы — по сегодняшним (`convert`).
  Правка курса не меняет прошлые месяцы. Новая конвертация операции — всегда через `convert_on(..., txn.date)`.
  Курс, который никто не вводил на эту дату (`source` = `migrated` или `default`), приблизительный: `Rates.is_approximate`,
  в интерфейсе и CSV он помечается. Не показывай его как настоящий исторический курс.
- Миграция 0003 на базе с данными требует `MIGRATION_CONFIRMED=0003` после проверенной копии (`docs/MIGRATION_0003.md`).
- Переводы между своими кошельками — две операции с общим `transfer_id` (расход из одного, доход в другой). Они меняют
  остатки, но исключены из аналитики, бюджетов, аномалий, ИИ-категоризации и фильтра «без категории»; удаляются целиком,
  менять у части можно только описание и заметку.
- Повторяющиеся операции считаются от `start_date` (без дрейфа дат), проведение идемпотентно
  (`last_posted_date` + `SELECT … FOR UPDATE`).
- В ИИ-промпты для отчётов идут только агрегаты; описания операций — только для категоризации.
  Ответ модели всегда перепроверяется (владелец категории, совпадение `kind`, порог уверенности).
- Фронтенд: все данные — клиентские запросы через `/api`. Cache Components в Next отключены сознательно
  (экраны персональные). `(app)` рендерится только в браузере через `BrowserOnly` (`use(browser())`).
- Новые эндпоинты: схема в `schemas`, логика в `services`, тонкий роут, тест в `tests/test_api.py`.
- Новые экраны: страница в `src/app/(app)/<route>/page.tsx`, пункт в `components/layout/nav.ts`
  (он же попадает в Command Menu), хуки — в `hooks/use-api.ts`.

## 5. Дизайн-система

**Перед созданием страницы или компонента сначала проверь существующие примитивы и библиотеки
эффектов ниже — переиспользуй, а не дублируй.**

- Токены — `frontend/src/app/globals.css` (CSS-переменные, светлая и тёмная тема через `.dark`).
  - Лазурит `--lapis/--primary` (#2346a8 / #7d9cf5) — бренд; бирюза `--income`; гранат `--expense`;
    шафран `--warning`/`--saffron`. Фон — фарфор `#f4f6fa` / лазурная ночь `#0a1020`.
  - Цвета графиков `--chart-1..5` — **проверены валидатором dataviz** (CVD-различимость, контраст) для
    обеих тем. Не меняй порядок и значения без повторной проверки.
- Шрифты: Onest (интерфейс, `@fontsource-variable/onest`) и Unbounded (только крупные денежные суммы,
  класс `.figure`). Широкие цифры — единственный «громкий» элемент; остальное тихое.
- Радиусы по иерархии: карточки кошельков 20px, панели 14px, поля и кнопки 10px.
- Без CAPS-лейблов, без декоративных градиентов «для красоты», без стрелок в текстах ссылок.
- Состояния: `Skeleton`/`ListSkeleton`, `EmptyState` (с действием), `ErrorState` (с «Повторить»),
  toasts через `sonner` (текст тоста повторяет название действия).
- Графики: Recharts, обёртки в `components/charts/`. Одна ось Y, тултип `TooltipCard`, легенда
  `LegendItem`, таблица для скринридеров `SrTable`. Больше 7 сегментов → «Другое».
- Иконки: только Lucide; иконки категорий/целей — из белого списка `components/shared/icon.tsx`.
- Доступность: видимый фокус, `aria-*` у полей (`Field`), `prefers-reduced-motion` глобально гасит анимации.
- Адаптивность: проверять 320, 375, 768, 1024, 1440, 1920, 2560 px (`e2e/responsive.spec.ts` делает это автоматически).
- **Правило сеток (найдено тестами переполнения):** у любого `grid` с брейкпоинтами задавай базовую колонку и
  разрешай детям сжиматься: `grid grid-cols-1 *:min-w-0 lg:grid-cols-12`. Без этого горизонтальные ленты
  (кошельки), `truncate` и `whitespace-nowrap` раздвигают страницу на мобильных. Таблицы для скринридеров —
  внутри `div.sr-only` (у `<table>` нельзя ужать ширину). Денежные суммы форматируй только через
  `formatMoney` — он ставит неразрывный пробел перед «сум»/«₽».

## 6. Визуальные эффекты и сторонние репозитории

Общие правила для всех эффектов:

1. Только **ленивая загрузка** (`next/dynamic` с `ssr: false` или динамический `import()`), никогда в
   общем бандле.
2. Перед включением — `useEffectsLevel()` (`components/effects/effects-level.ts`): учитывает
   `prefers-reduced-motion`, поддержку WebGL, `saveData`, `deviceMemory`/`hardwareConcurrency`,
   ширину экрана и ручной переключатель в Настройках. Уровни: `full` → `lite` → `static`.
3. Анимации останавливаются, когда элемент вне экрана (IntersectionObserver) и когда вкладка скрыта.
4. При размонтировании освобождать GPU-ресурсы: `cancelAnimationFrame`, удаление текстур/программ,
   `WEBGL_lose_context`. Браузер держит ~16 WebGL-контекстов на страницу — не плодить канвасы.
5. Текст поверх эффекта всегда на подложке достаточного контраста. Эффект не должен мешать вводу.
6. Ни одна функция приложения не зависит от эффекта: у каждого есть статичный fallback.

### 6.1 ShaderGradient — https://github.com/ruucm/shadergradient

- Пакет: `@shadergradient/react` (MIT). Пиры: `three`, `@react-three/fiber` (v9 для React 19),
  `three-stdlib`, `camera-controls`; dev: `@types/three`.
- **`three` закреплён на `0.186.0` (и `@types/three@0.186`)** — проверено: в 0.187 удалён шейдерный чанк
  `cube_uv_reflection_fragment`, и ShaderGradient падает с `Can not resolve #include`. Не обновлять three, пока
  ShaderGradient не выпустит совместимую версию; после обновления проверить страницу входа в браузере.
- Параметр `distance` (камера) у `ShaderBackdrop`: для широких низких контейнеров ставь ~1.8, иначе плоскость
  не покрывает канвас и видна диагональная граница.
- Обёртка: `components/effects/shader-backdrop.tsx` (динамический импорт). Палитра — из токенов бренда
  (лазурит / бирюза / шафран), `grain="off"`, низкий `uSpeed`, `pixelDensity` ≤ 1, `lazyLoad`.
- Где используется: фон панели на страницах входа/регистрации; мягкий акцент в hero-карточке
  дашборда (только уровень `full`). Уровень `static` → CSS-градиент тех же цветов.

### 6.2 Liquid Glass JS — https://github.com/dashersw/liquid-glass-js

- **В npm не опубликован.** Пакет `liquid-glass-js` в npm — *другой проект* (автор eamonliu).
  Не устанавливать его под видом этого репозитория.
- Интеграция: адаптированная копия `container.js` + `button.js` в `src/vendor/liquid-glass/` с
  сохранённым MIT-уведомлением (Copyright (c) 2025 Armagan Amcalar). Патчи помечены
  `// [smart-finance patch]`: ES-экспорт, `html2canvas` через импорт (npm `html2canvas@1.4.1`, MIT),
  сохранение обработчика scroll для снятия, отключённые `console.log`, метод `destroy()`.
- Ограничения библиотеки (проверено по исходникам): преломляет **один статичный снимок страницы**
  (html2canvas от `document.body`), снимок не обновляется сам, нет штатного `destroy()`, рендер на
  событие scroll. Поэтому применять **только поверх статичного контента** (экран входа), а не для
  навигации, модалок и выпадающих меню, где содержимое под стеклом меняется. Для них — CSS-стекло
  (`.glass`, `backdrop-filter`) из дизайн-системы.
- React-обёртка: `components/effects/liquid-glass.tsx` (создание в `useEffect`, `destroy` при размонтировании,
  пересъёмка снимка при resize/смене темы). Дети рендерятся через портал — это настоящие DOM-узлы
  (клавиатура и скринридеры работают); `Button` библиотеки (div с onClick) не используем — он недоступен с клавиатуры.
- Проверенные подводные камни: (1) html2canvas 1.4.1 не понимает `oklab/oklch/color-mix`, которые генерирует
  Tailwind v4 → снимок падает. Решение — `components/effects/snapshot-sanitizer.ts` (через патч `onclone`
  переписывает цвета клона в rgba). (2) Канвас библиотеки имеет `z-index:-1` — контейнеру нужен
  `isolation: isolate` (класс `.sf-liquid-glass` в `vendor/liquid-glass/glass.css`), иначе стекло уходит под карточку.
  (3) WebGL-канвасы помечай `data-glass-ignore`, чтобы html2canvas их пропускал.
- Обновление вендорной копии: `git clone https://github.com/dashersw/liquid-glass-js /tmp/lg && npm run vendor:liquid-glass -- /tmp/lg`
  (скрипт падает, если какой-то патч больше не применяется — тогда разберись вручную).

### 6.3 Liquid Logo — https://github.com/collidingScopes/liquid-logo

- Это статическое веб-приложение, не npm-пакет. Используется **порт фрагментного шейдера**
  (MIT, Copyright (c) 2025 Alan Ang; в README автор благодарит XorDev за шейдер «Plasma»).
- Реализация: `components/brand/liquid-logo.tsx` + `components/brand/liquid-logo-shader.ts`.
  Текстура — наш логотип (восьмиконечная звезда из `components/brand/logo-mark.tsx`), растеризованный в canvas.
  Форма логотипа не меняется: эффект рисуется только внутри альфа-маски. Цвета приведены к бренду.
- Где: крупный знак на экране входа, экран загрузки приложения (WebGL включается, только если загрузка
  дольше 400 мс), логотип в сайдбаре (анимируется только при наведении). Без WebGL / уровень `static` →
  статичный SVG; уровень `lite` → один кадр без анимации.
- Обновление шейдера: `npm run vendor:liquid-logo -- /path/to/liquid-logo-checkout`.

### 6.4 Ruflo — https://github.com/ruvnet/ruflo (инструмент разработки, не зависимость приложения)

- npm `ruflo` (MIT, Node ≥ 20), ранее Claude Flow. Документированные команды:
  `npx ruflo@latest init`, `npx ruflo@latest init wizard`,
  MCP: `claude mcp add claude-flow -- npx ruflo@latest mcp start`,
  плагины Claude Code: `/plugin marketplace add ruvnet/ruflo`, `/plugin install ruflo-core@ruflo`.
- **`init` не запускался автоматически**: он ставит хуки, регистрирует MCP-сервер и пишет в `.claude/`,
  `.claude-flow/` и `CLAUDE.md`. Запускать только вручную, после ревью, и сделать резервную копию
  этого файла (init может его перезаписать).
- Совместимая альтернатива, которая уже настроена: роли агентов как подагенты Claude Code в
  `.claude/agents/*.md` (architect, frontend, ui-ux, backend, database, performance, security, qa,
  code-review, docs) с ограниченными инструментами; `.claude/settings.json` запрещает читать `.env`.
- Агентам не давать доступ к секретам, персональным данным и системным файлам.

## 7. Производительность

Замеры (production build, `next start`): начальная загрузка `/dashboard` ≈ 420 КБ gzip, из них Recharts ≈ 120 КБ.
three/R3F (≈ 1,1 МБ raw), html2canvas + liquid glass (≈ 230 КБ raw), react-markdown и стек форм
(react-hook-form + zod) в начальный бандл **не входят** — грузятся при первом использовании.
Автоопределение уровня эффектов: ≤ 4 ядер **или** ≤ 4 ГБ памяти **или** экран < 768 px → `lite`; оба слабых → `static`.


- Тяжёлое (three/R3F, html2canvas, шейдеры) — только динамический импорт и только на нужных экранах.
- Цель — стабильные 60 FPS; при падении — понижать уровень эффектов, а не функциональность.
- `useMemo` для карт `id → объект`, `placeholderData` при пагинации, широкая инвалидация после мутаций
  (данные взаимосвязаны) вместо ручного трекинга зависимостей.
- Перед сдачей: `npm run build` и проверка размера чанков; никаких WebGL-канвасов вне видимой области.

## 8. Независимая проверка

Security/code-review агент (только чтение) проверил проект: IDOR-уязвимостей не найдено; найденные проблемы
(подмена IP для rate limit, обход CSRF при `Authorization: Basic`, утечка текста операций в промпты, картинки в
Markdown, open redirect через `/\t/` и `/../..//`, CPU-нагрузка от правил с датой «год 1», гонка при ручной оплате,
порча CSV-экспорта, удаление общего демо-аккаунта, экранирование `\` в поиске, догон пропущенных платежей после
паузы, 500 на некорректных датах, 200 вместо 503 у категоризации без ключа, переиспользование потерянного
WebGL-контекста логотипа) исправлены и закрыты регрессионными тестами. Миграция `0002` добавляет уникальный
индекс `(recurring_id, date)`.

## 9. Проверка перед завершением работы

Запусти и **фактически проверь** (не заявляй успех без запуска): `pytest`, `ruff`, `mypy`, `npm run lint`,
`npm run typecheck`, `npm test`, `npm run build`, Playwright E2E, консоль браузера, ширины из раздела 5.
