# Структура проекта ACT-бота

`src/` содержит код бота. `supabase/` содержит конфигурацию окружения,
миграции и вход в Edge Function. Тесты лежат в `tests/`.

## Целевое дерево

```text
act-practice-bot/
├── src/
│   ├── telegram/
│   │   ├── updates.ts            # Разбор команд и нажатий
│   │   ├── api.ts                # Вызовы Telegram Bot API
│   │   ├── bot-api-url.ts        # URL методов Telegram Bot API
│   │   ├── bot-api-response.ts   # Проверка ответа Telegram Bot API
│   │   ├── protocol.ts          # Общий контракт Telegram для скрипта и функции
│   │   ├── constants.ts         # Локальные константы обработчика и адаптера
│   │   └── webhook.ts            # Проверка секрета и входящего события
│   ├── services/
│   │   ├── handle-update.ts       # Выбор сценария по событию
│   │   ├── menu.ts               # Главное меню и справка
│   │   ├── cards.ts              # Выдача и просмотр карты
│   │   ├── favorites.ts
│   │   └── reset.ts
│   ├── lib/
│   │   ├── http.ts                # HTTP-методы, статусы и заголовки JSON
│   │   ├── validation.ts          # Проверки входных данных
│   │   └── supabase/
│   │       ├── admin.ts          # Типизированный серверный клиент
│   │       ├── constants.ts     # Настройки клиента и имена RPC и переменных
│   │       ├── database.types.ts  # Типы из схемы PostgreSQL
│   │       └── queries/
│   │           ├── catalog.ts    # Колоды и карты
│   │           ├── progress.ts   # Остаток, активная карта и RPC
│   │           └── favorites.ts
│   └── types/
│       └── bot.ts                # Общие типы команд и действий
├── supabase/
│   ├── config.toml
│   ├── migrations/               # Таблицы, ограничения и SQL-функции
│   ├── seed.sql                  # Синтетические данные для локальной базы
│   └── functions/
│       └── telegram-webhook/
│           ├── index.ts          # Подключение зависимостей и обработчика из src/
│           ├── deno.json
│           └── deno.lock
├── tests/
│   ├── unit/
│   ├── integration/
│   └── fixtures/
├── docs/
│   ├── code-style.md
│   └── project-structure.md
├── .agents/
├── .specify/
├── specs/                        # Локальные спеки
├── scripts/
│   ├── dev-telegram.constants.ts  # Настройки, сообщения и аргументы CLI
│   └── dev-telegram.ts            # Запуск локального бота и HTTPS-туннеля
├── deno.json
├── package.json
└── package-lock.json
```

## Связь между каталогами

- `index.ts` подключает окружение, клиент Supabase и Telegram Bot API.
  `src/telegram/webhook.ts` проверяет секрет и обрабатывает технический
  `/start`. Сценарии приложения будут вызываться из этого обработчика.
- Сценарии в `src/services/` определяют поведение бота. Запросы к Supabase
  находятся в `src/lib/supabase/queries/`. Составные изменения состояния
  выполняются через SQL-функции из миграций.
- Серверный клиент использует `createClient<Database>()` и ключ из
  окружения. Доступ к данным и колодам проверяется по Telegram ID.
  После первой миграции генерируем `database.types.ts` из локальной базы
  командой `npm exec -- supabase gen types typescript --local`.
- Юнит-тесты лежат в `tests/unit/` и запускаются через `npm test`.
  Интеграционные тесты в `tests/integration/` проверяют реальные запросы
  и транзакции на локальном Supabase. Входные и ожидаемые данные тестов
  хранятся в `tests/fixtures/`. Deno форматирует и проверяет линтом скрипты,
  исходники функции и тесты. Проверка типов охватывает те же каталоги.
- DEV-скрипт и код Edge Function написаны на TypeScript. `npm run dev:telegram`
  вызывает установленный локально Deno. Скрипт и Edge Function используют
  одни определения HTTP и Telegram из `src/`.

Папки подготовлены для работы. Файлы сценариев появляются по мере реализации.
Первая миграция каркаса добавляет SQL-проверку подключения. `seed.sql` и типы
таблиц появятся вместе с данными приложения.

## Локальный запуск DEV-бота

В корне проекта один раз выполни `npm ci` на Node.js 20.12 или новее и
добавь токен `@act_practice_dev_bot` в `.env`. Если `cloudflared` отсутствует
в `PATH`, укажи путь до установленного файла в `CLOUDFLARED_BIN`.
Перед запуском открой Docker Desktop.

В VS Code открой папку `act-practice-bot` с расширением `Deno` от Denoland.
Настройки проекта указывают на Deno из `npm ci` для Windows и конфигурацию,
которую использует `npm run typecheck`. Если расширение запросит разрешение
запустить `node_modules/deno/deno.exe`, выбери `Allow`.

```bash
npm run dev:telegram
```

Эту же команду можно запустить кнопкой рядом с `dev:telegram` в списке npm
scripts. Скрипт запускает Supabase, применяет локальные миграции, обслуживает
Edge Function и подключает туннель к DEV-боту. Туннель открывает только
`POST /telegram/webhook`. Секрет вебхука сохраняется в локальном `.env`.
Регистрация нового адреса туннеля может занять несколько минут.

После сообщения о готовности отправь `/start` в личном чате с DEV-ботом.
Ответ `ACT DEV подключён. PostgreSQL отвечает.` подтверждает доставку до
локальной функции и запрос к базе. Studio доступна на `127.0.0.1:55323`.
`Ctrl+C` закрывает туннель и локальный прокси. Контейнеры Supabase могут
продолжать работать. Чтобы остановить весь локальный Supabase, используй
`npm run supabase:stop`.
