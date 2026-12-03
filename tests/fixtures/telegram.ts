export const testBotToken = "12345:test_token";
const botApiBaseUrl = "https://api.telegram.org/bot";
export const testBotApiUrl = `${botApiBaseUrl}${testBotToken}/`;
export const testWebhookSecret = "test-webhook-secret";
export const webhookPath = "/telegram/webhook";
export const secretHeader = "x-telegram-bot-api-secret-token";

export const expectedBotApiMethod = {
  EDIT_MESSAGE_TEXT: "editMessageText",
  GET_ME: "getMe",
  GET_WEBHOOK_INFO: "getWebhookInfo",
  SEND_MESSAGE: "sendMessage",
  SET_MY_COMMANDS: "setMyCommands",
  SET_WEBHOOK: "setWebhook",
} as const;
export const jsonHeaders = { "content-type": "application/json" };
