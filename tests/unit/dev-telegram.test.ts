import assert from "node:assert/strict";

import {
  registerAndReportDevReadiness,
  writeDevTiming,
} from "../../scripts/dev-readiness.ts";
import {
  forwardDevWebhook,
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
  proxyTiming,
  readinessCatalogCases,
  registration,
  startupTiming,
  terminalReadinessCases,
  wrongBot,
} from "../fixtures/dev-telegram.ts";
import { timingClockFailure } from "../fixtures/start-timing.ts";
import {
  jsonHeaders,
  testBotToken,
  testWebhookSecret,
} from "../fixtures/telegram.ts";

const successfulRegistration = () => Promise.resolve();
const readPopulatedCatalog = (): Promise<boolean> => Promise.resolve(true);
const { startedAt, registrationConfirmedAt, output: startupOutput } =
  startupTiming;
const startupClock = { startedAt, now: () => registrationConfirmedAt };

interface ReadinessRecordingOptions {
  registerWebhook?: () => Promise<void>;
  readCatalog?: () => Promise<boolean>;
  terminal?: typeof nonTerminalReadiness;
  timing?: typeof startupClock;
}

function recordReadiness({
  registerWebhook = successfulRegistration,
  readCatalog = readPopulatedCatalog,
  terminal = nonTerminalReadiness,
  timing,
}: ReadinessRecordingOptions = {}) {
  const lines: string[] = [];
  const observation = { lines, reads: 0 };
  const { signal } = new AbortController();
  const pending = registerAndReportDevReadiness(registerWebhook, signal, {
    ...terminal,
    ...timing,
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

Deno.test("замер запуска завершается после подтверждения вебхука до чтения каталога", async () => {
  const registrationCheck = Promise.withResolvers<void>();
  const catalogCheck = Promise.withResolvers<boolean>();
  const { observation, pending } = recordReadiness({
    registerWebhook: () => registrationCheck.promise,
    readCatalog: () => catalogCheck.promise,
    timing: startupClock,
  });
  assert.deepEqual(observation, beforeRegistration);
  registrationCheck.resolve();
  await Promise.resolve();
  assert.deepEqual(observation.lines, startupOutput);
  catalogCheck.resolve(true);
  await pending;
  assert.deepEqual(observation.lines, startupOutput);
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
    timing: startupClock,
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

Deno.test("DEV-прокси ставит собственное время и выводит только проверенные числовые этапы", async () => {
  const {
    requestHeader,
    replyHeader,
    proxyStartedAt,
    proxyBody,
    incomingMarker,
    expectedMarker,
    target,
    expectedMethod,
    status,
    contentType,
    logPrefix,
    sample,
    extraField,
  } = proxyTiming;
  const { signal } = new AbortController();
  const payload = new TextEncoder().encode(proxyBody);
  const headers = new Headers({ [requestHeader]: incomingMarker });
  const calls: Request[] = [];
  const valid = await forwardDevWebhook(payload, {
    headers,
    receivedAt: proxyStartedAt,
    signal,
    request: (url, init) => {
      calls.push(new Request(url, init));
      return Promise.resolve(
        new Response(proxyBody, {
          status,
          headers: {
            ...jsonHeaders,
            [replyHeader]: JSON.stringify(sample),
          },
        }),
      );
    },
  });
  const [call] = calls;
  assert.equal(call.url, target);
  assert.equal(call.method, expectedMethod);
  assert.equal(call.headers.get(requestHeader), expectedMarker);
  assert.equal(valid.status, status);
  assert.equal(valid.contentType, contentType);
  assert.equal(valid.body.toString(), proxyBody);
  assert.ok(valid.timingLine);
  assert.ok(valid.timingLine.startsWith(logPrefix));
  const { http_status, edge_roundtrip_ms, ...details } = JSON.parse(
    valid.timingLine.slice(logPrefix.length),
  );
  assert.equal(http_status, status);
  assert.ok(Number.isSafeInteger(edge_roundtrip_ms) && edge_roundtrip_ms >= 0);
  assert.deepEqual(details, sample);

  const rejected = await forwardDevWebhook(payload, {
    headers,
    receivedAt: proxyStartedAt,
    signal,
    request: () =>
      Promise.resolve(
        new Response(null, {
          status,
          headers: { [replyHeader]: JSON.stringify(extraField) },
        }),
      ),
  });
  assert.equal(rejected.status, status);
  assert.equal(rejected.timingLine, undefined);
});

Deno.test("время запроса к Edge включает получение тела ответа", async () => {
  const {
    replyHeader,
    proxyStartedAt,
    proxyBody,
    logPrefix,
    sample,
    forwardStarted,
    headersArrived,
    bodyRead,
    fullRoundtrip,
  } = proxyTiming;
  const { signal } = new AbortController();
  let time = forwardStarted;
  const response = new Response(proxyBody, {
    headers: { [replyHeader]: JSON.stringify(sample) },
  });
  const readBody = response.arrayBuffer.bind(response);
  response.arrayBuffer = () => {
    time = bodyRead;
    return readBody();
  };
  const result = await forwardDevWebhook(new TextEncoder().encode(proxyBody), {
    headers: new Headers(),
    receivedAt: proxyStartedAt,
    signal,
    request: () => {
      time = headersArrived;
      return Promise.resolve(response);
    },
    now: () => time,
  });
  assert.ok(result.timingLine);
  const { edge_roundtrip_ms } = JSON.parse(
    result.timingLine.slice(logPrefix.length),
  );
  assert.equal(edge_roundtrip_ms, fullRoundtrip);
});

Deno.test("сбой часов после чтения тела сохраняет ответ Edge", async () => {
  const {
    replyHeader,
    proxyStartedAt,
    proxyBody,
    status,
    sample,
    forwardStarted,
  } = proxyTiming;
  const { signal } = new AbortController();
  const response = new Response(proxyBody, {
    status,
    headers: { [replyHeader]: JSON.stringify(sample) },
  });
  let isBodyRead = false;
  const readBody = response.arrayBuffer.bind(response);
  response.arrayBuffer = async () => {
    const body = await readBody();
    isBodyRead = true;
    return body;
  };

  const result = await forwardDevWebhook(new TextEncoder().encode(proxyBody), {
    headers: new Headers(),
    receivedAt: proxyStartedAt,
    signal,
    request: () => Promise.resolve(response),
    now: () => {
      if (isBodyRead) throw timingClockFailure;
      return forwardStarted;
    },
  });
  assert.equal(result.status, status);
  assert.equal(result.body.toString(), proxyBody);
  assert.equal(result.timingLine, undefined);
});

Deno.test("сбой часов запуска сохраняет готовность и чтение каталога", async () => {
  const { observation, pending } = recordReadiness({
    timing: {
      startedAt,
      now: () => {
        throw timingClockFailure;
      },
    },
  });
  await pending;
  assert.deepEqual(observation.lines, beforeCatalogCheck);
  assert.equal(observation.reads, 1);
});

Deno.test("ошибка вывода диагностики не покидает обработчик лога", () => {
  const { logPrefix, writeFailure } = proxyTiming;
  assert.doesNotThrow(() =>
    writeDevTiming(logPrefix, () => {
      throw writeFailure;
    })
  );
});

Deno.test("генерация секрета обновляет повторяющиеся присваивания в .env", () => {
  const { input, expected } = duplicateSecretEnv;
  assert.equal(renderEnvWithWebhookSecret(input, testWebhookSecret), expected);
});
