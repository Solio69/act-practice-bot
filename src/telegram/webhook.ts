import { timingSafeEqual } from "node:crypto";

import { ALLOW_POST_HEADERS, HTTP_METHOD, HTTP_STATUS } from "../lib/http.ts";
import { isRecord, isString } from "../lib/validation.ts";
import {
  EMPTY_STRING,
  START_COMMAND_PATTERN,
  TELEGRAM_COPY,
} from "./constants.ts";
import { PRIVATE_CHAT_TYPE, WEBHOOK_SECRET_HEADER } from "./protocol.ts";

const { POST } = HTTP_METHOD;
const {
  BAD_GATEWAY,
  BAD_REQUEST,
  METHOD_NOT_ALLOWED,
  OK,
  SERVICE_UNAVAILABLE,
  UNAUTHORIZED,
} = HTTP_STATUS;
const { technicalReply } = TELEGRAM_COPY;
const encoder = new TextEncoder();

export interface WebhookDependencies {
  secret: string;
  checkDatabase: () => Promise<boolean>;
  sendMessage: (chatId: number, text: string) => Promise<void>;
}

function isSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value);
}

function startChatId(message: unknown): number | undefined {
  if (!isRecord(message)) return;
  const { text, chat } = message;
  if (!isRecord(chat)) return;

  const { id, type } = chat;
  const isPrivateChat = type === PRIVATE_CHAT_TYPE;
  const isValidChatId = isSafeInteger(id) && id > 0;
  const isStartCommand = isString(text) && START_COMMAND_PATTERN.test(text);
  if (isPrivateChat && isValidChatId && isStartCommand) return id;
}

function respond(status: number, headers?: HeadersInit): Response {
  return new Response(null, { status, headers });
}

export function createWebhookHandler(
  { secret, checkDatabase, sendMessage }: WebhookDependencies,
) {
  const expectedSecret = encoder.encode(secret);
  const { length: expectedSecretLength } = expectedSecret;

  return async (request: Request): Promise<Response> => {
    const { method, headers } = request;
    if (method !== POST) return respond(METHOD_NOT_ALLOWED, ALLOW_POST_HEADERS);

    const requestSecret = encoder.encode(
      headers.get(WEBHOOK_SECRET_HEADER) ?? EMPTY_STRING,
    );
    const { length } = requestSecret;
    const isComparable = length > 0 && length === expectedSecretLength;
    const isAuthorized = isComparable &&
      timingSafeEqual(requestSecret, expectedSecret);
    if (!isAuthorized) return respond(UNAUTHORIZED);

    const update: unknown = await request.json().catch(() => undefined);
    const isValidUpdate = isRecord(update) && isSafeInteger(update.update_id);
    if (!isValidUpdate) return respond(BAD_REQUEST);

    const { message } = update;
    const chatId = startChatId(message);
    if (chatId === undefined) return respond(OK);

    const isDatabaseReady = await checkDatabase().catch(() => false);
    if (!isDatabaseReady) return respond(SERVICE_UNAVAILABLE);

    try {
      await sendMessage(chatId, technicalReply);
      return respond(OK);
    } catch {
      return respond(BAD_GATEWAY);
    }
  };
}
