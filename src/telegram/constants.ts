export const EMPTY_STRING = "";
export const COMMAND_SEPARATOR_PATTERN = /\s/u;
export const DECIMAL_USER_ID_PATTERN = /^[1-9]\d*$/u;
export const BOT_API_ACTION_TIMEOUT_MS = 5_000;

export const TELEGRAM_COPY = {
  drawUnavailable: "Выдача карт пока недоступна.",
  requestRejected: "Telegram Bot API rejected the request",
  missingEnvironmentVariable: (name: string) =>
    `Missing environment variable ${name}`,
} as const;
