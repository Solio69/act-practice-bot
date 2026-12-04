import { TELEGRAM_CHILD_ENV_KEYS } from "./dev-telegram.constants.ts";

const EMPTY_ENV_VALUE = "";
export const NO_PROXY_ENV = "NO_PROXY";

export const SUPABASE_STATUS_ARGS = ["status", "--output", "json"];
export const SUPABASE_STATUS_TIMEOUT_MS = 15_000;
export const SUPABASE_STATUS_STDIO = {
  stdout: "piped",
  stderr: "null",
} as const;
export const SUPABASE_STATUS_ENV = Object.fromEntries(
  TELEGRAM_CHILD_ENV_KEYS.map((name) => [name, EMPTY_ENV_VALUE]),
);
export const WINDOWS_DENO_OS = "windows";
export const LOCAL_SUPABASE_STATUS_FIELDS = {
  API_URL: "API_URL",
  SERVICE_ROLE_KEY: "SERVICE_ROLE_KEY",
} as const;
export const INVALID_LOCAL_SUPABASE_STATUS =
  "Не удалось получить параметры локального Supabase. Проверь, что он запущен.";
