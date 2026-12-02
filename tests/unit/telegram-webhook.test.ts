import assert from "node:assert/strict";

import { createWebhookHandler } from "../../src/telegram/webhook.ts";
import {
  databaseCall,
  databaseOnly,
  databaseUnavailable,
  emptyUpdate,
  noCalls,
  otherUpdates,
  post,
  requests,
  sendError,
  sendUnavailable,
  start,
  status,
  successCalls,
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

function setup({ isDatabaseReady = true, isSendAvailable = true } = {}) {
  const calls: string[] = [];
  const handle = createWebhookHandler({
    secret: testWebhookSecret,
    checkDatabase: () => {
      calls.push(databaseCall);
      return Promise.resolve(isDatabaseReady);
    },
    sendMessage: (chatId, text) => {
      calls.push(`${chatId}: ${text}`);
      return isSendAvailable
        ? Promise.resolve()
        : Promise.reject(new Error(sendError));
    },
  });
  return { handle, calls };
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

Deno.test(
  "повреждённое обновление отклоняется без обращения к базе",
  async () => {
    const { handle, calls } = setup();
    const { url, init } = malformed;
    assert.equal(
      (await handle(new Request(url, init))).status,
      badRequest,
    );
    assert.equal((await handle(post(emptyUpdate))).status, badRequest);
    assert.deepEqual(calls, noCalls);
  },
);

Deno.test("остальные события подтверждаются без ответа", async () => {
  const { handle, calls } = setup();
  for (const update of otherUpdates) {
    assert.equal((await handle(post(update))).status, ok);
  }
  assert.deepEqual(calls, noCalls);
});

Deno.test("личный /start проверяет PostgreSQL перед ответом", async () => {
  const { handle, calls } = setup();
  assert.equal((await handle(post(start))).status, ok);
  assert.deepEqual(calls, successCalls);
});

Deno.test("при ошибке PostgreSQL вызов Telegram пропускается", async () => {
  const { handle, calls } = setup(databaseUnavailable);
  assert.equal((await handle(post(start))).status, serviceUnavailable);
  assert.deepEqual(calls, databaseOnly);
});

Deno.test("ошибка Telegram подтверждается статусом 502", async () => {
  const { handle, calls } = setup(sendUnavailable);
  assert.equal((await handle(post(start))).status, badGateway);
  assert.deepEqual(calls, successCalls);
});
