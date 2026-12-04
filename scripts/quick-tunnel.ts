import type { Readable } from "node:stream";
import { setTimeout as delay } from "node:timers/promises";

import { HTTP_STATUS } from "../src/lib/http.ts";
import {
  CLOUDFLARED_COMMAND,
  DEV_RUNNER_COPY,
  EMPTY_STRING,
  LAST_SERVER_ERROR_STATUS,
  PROCESS_EVENT,
  QUICK_TUNNEL_COPY,
  STARTUP_TIMEOUT_MS,
  SUCCESS_EXIT_CODE,
  TUNNEL_LOG_MESSAGES,
  TUNNEL_LOG_TAIL_LENGTH,
  TUNNEL_PROVISIONING_NETWORK_PATTERN,
  TUNNEL_PROVISIONING_RESPONSE_PATTERN,
  TUNNEL_PROVISIONING_STATUS_PATTERN,
  TUNNEL_RETRY_DELAYS_MS,
  TUNNEL_URL_PATTERN,
  UNREFERENCED_DELAY_OPTIONS,
  UTF8,
} from "./dev-telegram.constants.ts";

const { data: dataEvent } = PROCESS_EVENT;
const { REQUEST_TIMEOUT, TOO_MANY_REQUESTS, INTERNAL_SERVER_ERROR } =
  HTTP_STATUS;
const { missingTunnelUrl, processExited } = DEV_RUNNER_COPY;
const { rateLimited, rejected, networkFailed, responseInvalid, retry } =
  QUICK_TUNNEL_COPY;

export interface QuickTunnelProcess {
  stdout: Readable;
  stderr: Readable;
  done: Promise<Error | null>;
  stop: () => Promise<void>;
}

interface QuickTunnelConnection {
  url: string;
  ended: Promise<Error>;
}

type WaitForRetry = (
  milliseconds: number,
  signal: AbortSignal,
) => Promise<void>;
const waitForRetry: WaitForRetry = (milliseconds, signal) =>
  delay(milliseconds, undefined, { signal });

export class QuickTunnelError extends Error {
  constructor(message: string, readonly isRetryable = false) {
    super(message);
  }
}

function describeTunnelFailure(
  output: string,
  error: Error | null,
): QuickTunnelError {
  const [, statusText] = output.match(TUNNEL_PROVISIONING_STATUS_PATTERN) ?? [];
  if (statusText !== undefined) {
    const status = Number(statusText);
    const isServerError = status >= INTERNAL_SERVER_ERROR &&
      status <= LAST_SERVER_ERROR_STATUS;
    const isRateLimited = status === TOO_MANY_REQUESTS;
    const isRetryable = isRateLimited || status === REQUEST_TIMEOUT ||
      isServerError;
    return new QuickTunnelError(
      isRateLimited ? rateLimited(status) : rejected(status),
      isRetryable,
    );
  }
  const isNetworkFailure = TUNNEL_PROVISIONING_NETWORK_PATTERN.test(output);
  if (isNetworkFailure) return new QuickTunnelError(networkFailed, true);

  const isInvalidResponse = TUNNEL_PROVISIONING_RESPONSE_PATTERN.test(output);
  if (isInvalidResponse) return new QuickTunnelError(responseInvalid, true);
  return new QuickTunnelError(
    error?.message ?? processExited(CLOUDFLARED_COMMAND, SUCCESS_EXIT_CODE),
  );
}

async function observeConnection(
  { stdout, stderr, done }: QuickTunnelProcess,
  signal: AbortSignal,
): Promise<QuickTunnelConnection> {
  const logs = [stdout, stderr].map((stream) => ({
    stream,
    tail: EMPTY_STRING,
  }));
  const reportedMessages = new Set<string>();
  const address = new Promise<string>((resolve) => {
    function handleLogChunk(log: (typeof logs)[number], chunk: string) {
      const { tail: previousTail } = log;
      const tail = `${previousTail}${chunk}`.slice(-TUNNEL_LOG_TAIL_LENGTH);
      log.tail = tail;
      for (const [pattern, message] of TUNNEL_LOG_MESSAGES) {
        if (reportedMessages.has(message) || !pattern.test(tail)) continue;
        reportedMessages.add(message);
        console.log(message);
      }
      const [, url] = tail.match(TUNNEL_URL_PATTERN) ?? [];
      if (url !== undefined) resolve(url);
    }

    for (const log of logs) {
      const { stream } = log;
      stream.setEncoding(UTF8).on(
        dataEvent,
        (chunk: string) => handleLogChunk(log, chunk),
      );
    }
  });
  const ended = done.then((error) =>
    describeTunnelFailure(logs.map(({ tail }) => tail).join(), error)
  );
  const timer = new AbortController();
  const timeout = delay(STARTUP_TIMEOUT_MS, undefined, {
    ...UNREFERENCED_DELAY_OPTIONS,
    signal: AbortSignal.any([signal, timer.signal]),
  }).then(() => {
    throw new QuickTunnelError(missingTunnelUrl);
  });
  try {
    const url = await Promise.race([
      address,
      timeout,
      ended.then((error) => {
        throw error;
      }),
    ]);
    return { url, ended };
  } finally {
    timer.abort();
  }
}

export async function startQuickTunnel(
  start: () => QuickTunnelProcess,
  signal: AbortSignal,
  wait: WaitForRetry = waitForRetry,
): Promise<QuickTunnelConnection> {
  let failedAttempts = 0;
  while (true) {
    signal.throwIfAborted();
    const tunnel = start();
    const { stop } = tunnel;
    try {
      return await observeConnection(tunnel, signal);
    } catch (error) {
      await stop();
      signal.throwIfAborted();
      if (!(error instanceof QuickTunnelError)) throw error;
      const { isRetryable, message } = error;
      const milliseconds = TUNNEL_RETRY_DELAYS_MS.at(failedAttempts);
      if (!isRetryable || milliseconds === undefined) throw error;

      failedAttempts++;
      console.log(`${message} ${retry(milliseconds)}`);
      await wait(milliseconds, signal);
    }
  }
}
