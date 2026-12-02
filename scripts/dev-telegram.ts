import { Buffer } from "node:buffer";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { resolve } from "node:path";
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
import { isBotApiSuccess } from "../src/telegram/bot-api-response.ts";
import { botApiUrl } from "../src/telegram/bot-api-url.ts";
import {
  BOT_API_METHOD,
  type BotApiMethod,
  MESSAGE_UPDATE_TYPE,
  TELEGRAM_ENV,
  WEBHOOK_SECRET_HEADER,
} from "../src/telegram/protocol.ts";
import {
  ABORT_LISTENER_OPTIONS,
  BASE64URL,
  BOT_TOKEN_PATTERN,
  CLOUDFLARED_BIN_ENV,
  CLOUDFLARED_COMMAND,
  DEV_BOT_USERNAME,
  DEV_RUNNER_COPY,
  DNS_ERROR_CODES,
  EDGE_RUNTIME_ARGS,
  EDGE_RUNTIME_NAME,
  EDGE_URL,
  EMPTY_API_PAYLOAD,
  EMPTY_STRING,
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
  SUPABASE_BIN_DIRECTORY,
  SUPABASE_BINARY,
  SUPABASE_START_STEPS,
  TUNNEL_ARGS,
  TUNNEL_LOG_MESSAGES,
  TUNNEL_LOG_TAIL_LENGTH,
  TUNNEL_URL_PATTERN,
  UNREFERENCED_DELAY_OPTIONS,
  UTF8,
  WEBHOOK_PATH,
  WEBHOOK_SECRET_BYTES,
  WEBHOOK_SECRET_ENV_LINE,
  WEBHOOK_SECRET_PATTERN,
  WINDOWS_PLATFORM,
  WINDOWS_SUPABASE_BINARY,
} from "./dev-telegram.constants.ts";

const { POST } = HTTP_METHOD;
const { BOT_TOKEN, WEBHOOK_SECRET } = TELEGRAM_ENV;
const { GET_ME, GET_WEBHOOK_INFO, SET_WEBHOOK } = BOT_API_METHOD;
const { abort, data: dataEvent, error: errorEvent, exit } = PROCESS_EVENT;
const { BAD_GATEWAY, BAD_REQUEST, NOT_FOUND, PAYLOAD_TOO_LARGE, UNAUTHORIZED } =
  HTTP_STATUS;
const {
  apiRejected,
  wrongBot,
  webhookRejected,
  differentWebhook,
  missingToken,
  invalidSecret,
  processStartFailed,
  processExited,
  proxyPortUnavailable,
  waitingForDns,
  waitingForHttps,
  lastStatus: statusDetails,
  noResponse,
  missingTunnelUrl,
  startingSupabase,
  startingEdge,
  edgeUnavailable,
  edgeSecretRejected,
  proxyUnavailable,
  openingTunnel,
  checkingPublicRoute,
  publicRouteUnavailable,
  ready: readyMessage,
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
    const response = await request(
      botApiUrl(token, method),
      {
        method: POST,
        headers: JSON_HEADERS,
        body: JSON.stringify(body),
        redirect: REJECT_REDIRECTS,
        signal: requestSignal(signal),
      },
    );
    const { ok: isHttpSuccess } = response;
    const data: unknown = await response.json();
    const isAccepted = isHttpSuccess && isBotApiSuccess(data);
    if (isAccepted) {
      const { result } = data;
      return result;
    }
  } catch {
    signal.throwIfAborted();
  }
  throw new DevRunnerError(apiRejected(method));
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
  const result = await telegramApi(
    token,
    SET_WEBHOOK,
    {
      url,
      secret_token: secret,
      allowed_updates: [MESSAGE_UPDATE_TYPE],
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
  delete env[BOT_TOKEN];
  delete env[WEBHOOK_SECRET];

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
    child.once(exit, (code) => {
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

function listenProxy(signal: AbortSignal) {
  const proxy = createServer(async (request, response) => {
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

      const upstream = await fetch(EDGE_URL, {
        method: POST,
        headers,
        body: Buffer.concat(chunks, totalBytes),
        redirect: REJECT_REDIRECTS,
        signal: requestSignal(signal),
      });
      const { headers: upstreamHeaders, status } = upstream;
      const payload = Buffer.from(await upstream.arrayBuffer());
      const contentType = upstreamHeaders.get(CONTENT_TYPE_HEADER);
      if (contentType) response.setHeader(CONTENT_TYPE_HEADER, contentType);
      response.writeHead(status).end(payload);
    } catch {
      response.writeHead(BAD_GATEWAY).end();
    }
  });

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
  }: RouteProbeOptions = {},
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastStatus: number | undefined;
  let isWaitingReported = false;
  let isDnsError = false;
  while (Date.now() < deadline) {
    signal.throwIfAborted();
    const response = await fetch(url, {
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

function getTunnelUrl(
  { stdout, stderr }: RunningProcess["child"],
  signal: AbortSignal,
): Promise<string> {
  const reportedStatuses = new Set<string>();
  const url = new Promise<string>((ready) => {
    for (const stream of [stdout, stderr]) {
      let output = EMPTY_STRING;
      stream.setEncoding(UTF8).on(dataEvent, (chunk: string) => {
        output = `${output}${chunk}`.slice(-TUNNEL_LOG_TAIL_LENGTH);
        for (const [pattern, message] of TUNNEL_LOG_MESSAGES) {
          if (reportedStatuses.has(message) || !pattern.test(output)) continue;
          reportedStatuses.add(message);
          console.log(message);
        }
        const match = output.match(TUNNEL_URL_PATTERN);
        if (match) ready(match[0]);
      });
    }
  });
  const timeout = delay(STARTUP_TIMEOUT_MS, undefined, {
    ...UNREFERENCED_DELAY_OPTIONS,
    signal,
  })
    .then(() => {
      throw new DevRunnerError(missingTunnelUrl);
    });
  return Promise.race([url, timeout]);
}

async function startSupabase(
  start: StartProcess,
  signal: AbortSignal,
  stopped: Promise<void>,
  secret: string,
): Promise<void> {
  const isWindows = process.platform === WINDOWS_PLATFORM;
  const binary = isWindows ? WINDOWS_SUPABASE_BINARY : SUPABASE_BINARY;
  const supabase = resolve(SUPABASE_BIN_DIRECTORY, binary);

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
  await waitForRoute(EDGE_URL, UNAUTHORIZED, edgeUnavailable, signal);
  await waitForRoute(EDGE_URL, BAD_REQUEST, edgeSecretRejected, signal, {
    headers: { [WEBHOOK_SECRET_HEADER]: secret },
  });
  await waitForRoute(PROXY_WEBHOOK_URL, UNAUTHORIZED, proxyUnavailable, signal);
}

async function openPublicWebhook(
  start: StartProcess,
  cloudflared: string,
  signal: AbortSignal,
): Promise<string> {
  console.log(openingTunnel);
  const { child } = start(CLOUDFLARED_COMMAND, cloudflared, TUNNEL_ARGS, true);
  const tunnelUrl = await getTunnelUrl(child, signal);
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
  const shutdown = new AbortController();
  const { signal } = shutdown;
  const stopped = new Promise<void>((ready) =>
    signal.addEventListener(abort, () => ready(), ABORT_LISTENER_OPTIONS)
  );
  const children: RunningProcess[] = [];
  let isInterrupted = false;
  let isInteractiveInterrupt = false;
  let proxy: Server | undefined;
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
    const { proxy: localProxy, listening } = listenProxy(signal);
    proxy = localProxy;
    await listening;
    signal.throwIfAborted();
    const { token, secret, cloudflared } = await readSettings();
    await verifyDevBot(token, signal);

    await startSupabase(start, signal, stopped, secret);
    const publicUrl = await openPublicWebhook(start, cloudflared, signal);
    await registerWebhook(token, publicUrl, secret, signal);

    console.log(readyMessage);
    await stopped;
    signal.throwIfAborted();
  } catch (error) {
    if (isInterrupted) return;

    const failure = signal.reason ?? error;
    console.error(
      failure instanceof DevRunnerError ? failure.message : startFailed,
    );
    process.exitCode = FAILURE_EXIT_CODE;
  } finally {
    shutdown.abort();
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
