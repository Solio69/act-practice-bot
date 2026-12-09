import assert from "node:assert/strict";

import { HTTP_STATUS } from "../../src/lib/http.ts";
import { createMenuState } from "../../src/lib/supabase/admin.ts";
import { createCardIssuanceState } from "../../src/lib/supabase/queries/card-issuance.ts";
import { createFavoriteState } from "../../src/lib/supabase/queries/favorites.ts";
import { issuanceAdapterCase } from "../fixtures/card-issuance.ts";

const { OK } = HTTP_STATUS;
const {
  apiUrl,
  serviceKey,
  userId,
  updateId,
  deckId,
  access,
  favorite,
  favoriteList,
  start,
  menu,
  active,
  draw,
  restart,
  resetVersion,
  reset,
  delivery,
} = issuanceAdapterCase;
const { ensureUserDeckAccess, registerStart } = createMenuState(
  apiUrl,
  serviceKey,
);
const {
  readMenuState,
  readActiveCard,
  drawCard,
  restartCategory,
  readResetVersion,
  resetCardProgress,
  canDeliverDeckResponse,
} = createCardIssuanceState(apiUrl, serviceKey);
const {
  readFavorite,
  setFavorite,
  readFavoriteView,
  removeSavedFavorite,
  activateSavedFavorite,
} = createFavoriteState(apiUrl, serviceKey);

async function assertRpc<T>(
  expectedRequest: typeof menu.request,
  response: unknown,
  action: () => Promise<T>,
  status: number = OK,
): Promise<T> {
  const originalFetch = globalThis.fetch;
  const requests: Parameters<typeof fetch>[] = [];
  globalThis.fetch = (...request) => {
    requests.push(request);
    return Promise.resolve(Response.json(response, { status }));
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

Deno.test("адаптер регистрирует пользователя по Telegram ID и возвращает доступ к колоде", async () => {
  const { request, outcomes } = access;
  for (const response of outcomes) {
    const result = await assertRpc(
      request,
      response,
      () => ensureUserDeckAccess(userId),
    );
    assert.equal(result, response);
  }
});

Deno.test("адаптер избранного различает состояние и пропуск события", async () => {
  const { scope, read, change, write, outcomes } = favorite;
  for (const response of outcomes) {
    assert.equal(
      await assertRpc(read, response, () => readFavorite(scope)),
      response,
    );
    assert.equal(
      await assertRpc(write, response, () => setFavorite(change)),
      response,
    );
  }
});

Deno.test("адаптер избранного отклоняет невалидный ответ и ошибку RPC", async () => {
  const {
    scope,
    read,
    change,
    write,
    invalidResponse,
    rejectedResponse,
    rejectedStatus,
    readError,
    writeError,
  } = favorite;
  await assert.rejects(
    () => assertRpc(read, invalidResponse, () => readFavorite(scope)),
    { message: readError },
  );
  await assert.rejects(
    () =>
      assertRpc(
        write,
        rejectedResponse,
        () => setFavorite(change),
        rejectedStatus,
      ),
    { message: writeError },
  );
});

Deno.test("адаптер снимка сохраняет точный порядок, активную карту и границы колоды", async () => {
  const {
    read,
    remove,
    activate,
    removal,
    response,
    entries,
    activeCardId,
    invalidActiveCardId,
    invalidResponses,
    readError,
  } = favoriteList;
  const load = () => readFavoriteView(userId, deckId);
  assert.deepEqual(
    await assertRpc(
      read,
      { entries: response, active_card_id: activeCardId },
      load,
    ),
    { entries, activeCardId },
  );
  assert.deepEqual(
    await assertRpc(read, { entries: [], active_card_id: null }, load),
    { entries: [], activeCardId: null },
  );
  assert.equal(await assertRpc(read, null, load), null);
  assert.equal(
    await assertRpc(remove, false, () => removeSavedFavorite(removal)),
    false,
  );
  assert.equal(
    await assertRpc(activate, true, () => activateSavedFavorite(removal)),
    true,
  );
  assert.equal(
    await assertRpc(activate, null, () => activateSavedFavorite(removal)),
    null,
  );
  await assert.rejects(
    () =>
      assertRpc(read, {
        entries: response,
        active_card_id: invalidActiveCardId,
      }, load),
    { message: readError },
  );
  for (const invalid of invalidResponses) {
    await assert.rejects(
      () => assertRpc(read, { entries: invalid, active_card_id: null }, load),
      {
        message: readError,
      },
    );
  }
});

Deno.test("адаптер доступа отклоняет ошибку RPC и ответ, отличный от boolean", async () => {
  const {
    request,
    invalidResponses,
    rejectedResponse,
    rejectedStatus,
    rejection,
  } = access;
  const checkedRead = () =>
    assert.rejects(() => ensureUserDeckAccess(userId), rejection);
  for (const response of invalidResponses) {
    await assertRpc(request, response, checkedRead);
  }
  await assertRpc(request, rejectedResponse, checkedRead, rejectedStatus);
});

Deno.test("адаптер старта различает подтверждённый повторный вход и подавленное действие", async () => {
  const { request, outcomes, invalidResponses, rejection } = start;
  const register = () => registerStart(userId, deckId, updateId);
  for (const { response, result } of outcomes) {
    assert.equal(await assertRpc(request, response, register), result);
  }
  for (const response of invalidResponses) {
    await assertRpc(
      request,
      response,
      () => assert.rejects(register, rejection),
    );
  }
});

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
  for (const { response, result } of outcomes) {
    const actual = await assertRpc(
      request,
      response,
      () => restartCategory(userId, deckId, updateId, category),
    );
    assert.equal(actual, result);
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

Deno.test("адаптер отличает версию запроса сброса от пустой и невалидной", async () => {
  const { request, outcomes, invalidVersion, rejection } = resetVersion;
  const read = () => readResetVersion(userId, deckId);
  for (const response of outcomes) {
    assert.equal(await assertRpc(request, response, read), response);
  }
  await assertRpc(
    request,
    invalidVersion,
    () => assert.rejects(read, rejection),
  );
});

Deno.test("адаптер передаёт версию или явный null, читает вектор сброса и различает устаревший запрос", async () => {
  const { outcomes, invalid, rejection } = reset;
  for (const { entryVersion, request, response, result } of outcomes) {
    const actual = await assertRpc(
      request,
      response,
      () => resetCardProgress(userId, deckId, updateId, entryVersion),
    );
    assert.deepEqual(actual, result);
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

Deno.test("адаптер отправляет явные null и различает итог доставки по событию или эпохе", async () => {
  const { cases } = delivery;
  for (const { request, response, updateId, resetVersion } of cases) {
    const check = () =>
      canDeliverDeckResponse(userId, deckId, updateId, resetVersion);
    assert.equal(await assertRpc(request, response, check), response);
  }
});

Deno.test("адаптер отклоняет невалидный ответ и ошибку проверки доставки", async () => {
  const { cases, invalid, rejectedResponse, rejectedStatus, rejection } =
    delivery;
  const [{ request, updateId, resetVersion }] = cases;
  const rejectedCheck = () =>
    assert.rejects(
      () => canDeliverDeckResponse(userId, deckId, updateId, resetVersion),
      rejection,
    );
  await assertRpc(request, invalid, rejectedCheck);
  await assertRpc(request, rejectedResponse, rejectedCheck, rejectedStatus);
});
