import assert from "node:assert/strict";

import {
  createStartTiming,
  readStartTiming,
} from "../../src/telegram/start-timing.ts";
import {
  START_TIMING_RESULT,
  START_TIMING_STEP,
} from "../../src/telegram/start-timing.constants.ts";
import {
  invalidProxyMarkers,
  invalidTimingHeaders,
  recorder,
  timingClockFailure,
  withoutAge,
} from "../fixtures/start-timing.ts";

const { ACCESS, REGISTER } = START_TIMING_STEP;
const { REPEAT } = START_TIMING_RESULT;

Deno.test("замер сохраняет длительности успешного и отклонённого этапов", async () => {
  const {
    proxyReceivedAt,
    messageDate,
    edgeStartedAt,
    ticks,
    nominalStatus,
    stampHeader,
    responseBody,
    unavailable,
    accessResult,
    expected,
  } = recorder;
  const remainingTicks = [...ticks];
  const now = () => {
    const tick = remainingTicks.shift();
    assert.ok(tick !== undefined);
    return tick;
  };
  const timing = createStartTiming(
    proxyReceivedAt,
    messageDate,
    edgeStartedAt,
    now,
  );
  assert.ok(timing);
  assert.equal(
    await timing.measure(ACCESS, () => Promise.resolve(accessResult)),
    accessResult,
  );
  await assert.rejects(
    timing.measure(REGISTER, () => Promise.reject(unavailable)),
    unavailable,
  );

  const response = timing.attach(
    new Response(responseBody, { status: nominalStatus }),
  );
  const { headers, status } = response;
  assert.equal(status, nominalStatus);
  assert.equal(await response.text(), responseBody);
  assert.deepEqual(readStartTiming(headers.get(stampHeader)), expected);
});

Deno.test("сбой часов не подменяет успешный результат операции или HTTP-ответ", async () => {
  const {
    proxyReceivedAt,
    messageDate,
    edgeStartedAt,
    accessResult,
    stampHeader,
  } = recorder;
  let isClockAvailable = true;
  const timing = createStartTiming(
    proxyReceivedAt,
    messageDate,
    edgeStartedAt,
    () => {
      if (!isClockAvailable) throw timingClockFailure;
      return edgeStartedAt;
    },
  );
  assert.ok(timing);

  const actual = await timing.measure(ACCESS, () => {
    isClockAvailable = false;
    return Promise.resolve(accessResult);
  });
  assert.equal(actual, accessResult);

  const response = new Response();
  assert.equal(timing.attach(response), response);
  assert.equal(response.headers.get(stampHeader), null);
});

Deno.test("неизвестное или будущее время сообщения сохраняет остальные замеры", () => {
  const {
    proxyReceivedAt,
    edgeStartedAt,
    end,
    messageDates,
    stampHeader,
    expected,
  } = withoutAge;
  for (const date of messageDates) {
    const timing = createStartTiming(
      proxyReceivedAt,
      date,
      edgeStartedAt,
      () => end,
    );
    assert.ok(timing);
    timing.setResult(REPEAT);
    const { headers } = timing.attach(new Response());
    assert.deepEqual(readStartTiming(headers.get(stampHeader)), expected);
  }
});

Deno.test("без корректного внутреннего маркера замер выключен", () => {
  const { messageDate, edgeStartedAt } = recorder;
  for (const marker of invalidProxyMarkers) {
    assert.equal(
      createStartTiming(marker, messageDate, edgeStartedAt),
      undefined,
    );
  }
});

Deno.test("прокси принимает только ожидаемые поля и значения замера", () => {
  const { encoded, expected } = recorder;
  assert.deepEqual(readStartTiming(encoded), expected);
  for (const header of invalidTimingHeaders) {
    assert.equal(readStartTiming(header), undefined);
  }
});
