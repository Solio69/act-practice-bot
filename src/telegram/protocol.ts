export const BOT_API_BASE_URL = "https://api.telegram.org/bot";

export const START_COMMAND = "/start";
export const HELP_COMMAND = "/help";
export const RESET_COMMAND = "/reset";
export const PRIVATE_CHAT_TYPE = "private";
export const MESSAGE_UPDATE_TYPE = "message";
export const CALLBACK_QUERY_UPDATE_TYPE = "callback_query";
export const WEBHOOK_SECRET_HEADER = "x-telegram-bot-api-secret-token";
export const BOLD_TEXT_ENTITY = "bold";

export const BOT_API_METHOD = {
  ANSWER_CALLBACK_QUERY: "answerCallbackQuery",
  EDIT_MESSAGE_TEXT: "editMessageText",
  GET_ME: "getMe",
  GET_WEBHOOK_INFO: "getWebhookInfo",
  SEND_MESSAGE: "sendMessage",
  SEND_PHOTO: "sendPhoto",
  SET_MY_COMMANDS: "setMyCommands",
  SET_WEBHOOK: "setWebhook",
} as const;

export type BotApiMethod = (typeof BOT_API_METHOD)[keyof typeof BOT_API_METHOD];

export const BOT_API_PHOTO_FIELD = {
  CHAT_ID: "chat_id",
  PHOTO: "photo",
  CAPTION: "caption",
  SHOW_CAPTION_ABOVE_MEDIA: "show_caption_above_media",
  REPLY_MARKUP: "reply_markup",
} as const;

export const BOT_API_CARD_PHOTO_NAME = "card.png";
export const BOT_API_PHOTO_CAPTION_ABOVE_MEDIA = "true";

export const TELEGRAM_ENV = {
  BOT_TOKEN: "TELEGRAM_BOT_TOKEN",
  OWNER_ID: "TELEGRAM_OWNER_ID",
  WEBHOOK_SECRET: "TELEGRAM_WEBHOOK_SECRET",
} as const;
