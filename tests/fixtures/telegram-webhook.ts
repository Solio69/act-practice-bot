import { HTTP_METHOD } from "../../src/lib/http.ts";
import { secretHeader, testWebhookSecret, webhookPath } from "./telegram.ts";

const { GET, POST } = HTTP_METHOD;
const localOrigin = "http://localhost";
const webhookUrl = `${localOrigin}${webhookPath}`;
const malformedBody = "{";
const startCommand = "/start";
const privateChatType = "private";
const groupChatType = "group";
const callbackId = "test";
const chatId = 123;
const differentLengthSecret = "wrong-secret";
const sameLengthSecret = "test-webhook-masked";
const technicalReply = "ACT DEV подключён. PostgreSQL отвечает.";

export const start = {
  update_id: 1,
  message: { text: startCommand, chat: { id: chatId, type: privateChatType } },
};
export const otherUpdates = [
  {
    update_id: 2,
    message: { text: startCommand, chat: { id: -10, type: groupChatType } },
  },
  { update_id: 3, callback_query: { id: callbackId } },
];
export const emptyUpdate = {};
export const wrongSecrets = [differentLengthSecret, sameLengthSecret];
export const databaseUnavailable = { isDatabaseReady: false };
export const sendUnavailable = { isSendAvailable: false };
export const requests = {
  wrongMethod: { url: webhookUrl, init: { method: GET } },
  missingSecret: {
    url: webhookUrl,
    init: { method: POST, body: malformedBody },
  },
  malformed: {
    url: webhookUrl,
    init: {
      method: POST,
      body: malformedBody,
      headers: { [secretHeader]: testWebhookSecret },
    },
  },
};
export const status = {
  ok: 200,
  badRequest: 400,
  unauthorized: 401,
  methodNotAllowed: 405,
  badGateway: 502,
  serviceUnavailable: 503,
};
export const databaseCall = "database";
export const sendError = "Bot API unavailable";
export const noCalls: string[] = [];
export const databaseOnly = [databaseCall];
export const successCalls = [
  databaseCall,
  `${chatId}: ${technicalReply}`,
];

export function post(update: unknown, token = testWebhookSecret) {
  return new Request(webhookUrl, {
    method: POST,
    headers: { [secretHeader]: token },
    body: JSON.stringify(update),
  });
}
