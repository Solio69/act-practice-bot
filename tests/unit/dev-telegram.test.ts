import assert from "node:assert/strict";

import { registerAndReportDevReadiness } from "../../scripts/dev-readiness.ts";
import {
  getProxyHeaders,
  registerWebhook,
  renderEnvWithWebhookSecret,
  verifyDevBot,
} from "../../scripts/dev-telegram.ts";
import {
  beforeCatalogCheck,
  beforeRegistration,
  commandsRejected,
  differentWebhook,
  duplicateSecretEnv,
  failedRegistration,
  nonTerminalReadiness,
  proxyRequests,
  readinessCatalogCases,
  registration,
  terminalReadinessCases,
  wrongBot,
} from "../fixtures/dev-telegram.ts";
import { testBotToken, testWebhookSecret } from "../fixtures/telegram.ts";

const successfulRegistration = () => Promise.resolve();
const readPopulatedCatalog = (): Promise<boolean> => Promise.resolve(true);

function recordReadiness({
  registerWebhook = successfulRegistration,
  readCatalog = readPopulatedCatalog,
  terminal = nonTerminalReadiness,
} = {}) {
  const lines: string[] = [];
  const observation = { lines, reads: 0 };
  const { signal } = new AbortController();
  const pending = registerAndReportDevReadiness(registerWebhook, signal, {
    ...terminal,
    writeLine: (line) => lines.push(line),
    readCatalog: () => {
      observation.reads++;
      return readCatalog();
    },
  });
  return { observation, pending };
}

function mockBotApi(responses: Record<string, unknown>) {
  const calls: {
    url: string;
    method: string | undefined;
    body: unknown;
  }[] = [];
  const request: typeof fetch = (target, init) => {
    const url = String(target);
    calls.push({
      url,
      method: init?.method,
      body: JSON.parse(String(init?.body)),
    });
    return Promise.resolve(Response.json(responses[url]));
  };
  return { calls, request };
}

Deno.test("DEV-скрипт проверяет точное имя бота", async () => {
  const { endpoint, response, error } = wrongBot;
  const { signal } = new AbortController();
  const request: typeof fetch = (url) => {
    assert.equal(url, endpoint);
    return Promise.resolve(Response.json(response));
  };

  await assert.rejects(verifyDevBot(testBotToken, signal, request), error);
});

for (const { title, expected, ...terminal } of terminalReadinessCases) {
  Deno.test(title, async () => {
    const { observation, pending } = recordReadiness({ terminal });
    await pending;
    assert.deepEqual(observation.lines, expected);
  });
}

for (const { title, result, expected } of readinessCatalogCases) {
  Deno.test(title, async () => {
    const { observation, pending } = recordReadiness({
      readCatalog: () =>
        result instanceof Error
          ? Promise.reject(result)
          : Promise.resolve(result),
    });
    await pending;
    assert.deepEqual(observation.lines, expected);
  });
}

Deno.test("готовность видна, пока каталог ещё проверяется", async () => {
  const catalogCheck = Promise.withResolvers<boolean>();
  const { observation, pending } = recordReadiness({
    readCatalog: () => catalogCheck.promise,
  });
  await Promise.resolve();
  assert.deepEqual(observation.lines, beforeCatalogCheck);
  catalogCheck.resolve(true);
  await pending;
  assert.deepEqual(observation.lines, beforeCatalogCheck);
});

Deno.test("до подтверждения вебхука готовность и проверка каталога ждут", async () => {
  const registrationCheck = Promise.withResolvers<void>();
  const { observation, pending } = recordReadiness({
    registerWebhook: () => registrationCheck.promise,
  });
  await Promise.resolve();
  assert.deepEqual(observation, beforeRegistration);
  registrationCheck.resolve();
  await pending;
  assert.deepEqual(observation.lines, beforeCatalogCheck);
  assert.equal(observation.reads, 1);
});

Deno.test("отказ регистрации не объявляет готовность и пропускает каталог", async () => {
  const { observation, pending } = recordReadiness({
    registerWebhook: () => Promise.reject(failedRegistration),
  });
  await assert.rejects(pending, failedRegistration);
  assert.deepEqual(observation, beforeRegistration);
});

Deno.test("регистрация DEV включает сообщения, callback и команды личных чатов", async () => {
  const { webhookUrl, responses, requests } = registration;
  const { calls, request } = mockBotApi(responses);
  const { signal } = new AbortController();

  await registerWebhook(
    testBotToken,
    webhookUrl,
    testWebhookSecret,
    signal,
    request,
  );
  assert.deepEqual(calls, requests);
});

Deno.test("DEV-скрипт сообщает о несовпадении адреса зарегистрированного вебхука", async () => {
  const { webhookUrl, responses, requests, error } = differentWebhook;
  const { calls, request } = mockBotApi(responses);
  const { signal } = new AbortController();

  await assert.rejects(
    registerWebhook(
      testBotToken,
      webhookUrl,
      testWebhookSecret,
      signal,
      request,
    ),
    error,
  );
  assert.deepEqual(calls, requests);
});

Deno.test("при отказе настройки команд DEV-скрипт сохраняет прежний вебхук", async () => {
  const { webhookUrl, responses, requests, error } = commandsRejected;
  const { calls, request } = mockBotApi(responses);
  const { signal } = new AbortController();

  await assert.rejects(
    registerWebhook(
      testBotToken,
      webhookUrl,
      testWebhookSecret,
      signal,
      request,
    ),
    error,
  );
  assert.deepEqual(calls, requests);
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
