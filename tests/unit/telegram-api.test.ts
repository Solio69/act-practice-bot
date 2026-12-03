import assert from "node:assert/strict";

import { HTTP_METHOD } from "../../src/lib/http.ts";
import {
  callTelegramBotApi,
  createTelegramBotApi,
} from "../../src/telegram/api.ts";
import {
  editRejections,
  editRequest,
  unchangedEditResponse,
  unreadableEditResponses,
} from "../fixtures/telegram-api.ts";
import { testBotToken } from "../fixtures/telegram.ts";

const { POST } = HTTP_METHOD;

Deno.test("бот заменяет текст и кнопки сообщения о сбросе", async () => {
  const { chatId, messageId, message, url, body, response } = editRequest;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (target, init) => {
    assert.ok(init);
    const { method, body: payload } = init;
    assert.equal(target, url);
    assert.equal(method, POST);
    assert.deepEqual(JSON.parse(String(payload)), body);
    return Promise.resolve(Response.json(response));
  };
  try {
    const { editMessage } = createTelegramBotApi(testBotToken);
    await editMessage(chatId, messageId, message);
  } finally {
    globalThis.fetch = originalFetch;
  }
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
