export const testBotToken = "12345:test_token";
export const testWebhookSecret = "test-webhook-secret";
export const webhookPath = "/telegram/webhook";
export const secretHeader = "x-telegram-bot-api-secret-token";

export const expectedBotApiMethod = {
  GET_ME: "getMe",
  GET_WEBHOOK_INFO: "getWebhookInfo",
  SET_MY_COMMANDS: "setMyCommands",
  SET_WEBHOOK: "setWebhook",
} as const;
export const jsonHeaders = { "content-type": "application/json" };
