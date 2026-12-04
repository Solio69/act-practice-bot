import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { CONTENT_TYPE_HEADER } from "../src/lib/http.ts";
import { MILLISECONDS_PER_SECOND } from "../src/lib/time.constants.ts";
import {
  type BotApiMethod,
  HELP_COMMAND,
  RESET_COMMAND,
  START_COMMAND,
  TELEGRAM_ENV,
  WEBHOOK_SECRET_HEADER,
} from "../src/telegram/protocol.ts";

const { BOT_TOKEN, WEBHOOK_SECRET } = TELEGRAM_ENV;
const PROJECT_RELATIVE_PATH = "../";
const ENV_FILENAME = ".env";
const NPM_DEPENDENCIES_DIRECTORY = "node_modules";
const SUPABASE_BINARY_SUBDIRECTORY = "bin";
const WEBHOOK_SECRET_ENV_FLAGS = "gm";

export const PROJECT_DIR = fileURLToPath(
  new URL(PROJECT_RELATIVE_PATH, import.meta.url),
);
export const ENV_FILE = resolve(PROJECT_DIR, ENV_FILENAME);
export const DEV_BOT_USERNAME = "act_practice_dev_bot";
const LEGACY_TELEGRAM_OWNER_ID_ENV = "TELEGRAM_OWNER_ID";
export const TELEGRAM_CHILD_ENV_KEYS = [
  BOT_TOKEN,
  WEBHOOK_SECRET,
  LEGACY_TELEGRAM_OWNER_ID_ENV,
] as const;
export const CLOUDFLARED_COMMAND = "cloudflared";
export const CLOUDFLARED_BIN_ENV = "CLOUDFLARED_BIN";
export const PROXY_HOST = "127.0.0.1";
export const PROXY_PORT = 55330;
const PROXY_URL = `http://${PROXY_HOST}:${PROXY_PORT}`;
export const MAX_UPDATE_BYTES = 1024 * 1024;
export const WEBHOOK_PATH = "/telegram/webhook";
export const PROXY_WEBHOOK_URL = `${PROXY_URL}${WEBHOOK_PATH}`;
export const EDGE_URL = "http://127.0.0.1:55321/functions/v1/telegram-webhook";
export const FORWARDED_WEBHOOK_HEADERS = [
  CONTENT_TYPE_HEADER,
  WEBHOOK_SECRET_HEADER,
];
export const EMPTY_WEBHOOK_UPDATE = "{}";
export const STARTUP_TIMEOUT_MS = 90_000;
export const PUBLIC_TIMEOUT_MS = 300_000;
export const REQUEST_TIMEOUT_MS = 10_000;
export const LOCAL_PROBE_INTERVAL_MS = 800;
export const PUBLIC_PROBE_INTERVAL_MS = 2_000;
export const SHUTDOWN_GRACE_PERIOD_MS = 2_000;
export const TUNNEL_LOG_TAIL_LENGTH = 8_192;
export const WEBHOOK_SECRET_BYTES = 32;
const WEBHOOK_SECRET_MAX_LENGTH = 256;
export const WEBHOOK_SECRET_PATTERN = new RegExp(
  `^[A-Za-z0-9_-]{1,${WEBHOOK_SECRET_MAX_LENGTH}}$`,
);
export const WEBHOOK_SECRET_ENV_LINE = new RegExp(
  String
    .raw`^[ \t]*(?:export[ \t]+)?${WEBHOOK_SECRET}[ \t]*=[^\r\n]*$`,
  WEBHOOK_SECRET_ENV_FLAGS,
);
export const DNS_ERROR_CODES = ["ENOTFOUND", "EAI_AGAIN"];
export const INTERACTIVE_SHUTDOWN_SIGNALS: readonly NodeJS.Signals[] = [
  "SIGINT",
  "SIGBREAK",
];
export const SHUTDOWN_SIGNALS = [
  ...INTERACTIVE_SHUTDOWN_SIGNALS,
  "SIGTERM",
] as const;
export const TUNNEL_URL_PATTERN =
  /\|[ \t]+(https:\/\/[a-z0-9-]+\.trycloudflare\.com)[ \t]+\|/u;
export const TUNNEL_PROVISIONING_STATUS_PATTERN =
  /quick tunnel provisioning failed with status (\d{3})\b/iu;
export const TUNNEL_PROVISIONING_NETWORK_PATTERN =
  /failed to request quick tunnel/iu;
export const TUNNEL_PROVISIONING_RESPONSE_PATTERN =
  /failed to (?:read quick-tunnel response|unmarshal quick tunnel|parse quick tunnel id)/iu;
export const LAST_SERVER_ERROR_STATUS = 599;
export const TUNNEL_RETRY_DELAYS_MS = [15_000, 30_000] as const;
export const TUNNEL_LOG_MESSAGES = [
  [/Requesting new quick Tunnel/iu, "Cloudflare запрашивает адрес туннеля."],
  [/Registered tunnel connection/iu, "Cloudflare подключил туннель."],
  [
    /failed to initialize DNS|lookup .* (?:no such host|i\/o timeout)/iu,
    "cloudflared сообщил об ошибке DNS.",
  ],
  [
    /failed to (?:dial|connect)|connection (?:refused|reset)|i\/o timeout|deadline exceeded/iu,
    "cloudflared сообщил об ошибке соединения.",
  ],
  [
    /failed to request quick tunnel|HTTP status|error serving tunnel/iu,
    "cloudflared сообщил об ошибке запроса к Cloudflare.",
  ],
] as const;

const SUPABASE = "supabase";
export const WINDOWS_SUPABASE_BINARY = `${SUPABASE}.exe`;
export const SUPABASE_BINARY = SUPABASE;
export const SUPABASE_BIN_DIRECTORY = resolve(
  PROJECT_DIR,
  NPM_DEPENDENCIES_DIRECTORY,
  SUPABASE,
  SUPABASE_BINARY_SUBDIRECTORY,
);
const START_SUPABASE_ARGS = ["start", "--exclude", "logflare,vector"];
const APPLY_MIGRATIONS_ARGS = ["migration", "up", "--local"];
export const SUPABASE_START_STEPS = [
  ["Supabase", START_SUPABASE_ARGS],
  ["Миграции Supabase", APPLY_MIGRATIONS_ARGS],
] as const;
export const EDGE_RUNTIME_NAME = "Supabase Edge Runtime";
export const EDGE_RUNTIME_ARGS = ["functions", "serve", "--env-file", ENV_FILE];
export const TUNNEL_ARGS = [
  "tunnel",
  "--protocol",
  "http2",
  "--url",
  PROXY_URL,
];

export const EMPTY_STRING = "";
export const EMPTY_API_PAYLOAD = {};
const COMMAND_PREFIX_LENGTH = 1;
const PRIVATE_CHAT_COMMAND_SCOPE = "all_private_chats";
const MENU_COMMAND_DESCRIPTIONS = {
  [START_COMMAND]: "Главное меню",
  [HELP_COMMAND]: "Что такое ACT",
  [RESET_COMMAND]: "Сбросить прогресс",
};
export const DEV_COMMAND_MENU = {
  commands: Object.entries(MENU_COMMAND_DESCRIPTIONS).map((
    [command, description],
  ) => ({ command: command.slice(COMMAND_PREFIX_LENGTH), description })),
  scope: { type: PRIVATE_CHAT_COMMAND_SCOPE },
};
export const UTF8 = "utf8";
export const BASE64URL = "base64url";
export const BOT_TOKEN_PATTERN = /^\d+:[A-Za-z0-9_-]+$/;
export const FORCE_STOP_SIGNAL = "SIGKILL";
export const STDIO = ["ignore", "pipe", "pipe"] as const;
export const SUCCESS_EXIT_CODE = 0;
export const FAILURE_EXIT_CODE = 1;

export const DEV_TERMINAL_ENV = {
  NO_COLOR: "NO_COLOR",
  NODE_DISABLE_COLORS: "NODE_DISABLE_COLORS",
  TERM: "TERM",
} as const;
export const DEV_TERMINAL_STYLE = {
  BOLD_GREEN: "\x1b[1;32m",
  RESET: "\x1b[0m",
  DUMB_TERM: "dumb",
} as const;
export const DEV_START_TIMING_LOG_PREFIX = `DEV ${START_COMMAND}`;
export const PROCESS_EVENT = {
  abort: "abort",
  close: "close",
  data: "data",
  error: "error",
};
export const ABORT_LISTENER_OPTIONS = { once: true };
export const UNREFERENCED_DELAY_OPTIONS = { ref: false };
export const REQUEST_ITERATOR_OPTIONS = { destroyOnReturn: false };

export const QUICK_TUNNEL_COPY = {
  rateLimited: (status: number) =>
    `Cloudflare ограничил выдачу временного адреса (HTTP ${status}).`,
  rejected: (status: number) =>
    `Cloudflare отклонил запрос временного адреса (HTTP ${status}).`,
  networkFailed: "Не удалось соединиться с сервисом выдачи адресов Cloudflare.",
  responseInvalid:
    "Cloudflare вернул некорректный ответ при выдаче временного адреса.",
  retry: (milliseconds: number) =>
    `Повторный запрос адреса через ${
      milliseconds / MILLISECONDS_PER_SECOND
    } сек.`,
};

export const DEV_RUNNER_COPY = {
  apiRejected: (method: BotApiMethod) =>
    `Telegram Bot API не подтвердил ${method}. Проверь токен и соединение.`,
  wrongBot: `В ${ENV_FILENAME} нужен токен бота @${DEV_BOT_USERNAME}.`,
  webhookRejected: "Telegram не подтвердил установку вебхука.",
  differentWebhook: "Telegram вернул другой адрес после установки DEV-вебхука.",
  commandsRejected: "Telegram не подтвердил настройку меню команд.",
  missingToken: `Заполни ${BOT_TOKEN} в ${ENV_FILENAME}.`,
  invalidSecret:
    `Проверь ${WEBHOOK_SECRET} в ${ENV_FILENAME}. Допустимы от 1 до ${WEBHOOK_SECRET_MAX_LENGTH} латинских букв, цифр, дефисов и подчёркиваний.`,
  processStartFailed: (name: string) => `Не удалось запустить ${name}.`,
  processExited: (name: string, code: number | null) =>
    `${name} завершился${code === null ? EMPTY_STRING : ` с кодом ${code}`}.`,
  proxyPortUnavailable:
    `Не удалось открыть порт ${PROXY_PORT} для DEV-вебхука.`,
  waitingForDns: "Адрес туннеля ещё не появился в DNS. Жду доступности HTTPS.",
  waitingForHttps: "Внешний HTTPS-маршрут ещё не готов. Продолжаю проверку.",
  lastStatus: (status: number) => ` Последний HTTP-статус ${status}.`,
  noResponse: " HTTP-ответ не получен.",
  missingTunnelUrl:
    "Cloudflare Quick Tunnel не выдал HTTPS-адрес. Проверь cloudflared и соединение.",
  startingSupabase: "Запускаю локальный Supabase и применяю миграции.",
  startingEdge: "Запускаю Edge Function и проверяю вебхук.",
  edgeUnavailable: "Edge Function не ответила на проверочный запрос.",
  edgeSecretRejected: `Edge Function не приняла секрет из ${ENV_FILENAME}.`,
  proxyUnavailable: "Локальный прокси не передал запрос вебхуку.",
  openingTunnel: "Открываю Cloudflare Quick Tunnel.",
  checkingPublicRoute:
    "Cloudflare выдал адрес. Проверяю внешний маршрут вебхука.",
  publicRouteUnavailable: "Вебхук недоступен через Cloudflare Quick Tunnel.",
  ready:
    `🚀 Бот @${DEV_BOT_USERNAME} готов. Отправь ему ${START_COMMAND} в Telegram.`,
  catalogEmpty: "⚠️ Карты ещё не загружены",
  catalogUnavailable: "⚠️ Не удалось проверить каталог карт",
  startupDuration: (milliseconds: number) =>
    `DEV запуск до готовности ${milliseconds} мс`,
  startFailed: "Ошибка локального запуска DEV-бота.",
};
