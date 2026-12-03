import assert from "node:assert/strict";

import { HTTP_METHOD } from "../../src/lib/http.ts";
import {
  callTelegramBotApi,
  createTelegramBotApi,
} from "../../src/telegram/api.ts";
import {
  editRejections,
  editRequest,
  sendHelpRequest,
  unchangedEditResponse,
  unreadableEditResponses,
} from "../fixtures/telegram-api.ts";
import { testBotToken } from "../fixtures/telegram.ts";

const { POST } = HTTP_METHOD;

async function assertBotApiRequest(
  { url, body, response }: { url: string; body: unknown; response: unknown },
  action: () => Promise<void>,
) {
  const originalFetch = globalThis.fetch;
  const requests: Parameters<typeof fetch>[] = [];
  globalThis.fetch = (...request) => {
    requests.push(request);
    return Promise.resolve(Response.json(response));
  };
  try {
    await action();
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(requests.length, 1);
  const [[target, init]] = requests;
  assert.ok(init);
  const { method, body: payload } = init;
  assert.equal(target, url);
  assert.equal(method, POST);
  assert.deepEqual(JSON.parse(String(payload)), body);
}

Deno.test("бот отправляет текст, кнопку возврата и жирные диапазоны справки", async () => {
  const { chatId, message } = sendHelpRequest;
  const { sendMessage } = createTelegramBotApi(testBotToken);
  await assertBotApiRequest(
    sendHelpRequest,
    () => sendMessage(chatId, message),
  );
});

Deno.test("бот заменяет текст и кнопки сообщения о сбросе", async () => {
  const { chatId, messageId, message } = editRequest;
  const { editMessage } = createTelegramBotApi(testBotToken);
  await assertBotApiRequest(
    editRequest,
    () => editMessage(chatId, messageId, message),
  );
});

Deno.test("бот принимает повторное редактирование с тем же текстом и кнопками", async () => {
  const { method, status, body } = unchangedEditResponse;
  const { body: payload } = editRequest;
  const { signal } = new AbortController();
  await callTelegramBotApi(
    testBotToken,
    method,
    payload,
    signal,
    () => Promise.resolve(Response.json(body, { status })),
  );
});

Deno.test("бот отклоняет остальные ответы API со стандартным сообщением", async () => {
  const { message, cases } = editRejections;
  const { body: payload } = editRequest;
  const { signal } = new AbortController();
  for (const { method, status, body } of cases) {
    await assert.rejects(
      callTelegramBotApi(
        testBotToken,
        method,
        payload,
        signal,
        () => Promise.resolve(Response.json(body, { status })),
      ),
      { message },
    );
  }
});

Deno.test("ошибка транспорта и невалидный JSON не раскрывают URL с токеном", async () => {
  const { status, message, fetchFailure } = unreadableEditResponses;
  const { method } = unchangedEditResponse;
  const { body } = editRequest;
  const { signal } = new AbortController();
  const edit = (request: typeof fetch) =>
    callTelegramBotApi(testBotToken, method, body, signal, request);
  await assert.rejects(
    edit(() => Promise.reject(new TypeError(fetchFailure))),
    {
      message,
    },
  );
  await assert.rejects(
    edit(() => Promise.resolve(new Response(fetchFailure, { status }))),
    { message },
  );
});
