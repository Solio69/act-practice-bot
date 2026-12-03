import assert from "node:assert/strict";

import type { MenuMessage } from "../../src/services/menu.ts";
import { parseTelegramOwnerId } from "../../src/telegram/updates.ts";
import { createWebhookHandler } from "../../src/telegram/webhook.ts";
import type { DeckId } from "../../src/types/deck.ts";
import { menuReplies } from "../fixtures/menu.ts";
import {
  acknowledged,
  backCalls,
  callbackError,
  callbackUnavailable,
  callbackUpdates,
  databaseError,
  databaseOnly,
  databaseUnavailable,
  dependencyCalls,
  drawAcknowledged,
  emptyUpdate,
  firstRegistration,
  help,
  helpAndBackCalls,
  noCalls,
  originalDeckConfigured,
  otherUpdates,
  ownerIdSettings,
  ownerRegistration,
  ownerStart,
  post,
  registeredAndSent,
  repeatedStart,
  requests,
  secondRegistration,
  sendError,
  sendUnavailable,
  start,
  status,
  wrongSecrets,
} from "../fixtures/telegram-webhook.ts";
import { testWebhookSecret } from "../fixtures/telegram.ts";

const { wrongMethod, missingSecret, malformed } = requests;
const {
  badGateway,
  badRequest,
  methodNotAllowed,
  ok,
  serviceUnavailable,
  unauthorized,
} = status;
const { database, send, acknowledge } = dependencyCalls;
const { back, draw, stale } = callbackUpdates;
const {
  introTitle,
  mainMenu,
  testRandomButton,
  originalRandomButton,
  backButton,
  testOpennessLabel,
  originalOpennessLabel,
} = menuReplies;

function setup(
  {
    isDatabaseReady = true,
    isSendAvailable = true,
    isCallbackAvailable = true,
    ownerId,
  }: {
    isDatabaseReady?: boolean;
    isSendAvailable?: boolean;
    isCallbackAvailable?: boolean;
    ownerId?: number;
  } = {},
) {
  const calls: string[] = [];
  const registrations: { userId: number; deckId: DeckId; updateId: number }[] =
    [];
  const messages: (MenuMessage & { chatId: number })[] = [];
  const callbackAnswers: { queryId: string; text?: string }[] = [];
  const firstUpdates = new Map<number, number>();
  const handle = createWebhookHandler({
    secret: testWebhookSecret,
    ownerId,
    registerStart: (userId, deckId, updateId) => {
      calls.push(database);
      if (!isDatabaseReady) return Promise.reject(new Error(databaseError));
      registrations.push({ userId, deckId, updateId });
      if (!firstUpdates.has(userId)) firstUpdates.set(userId, updateId);
      return Promise.resolve(firstUpdates.get(userId) === updateId);
    },
    sendMessage: (chatId, message) => {
      calls.push(send);
      messages.push({ ...message, chatId });
      return isSendAvailable
        ? Promise.resolve()
        : Promise.reject(new Error(sendError));
    },
    answerCallback: (queryId, text) => {
      calls.push(acknowledge);
      callbackAnswers.push({ queryId, text });
      return isCallbackAvailable
        ? Promise.resolve()
        : Promise.reject(new Error(callbackError));
    },
  });
  return { handle, calls, registrations, messages, callbackAnswers };
}

Deno.test("вебхук проверяет метод и секрет до обработки", async () => {
  const { handle, calls } = setup();
  assert.equal(
    (await handle(new Request(wrongMethod.url, wrongMethod.init))).status,
    methodNotAllowed,
  );
  assert.equal(
    (await handle(new Request(missingSecret.url, missingSecret.init))).status,
    unauthorized,
  );
  for (const secret of wrongSecrets) {
    const { status: actualStatus } = await handle(post(start, secret));
    assert.equal(actualStatus, unauthorized);
  }
  assert.deepEqual(calls, noCalls);
});

Deno.test("повреждённое обновление отклоняется без обращения к базе", async () => {
  const { handle, calls } = setup();
  const { url, init } = malformed;
  assert.equal((await handle(new Request(url, init))).status, badRequest);
  assert.equal((await handle(post(emptyUpdate))).status, badRequest);
  assert.deepEqual(calls, noCalls);
});

Deno.test("групповые и чужие события подтверждаются без ответа", async () => {
  const { handle, calls } = setup(originalDeckConfigured);
  for (const update of otherUpdates) {
    assert.equal((await handle(post(update))).status, ok);
  }
  assert.deepEqual(calls, noCalls);
});

Deno.test("первый, повторный и доставленный заново /start открывают нужный экран", async () => {
  const { handle, calls, messages, registrations } = setup();
  assert.equal((await handle(post(start))).status, ok);
  assert.deepEqual(calls, registeredAndSent);
  const [intro] = messages;
  const { chatId, text, replyMarkup } = intro;
  const { userId } = firstRegistration;
  assert.equal(chatId, userId);
  assert.ok(text.startsWith(introTitle));
  assert.ok(text.includes(testOpennessLabel));
  assert.equal(replyMarkup.inline_keyboard[0][0].text, testRandomButton);
  assert.equal((await handle(post(repeatedStart))).status, ok);
  assert.equal(messages[1].text, mainMenu);
  assert.equal((await handle(post(start))).status, ok);
  assert.deepEqual(messages[2], intro);
  assert.deepEqual(registrations, [
    firstRegistration,
    secondRegistration,
    firstRegistration,
  ]);
});

Deno.test("личный чат владельца получает оригинальную колоду", async () => {
  const { handle, registrations, messages } = setup(originalDeckConfigured);
  assert.equal((await handle(post(ownerStart))).status, ok);
  assert.deepEqual(registrations, [ownerRegistration]);
  const [{ chatId, text, replyMarkup }] = messages;
  const { userId } = ownerRegistration;
  assert.equal(chatId, userId);
  assert.ok(text.includes(originalOpennessLabel));
  assert.equal(replyMarkup.inline_keyboard[0][0].text, originalRandomButton);
});

Deno.test("оригинальная колода требует числовой ID в настройке владельца", () => {
  const { raw, parsed, invalid } = ownerIdSettings;
  assert.equal(parseTelegramOwnerId(raw), parsed);
  for (const value of invalid) {
    assert.equal(parseTelegramOwnerId(value), undefined);
  }
});

Deno.test("/help и возврат в меню не регистрируют первый вход", async () => {
  const { handle, calls, messages, callbackAnswers, registrations } = setup();
  assert.equal((await handle(post(help))).status, ok);
  const [{ text, replyMarkup }] = messages;
  assert.ok(text.startsWith(introTitle));
  assert.equal(replyMarkup.inline_keyboard.flat()[0].text, backButton);
  assert.equal((await handle(post(back))).status, ok);
  assert.equal(messages[1].text, mainMenu);
  assert.deepEqual(calls, helpAndBackCalls);
  assert.deepEqual(callbackAnswers, [acknowledged]);
  assert.deepEqual(registrations, []);
  assert.equal((await handle(post(start))).status, ok);
  assert.equal(messages[2].text, text);
  assert.deepEqual(registrations, [firstRegistration]);
});

Deno.test("кнопки выбора и старые кнопки подтверждаются без изменения прогресса", async () => {
  const { handle, callbackAnswers, registrations, messages } = setup();
  assert.equal((await handle(post(draw))).status, ok);
  assert.equal((await handle(post(stale))).status, ok);
  assert.deepEqual(callbackAnswers, [drawAcknowledged, acknowledged]);
  assert.deepEqual(registrations, []);
  assert.deepEqual(messages, []);
});

Deno.test("при ошибке PostgreSQL вызов Telegram пропускается", async () => {
  const { handle, calls } = setup(databaseUnavailable);
  assert.equal((await handle(post(start))).status, serviceUnavailable);
  assert.deepEqual(calls, databaseOnly);
});

Deno.test("возврат открывает меню, если Telegram отклонил подтверждение кнопки", async () => {
  const { handle, calls, messages } = setup(callbackUnavailable);
  const { status: actualStatus } = await handle(post(back));
  assert.equal(actualStatus, ok);
  assert.deepEqual(calls, backCalls);
  const [{ text }] = messages;
  assert.equal(text, mainMenu);
});

Deno.test("ошибка Telegram подтверждается статусом 502", async () => {
  const { handle, calls } = setup(sendUnavailable);
  assert.equal((await handle(post(start))).status, badGateway);
  assert.deepEqual(calls, registeredAndSent);
});
