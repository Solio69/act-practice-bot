import { RESET_COMMAND } from "./protocol.ts";

export const EMPTY_STRING = "";
export const COMMAND_SEPARATOR_PATTERN = /\s/u;
export const DECIMAL_USER_ID_PATTERN = /^[1-9]\d*$/u;
export const BOT_API_ACTION_TIMEOUT_MS = 5_000;
export const BOT_API_MESSAGE_NOT_MODIFIED_PREFIX =
  "Bad Request: message is not modified";

export const TELEGRAM_COPY = {
  drawUnavailable: "Выдача карт пока недоступна.",
  staleReset:
    `Этот запрос на сброс устарел. Отправьте ${RESET_COMMAND} ещё раз.`,
  requestRejected: "Telegram Bot API rejected the request",
  missingEnvironmentVariable: (name: string) =>
    `Missing environment variable ${name}`,
} as const;
