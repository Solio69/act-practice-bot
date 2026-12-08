import { Buffer } from "node:buffer";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server } from "node:http";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { parseEnv } from "node:util";

import {
  CLOSE_CONNECTION_HEADERS,
  CONTENT_TYPE_HEADER,
  HTTP_METHOD,
  HTTP_STATUS,
  JSON_HEADERS,
  REJECT_REDIRECTS,
} from "../src/lib/http.ts";
import { isRecord, isString } from "../src/lib/validation.ts";
import { callTelegramBotApi } from "../src/telegram/api.ts";
import {
  BOT_API_METHOD,
  type BotApiMethod,
  CALLBACK_QUERY_UPDATE_TYPE,
  MESSAGE_UPDATE_TYPE,
  TELEGRAM_ENV,
  WEBHOOK_SECRET_HEADER,
} from "../src/telegram/protocol.ts";
import {
  DEV_PROXY_RECEIVED_AT_HEADER,
  DEV_START_TIMING_HEADER,
} from "../src/telegram/start-timing.constants.ts";
import {
  readElapsedMilliseconds,
  readStartTiming,
  readTimingTick,
} from "../src/telegram/start-timing.ts";
import {
  registerAndReportDevReadiness,
  writeDevTiming,
} from "./dev-readiness.ts";
import {
  ABORT_LISTENER_OPTIONS,
  BASE64URL,
  BOT_TOKEN_PATTERN,
  CLOUDFLARED_BIN_ENV,
  CLOUDFLARED_COMMAND,
  DEV_BOT_USERNAME,
  DEV_COMMAND_MENU,
  DEV_RUNNER_COPY,
  DEV_START_TIMING_LOG_PREFIX,
  DNS_ERROR_CODES,
  EDGE_RUNTIME_ARGS,
  EDGE_RUNTIME_NAME,
  EDGE_URL,
  EMPTY_API_PAYLOAD,
  EMPTY_WEBHOOK_UPDATE,
  ENV_FILE,
  FAILURE_EXIT_CODE,
  FORCE_STOP_SIGNAL,
  FORWARDED_WEBHOOK_HEADERS,
  INTERACTIVE_SHUTDOWN_SIGNALS,
  LOCAL_PROBE_INTERVAL_MS,
  MAX_UPDATE_BYTES,
  PROCESS_EVENT,
  PROJECT_DIR,
  PROXY_HOST,
  PROXY_PORT,
  PROXY_WEBHOOK_URL,
  PUBLIC_PROBE_INTERVAL_MS,
  PUBLIC_TIMEOUT_MS,
  REQUEST_ITERATOR_OPTIONS,
  REQUEST_TIMEOUT_MS,
  SHUTDOWN_GRACE_PERIOD_MS,
  SHUTDOWN_SIGNALS,
  STARTUP_TIMEOUT_MS,
  STDIO,
  SUCCESS_EXIT_CODE,
  SUPABASE_START_STEPS,
  TELEGRAM_CHILD_ENV_KEYS,
  TUNNEL_ARGS,
  UNREFERENCED_DELAY_OPTIONS,
  UTF8,
  WEBHOOK_PATH,
  WEBHOOK_SECRET_BYTES,
  WEBHOOK_SECRET_ENV_LINE,
  WEBHOOK_SECRET_PATTERN,
} from "./dev-telegram.constants.ts";
import {
  createLoopbackTransport,
  resolveLocalSupabaseBinary,
} from "./local-supabase.ts";
import { QuickTunnelError, startQuickTunnel } from "./quick-tunnel.ts";

const { POST } = HTTP_METHOD;
const { BOT_TOKEN, WEBHOOK_SECRET } = TELEGRAM_ENV;
const { GET_ME, GET_WEBHOOK_INFO, SET_MY_COMMANDS, SET_WEBHOOK } =
  BOT_API_METHOD;
const { abort, close, error: errorEvent } = PROCESS_EVENT;
const { BAD_GATEWAY, BAD_REQUEST, NOT_FOUND, PAYLOAD_TOO_LARGE, UNAUTHORIZED } =
  HTTP_STATUS;
const {
  apiRejected,
  wrongBot,
  webhookRejected,
  differentWebhook,
  commandsRejected,
  missingToken,
  invalidSecret,
  processStartFailed,
  processExited,
  proxyPortUnavailable,
  waitingForDns,
  waitingForHttps,
  lastStatus: statusDetails,
  noResponse,
  startingSupabase,
  startingEdge,
  edgeUnavailable,
  edgeSecretRejected,
  proxyUnavailable,
  openingTunnel,
  checkingPublicRoute,
  publicRouteUnavailable,
  startFailed,
} = DEV_RUNNER_COPY;

class DevRunnerError extends Error {}

type RunningProcess = ReturnType<typeof runProcess>;
type StartProcess = typeof runProcess;
type ProxyRequest = Pick<IncomingMessage, "method" | "url" | "headers">;

interface RouteProbeOptions {
  headers?: Record<string, string>;
  timeoutMs?: number;
  intervalMs?: number;
  isPublic?: boolean;
  request?: typeof fetch;
}

function requestSignal(signal: AbortSignal): AbortSignal {
  return AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]);
}

async function telegramApi(
  token: string,
  method: BotApiMethod,
  body: Record<string, unknown>,
  signal: AbortSignal,
  request: typeof fetch,
): Promise<unknown> {
  try {
    return await callTelegramBotApi(
      token,
      method,
      body,
      requestSignal(signal),
      request,
    );
  } catch {
    signal.throwIfAborted();
    throw new DevRunnerError(apiRejected(method));
  }
}

export async function verifyDevBot(
  token: string,
  signal: AbortSignal,
  request: typeof fetch = fetch,
): Promise<void> {
  const bot = await telegramApi(
    token,
    GET_ME,
    EMPTY_API_PAYLOAD,
    signal,
    request,
  );
  const { username } = isRecord(bot) ? bot : {};
  if (username !== DEV_BOT_USERNAME) throw new DevRunnerError(wrongBot);
}

export async function registerWebhook(
  token: string,
  url: string,
  secret: string,
  signal: AbortSignal,
  request: typeof fetch = fetch,
): Promise<void> {
  const commandsResult = await telegramApi(
    token,
    SET_MY_COMMANDS,
    DEV_COMMAND_MENU,
    signal,
    request,
  );
  if (commandsResult !== true) throw new DevRunnerError(commandsRejected);

  const result = await telegramApi(
    token,
    SET_WEBHOOK,
    {
      url,
      secret_token: secret,
      allowed_updates: [MESSAGE_UPDATE_TYPE, CALLBACK_QUERY_UPDATE_TYPE],
    },
    signal,
    request,
  );
  if (result !== true) throw new DevRunnerError(webhookRejected);
  const webhook = await telegramApi(
    token,
    GET_WEBHOOK_INFO,
    EMPTY_API_PAYLOAD,
    signal,
    request,
  );
  const { url: registeredUrl } = isRecord(webhook) ? webhook : {};
  if (registeredUrl !== url) throw new DevRunnerError(differentWebhook);
}

export function getProxyHeaders(
  { method, url, headers }: ProxyRequest,
): Headers | null {
  const isWebhookRequest = method === POST && url === WEBHOOK_PATH;
  if (!isWebhookRequest) return null;

  const forwarded = new Headers();
  for (const name of FORWARDED_WEBHOOK_HEADERS) {
    const value = headers[name];
    if (isString(value)) forwarded.set(name, value);
  }
  return forwarded;
}

export function renderEnvWithWebhookSecret(
  envText: string,
  secret: string,
): string {
  const assignment = `${WEBHOOK_SECRET}=${secret}`;
  let isExistingAssignment = false;
  const updatedEnv = envText.replace(WEBHOOK_SECRET_ENV_LINE, () => {
    isExistingAssignment = true;
    return assignment;
  });
  return isExistingAssignment
    ? updatedEnv
    : `${envText.trimEnd()}\n${assignment}\n`;
}

async function readSettings() {
  const envText = await readFile(ENV_FILE, UTF8);
  const env = parseEnv(envText);
  const token = env[BOT_TOKEN];
  const isValidToken = isString(token) && BOT_TOKEN_PATTERN.test(token);
  if (!isValidToken) throw new DevRunnerError(missingToken);

  let secret = env[WEBHOOK_SECRET];
  const isInvalidSecret = !!secret &&
    !WEBHOOK_SECRET_PATTERN.test(secret);
  if (isInvalidSecret) throw new DevRunnerError(invalidSecret);

  if (!secret) {
    secret = randomBytes(WEBHOOK_SECRET_BYTES).toString(BASE64URL);
    await writeFile(ENV_FILE, renderEnvWithWebhookSecret(envText, secret));
  }

  return {
    token,
    secret,
    cloudflared: env[CLOUDFLARED_BIN_ENV] || process.env[CLOUDFLARED_BIN_ENV] ||
      CLOUDFLARED_COMMAND,
  };
}

function runProcess(
  name: string,
  executable: string,
  args: readonly string[],
  isService = false,
) {
  const env = { ...process.env };
  for (const name of TELEGRAM_CHILD_ENV_KEYS) delete env[name];

  const child = spawn(executable, args, {
    cwd: PROJECT_DIR,
    env,
    windowsHide: true,
    stdio: [...STDIO],
  });
  const done = new Promise<DevRunnerError | null>((complete) => {
    child.once(
      errorEvent,
      () => complete(new DevRunnerError(processStartFailed(name))),
    );
    child.once(close, (code) => {
      const isUnexpectedExit = isService || code !== SUCCESS_EXIT_CODE;
      const error = isUnexpectedExit
        ? new DevRunnerError(processExited(name, code))
        : null;
      complete(error);
    });
  });
  child.stdout.resume();
  child.stderr.resume();
  return { child, done };
}

async function stopChild(
  { child, done }: RunningProcess,
  isInteractiveInterrupt: boolean,
): Promise<void> {
  const { pid, exitCode, signalCode } = child;
  const isRunning = Boolean(pid) && exitCode === null && signalCode === null;
  if (!isRunning) return;

  const waitForExit = () =>
    Promise.race([
      done.then(() => true),
      delay(SHUTDOWN_GRACE_PERIOD_MS, false, UNREFERENCED_DELAY_OPTIONS),
    ]);
  if (isInteractiveInterrupt && await waitForExit()) return;

  child.kill();
  if (!await waitForExit()) child.kill(FORCE_STOP_SIGNAL);
}

interface DevWebhookForwardingOptions {
  headers: Headers;
  receivedAt: number | undefined;
  signal: AbortSignal;
  request: typeof fetch;
  now?: () => number;
}

export async function forwardDevWebhook(
  payload: Uint8Array<ArrayBuffer>,
  {
    headers,
    receivedAt,
    signal,
    request,
    now,
  }: DevWebhookForwardingOptions,
) {
  if (receivedAt === undefined) headers.delete(DEV_PROXY_RECEIVED_AT_HEADER);
  else headers.set(DEV_PROXY_RECEIVED_AT_HEADER, String(receivedAt));

  const startedAt = readTimingTick(now);
  const upstream = await request(EDGE_URL, {
    method: POST,
    headers,
    body: payload,
    redirect: REJECT_REDIRECTS,
    signal: requestSignal(signal),
  });
  const { headers: upstreamHeaders, status } = upstream;
  const contentType = upstreamHeaders.get(CONTENT_TYPE_HEADER);
  const body = Buffer.from(await upstream.arrayBuffer());
  const roundtrip = readElapsedMilliseconds(startedAt, now);
  const timing = readStartTiming(upstreamHeaders.get(DEV_START_TIMING_HEADER));
  const timingLine = timing && roundtrip !== undefined
    ? `${DEV_START_TIMING_LOG_PREFIX} ${
      JSON.stringify({
        http_status: status,
        edge_roundtrip_ms: roundtrip,
        ...timing,
      })
    }`
    : undefined;
  return { status, contentType, body, timingLine };
}

export function createDevWebhookProxy(
  signal: AbortSignal,
  localRequest: typeof fetch,
  writeLine?: (message: string) => void,
) {
  return createServer(async (request, response) => {
    const receivedAt = readTimingTick(Date.now);
    let timingLine: string | undefined;
    try {
      const headers = getProxyHeaders(request);
      if (!headers) {
        response.writeHead(NOT_FOUND).end();
        return;
      }

      const chunks: Buffer[] = [];
      let totalBytes = 0;
      for await (const chunk of request.iterator(REQUEST_ITERATOR_OPTIONS)) {
        totalBytes += chunk.length;
        if (totalBytes > MAX_UPDATE_BYTES) {
          response.writeHead(PAYLOAD_TOO_LARGE, CLOSE_CONNECTION_HEADERS).end();
          return;
        }
        chunks.push(chunk);
      }

      const forwarded = await forwardDevWebhook(
        Buffer.concat(chunks, totalBytes),
        { headers, receivedAt, signal, request: localRequest },
      );
      const { status, contentType, body } = forwarded;
      if (contentType) response.setHeader(CONTENT_TYPE_HEADER, contentType);
      response.writeHead(status).end(body);
      timingLine = forwarded.timingLine;
    } catch {
      response.writeHead(BAD_GATEWAY).end();
      return;
    }
    if (timingLine) writeDevTiming(timingLine, writeLine);
  });
}

function listenProxy(signal: AbortSignal, localRequest: typeof fetch) {
  const proxy = createDevWebhookProxy(signal, localRequest);
  const listening = new Promise<void>((ready, fail) => {
    proxy.once(
      errorEvent,
      () => fail(new DevRunnerError(proxyPortUnavailable)),
    );
    proxy.listen(PROXY_PORT, PROXY_HOST, ready);
  });
  return { proxy, listening };
}

async function waitForRoute(
  url: string,
  expectedStatus: number,
  description: string,
  signal: AbortSignal,
  {
    headers = {},
    timeoutMs = STARTUP_TIMEOUT_MS,
    intervalMs = LOCAL_PROBE_INTERVAL_MS,
    isPublic = false,
    request = fetch,
  }: RouteProbeOptions = {},
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastStatus: number | undefined;
  let isWaitingReported = false;
  let isDnsError = false;
  while (Date.now() < deadline) {
    signal.throwIfAborted();
    const response = await request(url, {
      method: POST,
      headers: { ...JSON_HEADERS, ...headers },
      body: EMPTY_WEBHOOK_UPDATE,
      redirect: REJECT_REDIRECTS,
      signal: requestSignal(signal),
    }).catch((error: unknown) => {
      const { cause } = isRecord(error) ? error : {};
      const { code } = isRecord(cause) ? cause : {};
      isDnsError = isString(code) && DNS_ERROR_CODES.includes(code);
      return undefined;
    });
    const { body, status } = response ?? {};
    await body?.cancel().catch(() => undefined);
    if (status === expectedStatus) return;
    if (status !== undefined) lastStatus = status;
    if (isPublic && !isWaitingReported) {
      isWaitingReported = true;
      console.log(isDnsError ? waitingForDns : waitingForHttps);
    }
    await delay(intervalMs, undefined, { signal });
  }
  const details = lastStatus === undefined
    ? noResponse
    : statusDetails(lastStatus);
  throw new DevRunnerError(`${description}${details}`);
}

async function startSupabase(
  start: StartProcess,
  signal: AbortSignal,
  stopped: Promise<void>,
  secret: string,
  request: typeof fetch,
): Promise<void> {
  const supabase = resolveLocalSupabaseBinary();

  console.log(startingSupabase);
  for (const [name, args] of SUPABASE_START_STEPS) {
    signal.throwIfAborted();
    const { done } = start(name, supabase, args);
    const error = await Promise.race([done, stopped]);
    signal.throwIfAborted();
    if (error) throw error;
  }

  console.log(startingEdge);
  start(EDGE_RUNTIME_NAME, supabase, EDGE_RUNTIME_ARGS, true);
  await waitForRoute(EDGE_URL, UNAUTHORIZED, edgeUnavailable, signal, {
    request,
  });
  await waitForRoute(EDGE_URL, BAD_REQUEST, edgeSecretRejected, signal, {
    request,
    headers: { [WEBHOOK_SECRET_HEADER]: secret },
  });
  await waitForRoute(
    PROXY_WEBHOOK_URL,
    UNAUTHORIZED,
    proxyUnavailable,
    signal,
    {
      request,
    },
  );
}

async function openPublicWebhook(
  start: StartProcess,
  cloudflared: string,
  shutdown: AbortController,
): Promise<string> {
  const { signal } = shutdown;
  console.log(openingTunnel);
  const { url: tunnelUrl, ended } = await startQuickTunnel(() => {
    const running = start(CLOUDFLARED_COMMAND, cloudflared, TUNNEL_ARGS);
    const { child: { stdout, stderr }, done } = running;
    return { stdout, stderr, done, stop: () => stopChild(running, false) };
  }, signal);
  void ended.then((error) => shutdown.abort(error));
  const publicUrl = `${tunnelUrl}${WEBHOOK_PATH}`;

  console.log(checkingPublicRoute);
  await waitForRoute(publicUrl, UNAUTHORIZED, publicRouteUnavailable, signal, {
    timeoutMs: PUBLIC_TIMEOUT_MS,
    intervalMs: PUBLIC_PROBE_INTERVAL_MS,
    isPublic: true,
  });
  return publicUrl;
}

async function main(): Promise<void> {
  const startedAt = readTimingTick();
  const shutdown = new AbortController();
  const { signal } = shutdown;
  const stopped = new Promise<void>((ready) =>
    signal.addEventListener(abort, () => ready(), ABORT_LISTENER_OPTIONS)
  );
  const children: RunningProcess[] = [];
  let isInterrupted = false;
  let isInteractiveInterrupt = false;
  let proxy: Server | undefined;
  let closeLoopbackTransport: (() => void) | undefined;

  function interrupt(name: NodeJS.Signals) {
    isInterrupted = true;
    isInteractiveInterrupt = INTERACTIVE_SHUTDOWN_SIGNALS.includes(name);
    shutdown.abort();
  }
  const start: StartProcess = (name, executable, args, isService = false) => {
    const running = runProcess(name, executable, args, isService);
    children.push(running);
    if (isService) void running.done.then((error) => shutdown.abort(error));
    return running;
  };

  for (const name of SHUTDOWN_SIGNALS) process.on(name, interrupt);
  try {
    const { request: localRequest, close } = createLoopbackTransport();
    closeLoopbackTransport = close;
    const { proxy: localProxy, listening } = listenProxy(signal, localRequest);
    proxy = localProxy;
    await listening;
    signal.throwIfAborted();
    const { token, secret, cloudflared } = await readSettings();
    await verifyDevBot(token, signal);

    await startSupabase(start, signal, stopped, secret, localRequest);
    const publicUrl = await openPublicWebhook(start, cloudflared, shutdown);
    await registerAndReportDevReadiness(
      () => registerWebhook(token, publicUrl, secret, signal),
      signal,
      { startedAt },
    );
    await stopped;
    signal.throwIfAborted();
  } catch (error) {
    if (isInterrupted) return;

    const failure = signal.reason ?? error;
    const isKnownFailure = failure instanceof DevRunnerError ||
      failure instanceof QuickTunnelError;
    console.error(
      isKnownFailure ? failure.message : startFailed,
    );
    process.exitCode = FAILURE_EXIT_CODE;
  } finally {
    shutdown.abort();
    closeLoopbackTransport?.();
    if (proxy?.listening) {
      proxy.close();
      proxy.closeAllConnections();
    }
    await Promise.all(
      children.map((child) => stopChild(child, isInteractiveInterrupt)),
    );
    for (const name of SHUTDOWN_SIGNALS) process.off(name, interrupt);
  }
}

if (import.meta.main) await main();
