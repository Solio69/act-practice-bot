import assert from "node:assert/strict";

import { createCardIssuanceState } from "../../src/lib/supabase/queries/card-issuance.ts";
import { issuanceAdapterCase } from "../fixtures/card-issuance.ts";

const {
  apiUrl,
  serviceKey,
  userId,
  updateId,
  deckId,
  menu,
  active,
  draw,
  restart,
  resetVersion,
  resetEpoch,
  reset,
  delivery,
} = issuanceAdapterCase;
const {
  readMenuState,
  readActiveCard,
  drawCard,
  restartCategory,
  readResetVersion,
  readCardResetEpoch,
  resetCardProgress,
  canDeliverCardUpdate,
} = createCardIssuanceState(apiUrl, serviceKey);

async function assertRpc<T>(
  expectedRequest: typeof menu.request,
  response: unknown,
  action: () => Promise<T>,
): Promise<T> {
  const originalFetch = globalThis.fetch;
  const requests: Parameters<typeof fetch>[] = [];
  globalThis.fetch = (...request) => {
    requests.push(request);
    return Promise.resolve(Response.json(response));
  };

  let result: T;
  try {
    result = await action();
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(requests.length, 1);
  const [[target, init]] = requests;
  assert.ok(init);
  const { url, method: expectedMethod, body: expectedBody } = expectedRequest;
  const { method, body, signal } = init;
  assert.equal(String(target), url);
  assert.equal(method, expectedMethod);
  assert.ok(signal instanceof AbortSignal);
  assert.ok(typeof body === "string");
  assert.deepEqual(JSON.parse(body), expectedBody);
  return result;
}

Deno.test("адаптер читает наличие активной карты и весь вектор остатков одним запросом", async () => {
  const { request, response, state } = menu;
  const actual = await assertRpc(
    request,
    response,
    () => readMenuState(userId, deckId),
  );
  assert.deepEqual(actual, state);
});

Deno.test("адаптер отклоняет неверный признак активной карты и отрицательный остаток", async () => {
  const { request, invalidResponses, rejection } = menu;
  for (const response of invalidResponses) {
    await assertRpc(
      request,
      response,
      () => assert.rejects(() => readMenuState(userId, deckId), rejection),
    );
  }
});

Deno.test("адаптер читает активную карту и её версию сброса одним запросом", async () => {
  const { request, outcomes } = active;
  const read = () => readActiveCard(userId, deckId);
  for (const { response, result } of outcomes) {
    assert.deepEqual(await assertRpc(request, response, read), result);
  }
});

Deno.test("адаптер отклоняет чужой PNG и неправильную версию активной карты", async () => {
  const { request, invalidResponses, rejection } = active;
  for (const response of invalidResponses) {
    await assertRpc(
      request,
      response,
      () => assert.rejects(() => readActiveCard(userId, deckId), rejection),
    );
  }
});

Deno.test("адаптер различает выдачу карты, исчерпание категории и пустую колоду", async () => {
  const { outcomes } = draw;
  for (const { category, request, response, result } of outcomes) {
    const actual = await assertRpc(
      request,
      response,
      () => drawCard(userId, deckId, updateId, category),
    );
    assert.deepEqual(actual, result);
  }
});

Deno.test("адаптер отклоняет противоречивый статус выдачи и путь PNG чужой колоды", async () => {
  const {
    category,
    request,
    invalidResponses,
    randomRequest,
    invalidRandomResponse,
    rejection,
  } = draw;
  for (const response of invalidResponses) {
    await assertRpc(
      request,
      response,
      () =>
        assert.rejects(
          () => drawCard(userId, deckId, updateId, category),
          rejection,
        ),
    );
  }
  await assertRpc(
    randomRequest,
    invalidRandomResponse,
    () =>
      assert.rejects(() => drawCard(userId, deckId, updateId, null), rejection),
  );
});

Deno.test("адаптер перезапускает указанную категорию и различает восстановление и пропуск", async () => {
  const { category, request, outcomes } = restart;
  for (const response of outcomes) {
    const actual = await assertRpc(
      request,
      response,
      () => restartCategory(userId, deckId, updateId, category),
    );
    assert.equal(actual, response);
  }
});

Deno.test("адаптер отклоняет невалидное число восстановленных карт", async () => {
  const { category, request, invalidResponses, rejection } = restart;
  for (const response of invalidResponses) {
    await assertRpc(
      request,
      response,
      () =>
        assert.rejects(
          () => restartCategory(userId, deckId, updateId, category),
          rejection,
        ),
    );
  }
});

const versionChecks = [
  { ...resetVersion, read: readResetVersion },
  { ...resetEpoch, read: readCardResetEpoch },
];

for (
  const { title, read, request, outcomes, invalidVersion, rejection }
    of versionChecks
) {
  Deno.test(title, async () => {
    for (const response of outcomes) {
      const result = await assertRpc(
        request,
        response,
        () => read(userId, deckId),
      );
      assert.equal(result, response);
    }
    await assertRpc(
      request,
      invalidVersion,
      () => assert.rejects(() => read(userId, deckId), rejection),
    );
  });
}

Deno.test("адаптер передаёт версию или явный null, читает вектор сброса и различает устаревший запрос", async () => {
  const { outcomes, invalid, rejection } = reset;
  for (const { entryVersion, request, response } of outcomes) {
    const result = await assertRpc(
      request,
      response,
      () => resetCardProgress(userId, deckId, updateId, entryVersion),
    );
    assert.deepEqual(result, response);
  }
  const { entryVersion, request, response } = invalid;
  await assertRpc(
    request,
    response,
    () =>
      assert.rejects(
        () => resetCardProgress(userId, deckId, updateId, entryVersion),
        rejection,
      ),
  );
});

Deno.test("адаптер принимает только логический ответ о доступности доставки", async () => {
  const { request, outcomes, invalid, rejection } = delivery;
  const check = () => canDeliverCardUpdate(userId, deckId, updateId);
  for (const response of outcomes) {
    assert.equal(await assertRpc(request, response, check), response);
  }
  await assertRpc(request, invalid, () => assert.rejects(check, rejection));
});
