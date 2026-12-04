import assert from "node:assert/strict";
import { once } from "node:events";
import { PassThrough } from "node:stream";

import { startQuickTunnel } from "../../scripts/quick-tunnel.ts";
import {
  cancelledDuringWait,
  permanentFailure,
  rateLimitExhausted,
  retryAfterPartialServiceUrl,
  retryAfterRateLimit,
  streamFinishedEvent,
  type TunnelAttempt,
} from "../fixtures/quick-tunnel.ts";

type Step = { start: number } | { wait: number } | { stop: number };

function finishStream(stream: PassThrough, chunks: readonly string[]) {
  for (const chunk of chunks) stream.write(chunk);
  stream.end();
}

function mockTunnel(attempts: readonly TunnelAttempt[], onWait?: () => void) {
  const steps: Step[] = [];
  let started = 0;

  const start = () => {
    const attempt = attempts[started];
    assert.ok(attempt);
    const { stdout: stdoutChunks, stderr: stderrChunks, exitMessage } = attempt;
    const index = ++started;
    steps.push({ start: index });
    const stdout = new PassThrough();
    const stderr = new PassThrough();
    const { promise: done, resolve: finish } = Promise.withResolvers<
      Error | null
    >();
    const streams = [stdout, stderr];

    const finishAfterStreams = (message: string) =>
      Promise.all(streams.map((stream) => once(stream, streamFinishedEvent)))
        .then(() => finish(new Error(message)));
    if (exitMessage) void finishAfterStreams(exitMessage);
    queueMicrotask(() => {
      finishStream(stdout, stdoutChunks);
      finishStream(stderr, stderrChunks);
    });

    const stop = () => {
      steps.push({ stop: index });
      finish(null);
      return Promise.resolve();
    };
    return { stdout, stderr, done, stop };
  };

  const wait = (milliseconds: number, signal: AbortSignal) => {
    steps.push({ wait: milliseconds });
    onWait?.();
    return signal.aborted ? Promise.reject(signal.reason) : Promise.resolve();
  };

  return { start, steps, wait };
}

Deno.test("Quick Tunnel повторяет запрос после HTTP 429 и очищает предыдущую попытку", async () => {
  const { attempts, steps, url } = retryAfterRateLimit;
  const { start, steps: actualSteps, wait } = mockTunnel(attempts);
  const { signal } = new AbortController();

  const { url: actualUrl } = await startQuickTunnel(start, signal, wait);

  assert.equal(actualUrl, url);
  assert.deepEqual(actualSteps, steps);
});

Deno.test("Quick Tunnel прекращает повторы и сообщает последний HTTP-статус", async () => {
  const { attempts, steps, error, privateDetails } = rateLimitExhausted;
  const { start, steps: actualSteps, wait } = mockTunnel(attempts);
  const { signal } = new AbortController();

  await assert.rejects(startQuickTunnel(start, signal, wait), (failure) => {
    assert.ok(failure instanceof Error);
    const { message } = failure;
    assert.match(message, error);
    assert.ok(!message.includes(privateDetails));
    return true;
  });
  assert.deepEqual(actualSteps, steps);
});

Deno.test("Quick Tunnel ждёт выданный адрес после ошибки запроса", async () => {
  const { attempts, steps, url } = retryAfterPartialServiceUrl;
  const { start, steps: actualSteps, wait } = mockTunnel(attempts);
  const { signal } = new AbortController();

  const { url: actualUrl } = await startQuickTunnel(start, signal, wait);

  assert.equal(actualUrl, url);
  assert.deepEqual(actualSteps, steps);
});

Deno.test("Quick Tunnel сразу сообщает о постоянной ошибке HTTP 403", async () => {
  const { attempts, steps, error } = permanentFailure;
  const { start, steps: actualSteps, wait } = mockTunnel(attempts);
  const { signal } = new AbortController();

  await assert.rejects(startQuickTunnel(start, signal, wait), error);
  assert.deepEqual(actualSteps, steps);
});

Deno.test("остановка DEV во время паузы отменяет следующую попытку туннеля", async () => {
  const { attempts, steps, reason } = cancelledDuringWait;
  const controller = new AbortController();
  const { signal } = controller;
  const { start, steps: actualSteps, wait } = mockTunnel(
    attempts,
    () => controller.abort(reason),
  );

  await assert.rejects(startQuickTunnel(start, signal, wait), reason);
  assert.deepEqual(actualSteps, steps);
});
