import { HTTP_METHOD } from "../../src/lib/http.ts";
import { back, drawRandom, originalDeckId, testDeckId } from "./menu.ts";
import { secretHeader, testWebhookSecret, webhookPath } from "./telegram.ts";

const { GET, POST } = HTTP_METHOD;
const localOrigin = "http://localhost";
const webhookUrl = `${localOrigin}${webhookPath}`;
const malformedBody = "{";
const startCommand = "/start";
const helpCommand = "/help";
const privateChatType = "private";
const groupChatType = "group";
const callbackId = "menu-test";
const chatId = 123;
const ownerId = 456;
const emptyOwnerId = "";
const invalidOwnerId = "4.56e2";
const unsafeOwnerId = "9007199254740992";
const groupId = -10;
const differentLengthSecret = "wrong-secret";
const sameLengthSecret = "test-webhook-masked";
const staleAction = "old:menu";
const drawNotice = "Выдача карт пока недоступна.";
const database = "database";
const send = "send";
const acknowledge = "acknowledge";
const firstUpdateId = 1;
const secondUpdateId = 4;
const chat = { id: chatId, type: privateChatType };
const from = { id: chatId };
const privateContext = { chat, from };

export const start = {
  update_id: firstUpdateId,
  message: { text: startCommand, ...privateContext },
};
export const repeatedStart = { ...start, update_id: secondUpdateId };
export const help = {
  update_id: 5,
  message: { text: helpCommand, ...privateContext },
};
export const ownerStart = {
  update_id: 6,
  message: {
    text: startCommand,
    chat: { id: ownerId, type: privateChatType },
    from: { id: ownerId },
  },
};
const callback = { id: callbackId, message: { chat }, from };
export const callbackUpdates = {
  back: { update_id: 7, callback_query: { ...callback, data: back } },
  draw: { update_id: 8, callback_query: { ...callback, data: drawRandom } },
  stale: { update_id: 9, callback_query: { ...callback, data: staleAction } },
};
export const otherUpdates = [
  {
    update_id: 2,
    message: {
      text: startCommand,
      chat: { id: groupId, type: groupChatType },
      from,
    },
  },
  { update_id: 3, callback_query: { id: callbackId } },
  { update_id: 10, message: { text: startCommand, chat } },
  {
    update_id: 11,
    message: { text: startCommand, chat, from: { id: ownerId } },
  },
  {
    update_id: 12,
    callback_query: { ...callback, data: back, from: { id: ownerId } },
  },
];
export const emptyUpdate = {};
export const wrongSecrets = [differentLengthSecret, sameLengthSecret];
export const databaseUnavailable = { isDatabaseReady: false };
export const sendUnavailable = { isSendAvailable: false };
export const callbackUnavailable = { isCallbackAvailable: false };
export const originalDeckConfigured = { ownerId };
export const ownerIdSettings = {
  raw: `${ownerId}`,
  parsed: ownerId,
  invalid: [undefined, emptyOwnerId, invalidOwnerId, unsafeOwnerId],
};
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
export const dependencyCalls = { database, send, acknowledge };
export const databaseError = "Database unavailable";
export const sendError = "Bot API unavailable";
export const callbackError = "Callback expired";
export const noCalls: string[] = [];
export const databaseOnly = [database];
export const registeredAndSent = [database, send];
export const helpAndBackCalls = [send, acknowledge, send];
export const backCalls = [acknowledge, send];
export const acknowledged = { queryId: callbackId, text: undefined };
export const drawAcknowledged = { queryId: callbackId, text: drawNotice };
export const firstRegistration = {
  userId: chatId,
  deckId: testDeckId,
  updateId: firstUpdateId,
};
export const secondRegistration = {
  userId: chatId,
  deckId: testDeckId,
  updateId: secondUpdateId,
};
export const ownerRegistration = {
  userId: ownerId,
  deckId: originalDeckId,
  updateId: ownerStart.update_id,
};
export function post(update: unknown, token = testWebhookSecret) {
  return new Request(webhookUrl, {
    method: POST,
    headers: { [secretHeader]: token },
    body: JSON.stringify(update),
  });
}
