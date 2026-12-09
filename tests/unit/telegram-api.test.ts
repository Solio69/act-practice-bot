import assert from "node:assert/strict";

import { HTTP_METHOD, REJECT_REDIRECTS } from "../../src/lib/http.ts";
import {
  callTelegramBotApi,
  createTelegramBotApi,
} from "../../src/telegram/api.ts";
import {
  editCachedPhotoRequest,
  editPhotoRequest,
  editRejections,
  editRequest,
  favoriteEditRequest,
  sendHelpRequest,
  sendPhotoRejection,
  sendPhotoRequest,
  unchangedEditResponse,
  unchangedFavoriteEditResponse,
  unchangedPhotoEditResponse,
  unreadableEditResponses,
} from "../fixtures/telegram-api.ts";
import { testBotToken } from "../fixtures/telegram.ts";

const { POST } = HTTP_METHOD;

async function captureBotApiRequest(
  { url, response }: { url: string; response: unknown },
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
  const { method, redirect } = init;
  assert.equal(target, url);
  assert.equal(method, POST);
  assert.equal(redirect, REJECT_REDIRECTS);
  return init;
}

async function assertBotApiRequest(
  { url, body, response }: { url: string; body: unknown; response: unknown },
  action: () => Promise<void>,
) {
  const { body: payload } = await captureBotApiRequest(
    { url, response },
    action,
  );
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

Deno.test("бот изменяет только клавиатуру фото избранного", async () => {
  const { chatId, messageId, replyMarkup } = favoriteEditRequest;
  const { editCardKeyboard } = createTelegramBotApi(testBotToken);
  await assertBotApiRequest(
    favoriteEditRequest,
    () => editCardKeyboard(chatId, messageId, replyMarkup),
  );
  const { method, status, body } = unchangedFavoriteEditResponse;
  const { signal } = new AbortController();
  await callTelegramBotApi(
    testBotToken,
    method,
    favoriteEditRequest.body,
    signal,
    () => Promise.resolve(Response.json(body, { status })),
  );
});

async function assertPhotoRequest(
  request: typeof sendPhotoRequest,
  action: () => Promise<void>,
) {
  const {
    url,
    formFields,
    fieldNames,
    fileName,
    fileType,
    fileBytes,
  } = request;
  const init = await captureBotApiRequest(request, action);
  const { body, headers } = init;
  assert.ok(body instanceof FormData);
  assert.equal(headers, undefined);
  const multipart = await new Request(url, init).formData();
  assert.deepEqual([...multipart.keys()].sort(), fieldNames);
  const { photo, ...fields } = Object.fromEntries(multipart);
  assert.deepEqual(fields, formFields);
  assert.ok(photo instanceof File);
  const { name, type } = photo;
  assert.equal(name, fileName);
  assert.equal(type, fileType);
  assert.deepEqual(new Uint8Array(await photo.arrayBuffer()), fileBytes);
}

Deno.test("бот отправляет PNG без подписи и с кнопкой меню в multipart", async () => {
  const { chatId, message } = sendPhotoRequest;
  const { sendCardPhoto } = createTelegramBotApi(testBotToken);
  await assertPhotoRequest(
    sendPhotoRequest,
    () => sendCardPhoto(chatId, message),
  );
});

Deno.test("бот заменяет PNG в прежнем сообщении через editMessageMedia", async () => {
  const { chatId, messageId, message } = editPhotoRequest;
  const { editCardPhoto } = createTelegramBotApi(testBotToken);
  await assertPhotoRequest(
    editPhotoRequest,
    () => editCardPhoto(chatId, messageId, message),
  );
  const { method, status, body } = unchangedPhotoEditResponse;
  const { signal } = new AbortController();
  await callTelegramBotApi(
    testBotToken,
    method,
    new FormData(),
    signal,
    () => Promise.resolve(Response.json(body, { status })),
  );
});

Deno.test("назначение использует то же фото Telegram и отправляет связанную клавиатуру без загрузки", async () => {
  const { chatId, messageId, fileId, replyMarkup } = editCachedPhotoRequest;
  const { editCachedCardPhoto } = createTelegramBotApi(testBotToken);
  await assertBotApiRequest(
    editCachedPhotoRequest,
    () => editCachedCardPhoto(chatId, messageId, fileId, replyMarkup),
  );
});

Deno.test("отказ в отправке PNG не раскрывает URL с токеном", async () => {
  const { chatId, message: photo } = sendPhotoRequest;
  const { status, response, message } = sendPhotoRejection;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => Promise.resolve(Response.json(response, { status }));
  try {
    const { sendCardPhoto } = createTelegramBotApi(testBotToken);
    await assert.rejects(() => sendCardPhoto(chatId, photo), { message });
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
