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
} = issuanceAdapterCase;
const { readMenuState, readActiveCard, drawCard, restartCategory } =
  createCardIssuanceState(apiUrl, serviceKey);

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
  const { method, body } = init;
  assert.equal(String(target), url);
  assert.equal(method, expectedMethod);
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

Deno.test("адаптер читает активную карту своей колоды и принимает её отсутствие", async () => {
  const { request, response, absent } = active;
  const read = () => readActiveCard(userId, deckId);
  assert.deepEqual(await assertRpc(request, response, read), response);
  assert.equal(await assertRpc(request, absent, read), absent);
});

Deno.test("адаптер отклоняет путь PNG другой колоды даже при верной колоде карты", async () => {
  const { request, wrongPath, rejection } = active;
  await assertRpc(
    request,
    wrongPath,
    () => assert.rejects(() => readActiveCard(userId, deckId), rejection),
  );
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
