import { HTTP_METHOD } from "../../src/lib/http.ts";
import {
  expectedBotApiMethod,
  jsonHeaders,
  secretHeader,
  testBotApiUrl,
  testBotToken,
  testWebhookSecret,
  webhookPath,
} from "./telegram.ts";

const { GET, POST } = HTTP_METHOD;
const { GET_ME, GET_WEBHOOK_INFO, SET_MY_COMMANDS, SET_WEBHOOK } =
  expectedBotApiMethod;
const publicWebhookOrigin = "https://example.trycloudflare.com";
const wrongBotUsername = "act_practice_dev_bot_other";
const expectedBotName = /act_practice_dev_bot/;
const allowedUpdates = ["message", "callback_query"];
const privateScope = "all_private_chats";
const startCommand = "start";
const helpCommand = "help";
const resetCommand = "reset";
const startDescription = "Главное меню";
const helpDescription = "Что такое ACT";
const resetDescription = "Сбросить прогресс";
const otherWebhookOrigin = "https://different.trycloudflare.com";
const differentWebhookError = /Telegram вернул другой адрес/;
const commandsRejectedError = /Telegram не подтвердил настройку меню команд/;
const authorizationHeader = "authorization";
const extraAuthorization = "local-key";
const webhookQuery = "?query=1";
const unrelatedApiPath = "/rest/v1/users";
const testTokenKey = "TELEGRAM_BOT_TOKEN";
const testSecretKey = "TELEGRAM_WEBHOOK_SECRET";
const previousSecret = "previous-webhook-secret";
const timingRequestHeader = "x-act-dev-proxy-received-at";
const timingReplyHeader = "x-act-dev-start-timing";
const proxyStartedAt = 1_800_000_000_421;
const proxyBody = "{}";
const proxyUpstreamStatus = 200;
const proxyContentType = "application/json";
const proxyTimingSample = {
  webhook_age_ms: 421,
  edge_ms: 25,
  access_ms: 3,
  register_ms: 2,
  menu_ms: 5,
  telegram_ms: 10,
  result: "first",
};

export const proxyTiming = {
  requestHeader: timingRequestHeader,
  replyHeader: timingReplyHeader,
  proxyStartedAt,
  proxyBody,
  incomingMarker: "spoof-marker",
  expectedMarker: String(proxyStartedAt),
  target: "http://127.0.0.1:55321/functions/v1/telegram-webhook",
  expectedMethod: POST,
  status: proxyUpstreamStatus,
  contentType: proxyContentType,
  logPrefix: "DEV /start ",
  sample: proxyTimingSample,
  extraField: { ...proxyTimingSample, message: "not-for-diagnostics" },
  forwardStarted: 10,
  headersArrived: 24,
  bodyRead: 42,
  fullRoundtrip: 32,
  writeFailure: new Error("terminal write failed"),
};
const envLineBreak = "\n";
const tokenAssignment = `${testTokenKey}=${testBotToken}`;
const newSecretAssignment = `${testSecretKey}=${testWebhookSecret}`;

export const duplicateSecretEnv = {
  input:
    `${tokenAssignment}${envLineBreak}${testSecretKey}=${previousSecret}${envLineBreak}${testSecretKey}=${envLineBreak}`,
  expected:
    `${tokenAssignment}${envLineBreak}${newSecretAssignment}${envLineBreak}${newSecretAssignment}${envLineBreak}`,
};

const webhookUrl = `${publicWebhookOrigin}${webhookPath}`;

const readyLine =
  "🚀 Бот @act_practice_dev_bot готов. Отправь ему /start в Telegram.";
const emptyCatalogLine = "⚠️ Карты ещё не загружены";
const unreadableCatalogLine = "⚠️ Не удалось проверить каталог карт";
const coloredReadyLine = `\x1b[1;32m${readyLine}\x1b[0m`;
const noTerminalEnvironment = {};
export const nonTerminalReadiness = {
  isTerminal: false,
  env: noTerminalEnvironment,
};
const disabledColor = "1";
const dumbTerminal = "dumb";

export const terminalReadinessCases = [
  {
    title: "интерактивный терминал показывает жирную зелёную строку",
    isTerminal: true,
    env: noTerminalEnvironment,
    expected: [coloredReadyLine],
  },
  {
    title: "перенаправленный stdout сохраняет обычный текст при FORCE_COLOR",
    isTerminal: false,
    env: { FORCE_COLOR: disabledColor },
    expected: [readyLine],
  },
  {
    title: "NO_COLOR отключает ANSI",
    isTerminal: true,
    env: { NO_COLOR: disabledColor },
    expected: [readyLine],
  },
  {
    title: "NODE_DISABLE_COLORS отключает ANSI",
    isTerminal: true,
    env: { NODE_DISABLE_COLORS: disabledColor },
    expected: [readyLine],
  },
  {
    title: "TERM=dumb отключает ANSI",
    isTerminal: true,
    env: { TERM: dumbTerminal },
    expected: [readyLine],
  },
];

export const beforeCatalogCheck = [readyLine];
export const startupTiming = {
  startedAt: 13,
  registrationConfirmedAt: 61,
  output: ["DEV запуск до готовности 48 мс", readyLine],
};
export const beforeRegistration = { lines: [], reads: 0 };
export const failedRegistration = new Error("webhook registration failed");

export const readinessCatalogCases = [
  {
    title: "пустой каталог показывает предупреждение после готовности",
    result: false,
    expected: [readyLine, emptyCatalogLine],
  },
  {
    title:
      "ошибка чтения оставляет готовность и печатает отдельное предупреждение",
    result: new Error("catalog probe failed"),
    expected: [readyLine, unreadableCatalogLine],
  },
];
export const wrongBot = {
  endpoint: `${testBotApiUrl}${GET_ME}`,
  response: { ok: true, result: { username: wrongBotUsername } },
  error: expectedBotName,
};

const setWebhookUrl = `${testBotApiUrl}${SET_WEBHOOK}`;
const getWebhookInfoUrl = `${testBotApiUrl}${GET_WEBHOOK_INFO}`;
const setMyCommandsUrl = `${testBotApiUrl}${SET_MY_COMMANDS}`;
const webhookRequests = [
  {
    url: setWebhookUrl,
    method: POST,
    body: {
      url: webhookUrl,
      secret_token: testWebhookSecret,
      allowed_updates: allowedUpdates,
    },
  },
  { url: getWebhookInfoUrl, method: POST, body: {} },
];
const successResponse = { ok: true, result: true };
const responses = {
  [setWebhookUrl]: successResponse,
  [getWebhookInfoUrl]: { ok: true, result: { url: webhookUrl } },
  [setMyCommandsUrl]: successResponse,
};

const commandsRequest = {
  url: setMyCommandsUrl,
  method: POST,
  body: {
    commands: [
      { command: startCommand, description: startDescription },
      { command: helpCommand, description: helpDescription },
      { command: resetCommand, description: resetDescription },
    ],
    scope: { type: privateScope },
  },
};
const registrationRequests = [commandsRequest, ...webhookRequests];

export const registration = {
  webhookUrl,
  responses,
  requests: registrationRequests,
};

export const differentWebhook = {
  webhookUrl,
  responses: {
    ...responses,
    [getWebhookInfoUrl]: {
      ok: true,
      result: { url: `${otherWebhookOrigin}${webhookPath}` },
    },
  },
  requests: registrationRequests,
  error: differentWebhookError,
};

export const commandsRejected = {
  webhookUrl,
  responses: { ...responses, [setMyCommandsUrl]: { ok: true, result: false } },
  requests: [commandsRequest],
  error: commandsRejectedError,
};

const forwardedHeaders = { ...jsonHeaders, [secretHeader]: testWebhookSecret };
const proxyHeaders = {
  ...forwardedHeaders,
  [authorizationHeader]: extraAuthorization,
};
export const proxyRequests = {
  allowed: { method: POST, url: webhookPath, headers: proxyHeaders },
  expectedHeaders: forwardedHeaders,
  rejected: [
    { method: GET, url: webhookPath, headers: proxyHeaders },
    {
      method: POST,
      url: `${webhookPath}${webhookQuery}`,
      headers: proxyHeaders,
    },
    { method: POST, url: unrelatedApiPath, headers: proxyHeaders },
  ],
  rejectedResult: null,
};
