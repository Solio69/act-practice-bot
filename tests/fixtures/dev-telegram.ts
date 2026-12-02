import { HTTP_METHOD } from "../../src/lib/http.ts";
import {
  expectedBotApiMethod,
  jsonHeaders,
  secretHeader,
  testBotToken,
  testWebhookSecret,
  webhookPath,
} from "./telegram.ts";

const { GET, POST } = HTTP_METHOD;
const { GET_ME, GET_WEBHOOK_INFO, SET_WEBHOOK } = expectedBotApiMethod;
const botApiBaseUrl = "https://api.telegram.org/bot";
const publicWebhookOrigin = "https://example.trycloudflare.com";
const wrongBotUsername = "act_practice_dev_bot_other";
const expectedBotName = /act_practice_dev_bot/;
const allowedUpdates = ["message"];
const authorizationHeader = "authorization";
const extraAuthorization = "local-key";
const webhookQuery = "?query=1";
const unrelatedApiPath = "/rest/v1/users";
const testTokenKey = "TELEGRAM_BOT_TOKEN";
const testSecretKey = "TELEGRAM_WEBHOOK_SECRET";
const previousSecret = "previous-webhook-secret";
const envLineBreak = "\n";
const tokenAssignment = `${testTokenKey}=${testBotToken}`;
const newSecretAssignment = `${testSecretKey}=${testWebhookSecret}`;

export const duplicateSecretEnv = {
  input:
    `${tokenAssignment}${envLineBreak}${testSecretKey}=${previousSecret}${envLineBreak}${testSecretKey}=${envLineBreak}`,
  expected:
    `${tokenAssignment}${envLineBreak}${newSecretAssignment}${envLineBreak}${newSecretAssignment}${envLineBreak}`,
};

export const botApiUrl = `${botApiBaseUrl}${testBotToken}/`;
const webhookUrl = `${publicWebhookOrigin}${webhookPath}`;
export const wrongBot = {
  endpoint: `${botApiUrl}${GET_ME}`,
  response: { ok: true, result: { username: wrongBotUsername } },
  error: expectedBotName,
};
export const registration = {
  webhookUrl,
  method: POST,
  methods: [SET_WEBHOOK, GET_WEBHOOK_INFO],
  body: {
    url: webhookUrl,
    secret_token: testWebhookSecret,
    allowed_updates: allowedUpdates,
  },
  infoMethod: GET_WEBHOOK_INFO,
  infoResponse: { ok: true, result: { url: webhookUrl } },
  successResponse: { ok: true, result: true },
};

const forwardedHeaders = { ...jsonHeaders, [secretHeader]: testWebhookSecret };
const proxyHeaders = {
  ...forwardedHeaders,
  [authorizationHeader]: extraAuthorization,
};
export const proxyRequests = {
  allowed: { method: POST, url: webhookPath, headers: proxyHeaders },
  expectedHeaders: forwardedHeaders,
  rejected: [
    { method: GET, url: webhookPath, headers: proxyHeaders },
    {
      method: POST,
      url: `${webhookPath}${webhookQuery}`,
      headers: proxyHeaders,
    },
    { method: POST, url: unrelatedApiPath, headers: proxyHeaders },
  ],
  rejectedResult: null,
};
