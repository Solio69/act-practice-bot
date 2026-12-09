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
  EDIT_MESSAGE_MEDIA: "editMessageMedia",
  EDIT_MESSAGE_REPLY_MARKUP: "editMessageReplyMarkup",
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
  MEDIA: "media",
  MESSAGE_ID: "message_id",
  PHOTO: "photo",
  REPLY_MARKUP: "reply_markup",
} as const;

export const BOT_API_CARD_PHOTO_NAME = "card.png";
export const BOT_API_PHOTO_MEDIA = {
  type: "photo",
  media: `attach://${BOT_API_PHOTO_FIELD.PHOTO}`,
} as const;

export const TELEGRAM_ENV = {
  BOT_TOKEN: "TELEGRAM_BOT_TOKEN",
  WEBHOOK_SECRET: "TELEGRAM_WEBHOOK_SECRET",
} as const;
