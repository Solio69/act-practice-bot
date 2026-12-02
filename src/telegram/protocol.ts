export const BOT_API_BASE_URL = "https://api.telegram.org/bot";

export const START_COMMAND = "/start";
export const PRIVATE_CHAT_TYPE = "private";
export const MESSAGE_UPDATE_TYPE = "message";
export const WEBHOOK_SECRET_HEADER = "x-telegram-bot-api-secret-token";

export const BOT_API_METHOD = {
  GET_ME: "getMe",
  GET_WEBHOOK_INFO: "getWebhookInfo",
  SEND_MESSAGE: "sendMessage",
  SET_WEBHOOK: "setWebhook",
} as const;

export type BotApiMethod = (typeof BOT_API_METHOD)[keyof typeof BOT_API_METHOD];

export const TELEGRAM_ENV = {
  BOT_TOKEN: "TELEGRAM_BOT_TOKEN",
  WEBHOOK_SECRET: "TELEGRAM_WEBHOOK_SECRET",
} as const;
