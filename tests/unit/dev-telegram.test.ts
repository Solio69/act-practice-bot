import assert from "node:assert/strict";

import {
  getProxyHeaders,
  registerWebhook,
  renderEnvWithWebhookSecret,
  verifyDevBot,
} from "../../scripts/dev-telegram.ts";
import {
  botApiUrl,
  duplicateSecretEnv,
  proxyRequests,
  registration,
  wrongBot,
} from "../fixtures/dev-telegram.ts";
import { testBotToken, testWebhookSecret } from "../fixtures/telegram.ts";

Deno.test("DEV-скрипт проверяет точное имя бота", async () => {
  const { endpoint, response, error } = wrongBot;
  const { signal } = new AbortController();
  const request: typeof fetch = (url) => {
    assert.equal(url, endpoint);
    return Promise.resolve(Response.json(response));
  };

  await assert.rejects(verifyDevBot(testBotToken, signal, request), error);
});

Deno.test("регистрация вебхука включает только сообщения и сохраняет очередь", async () => {
  const {
    webhookUrl,
    method,
    methods,
    body,
    infoMethod,
    infoResponse,
    successResponse,
  } = registration;
  const { signal } = new AbortController();
  const receivedMethods: string[] = [];
  const request: typeof fetch = (target, init) => {
    const endpoint = String(target);
    assert.ok(endpoint.startsWith(botApiUrl));
    const received = endpoint.slice(botApiUrl.length);
    receivedMethods.push(received);
    assert.equal(init?.method, method);
    if (received === infoMethod) {
      return Promise.resolve(Response.json(infoResponse));
    }

    assert.deepEqual(JSON.parse(String(init?.body)), body);
    return Promise.resolve(Response.json(successResponse));
  };

  await registerWebhook(
    testBotToken,
    webhookUrl,
    testWebhookSecret,
    signal,
    request,
  );
  assert.deepEqual(receivedMethods, methods);
});

Deno.test("DEV-прокси пропускает один маршрут и передаёт только нужные заголовки", () => {
  const { allowed, expectedHeaders, rejected, rejectedResult } = proxyRequests;
  const forwarded = getProxyHeaders(allowed);
  assert.ok(forwarded);
  assert.deepEqual(Object.fromEntries(forwarded), expectedHeaders);
  for (const request of rejected) {
    assert.equal(getProxyHeaders(request), rejectedResult);
  }
});

Deno.test("генерация секрета обновляет повторяющиеся присваивания в .env", () => {
  const { input, expected } = duplicateSecretEnv;
  assert.equal(renderEnvWithWebhookSecret(input, testWebhookSecret), expected);
});
