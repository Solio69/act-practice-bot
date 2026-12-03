import { timingSafeEqual } from "node:crypto";

import { ALLOW_POST_HEADERS, HTTP_METHOD, HTTP_STATUS } from "../lib/http.ts";
import { isRecord, isSafeInteger } from "../lib/validation.ts";
import {
  MENU_CALLBACK,
  MENU_DRAW_CALLBACKS,
  MENU_SCREEN,
} from "../services/menu.constants.ts";
import {
  type MenuMessage,
  type MenuScreen,
  renderMenu,
  resolveDeck,
} from "../services/menu.ts";
import type { DeckId } from "../types/deck.ts";
import { EMPTY_STRING, TELEGRAM_COPY } from "./constants.ts";
import {
  CALLBACK_QUERY_UPDATE_TYPE,
  HELP_COMMAND,
  MESSAGE_UPDATE_TYPE,
  START_COMMAND,
  WEBHOOK_SECRET_HEADER,
} from "./protocol.ts";
import { readMenuEvent } from "./updates.ts";

const { POST } = HTTP_METHOD;
const {
  BAD_GATEWAY,
  BAD_REQUEST,
  METHOD_NOT_ALLOWED,
  OK,
  SERVICE_UNAVAILABLE,
  UNAUTHORIZED,
} = HTTP_STATUS;
const { BACK } = MENU_CALLBACK;
const { INTRO, MAIN, HELP } = MENU_SCREEN;
const { drawUnavailable } = TELEGRAM_COPY;
const encoder = new TextEncoder();

export interface WebhookDependencies {
  secret: string;
  ownerId?: number;
  registerStart: (
    userId: number,
    deckId: DeckId,
    updateId: number,
  ) => Promise<boolean>;
  sendMessage: (chatId: number, message: MenuMessage) => Promise<void>;
  answerCallback: (queryId: string, text?: string) => Promise<void>;
}

function respond(status: number, headers?: HeadersInit): Response {
  return new Response(null, { status, headers });
}

export function createWebhookHandler(
  { secret, ownerId, registerStart, sendMessage, answerCallback }:
    WebhookDependencies,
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
    if (!isRecord(update)) return respond(BAD_REQUEST);
    const { update_id: updateId } = update;
    const isValidUpdate = isSafeInteger(updateId) && updateId >= 0;
    if (!isValidUpdate) return respond(BAD_REQUEST);

    const event = readMenuEvent(update);
    if (!event) return respond(OK);

    const { userId, type } = event;
    const deckId = resolveDeck(userId, ownerId);
    let screen: MenuScreen = MAIN;
    if (type === MESSAGE_UPDATE_TYPE) {
      const { command } = event;
      if (command === HELP_COMMAND) screen = HELP;
      if (command === START_COMMAND) {
        const isFirstStart = await registerStart(userId, deckId, updateId)
          .catch(() => undefined);
        if (isFirstStart === undefined) return respond(SERVICE_UNAVAILABLE);
        screen = isFirstStart ? INTRO : MAIN;
      }
    }

    try {
      let confirmation: Promise<void> | undefined;
      if (type === CALLBACK_QUERY_UPDATE_TYPE) {
        const { queryId, action } = event;
        const isDrawAction = action !== undefined &&
          MENU_DRAW_CALLBACKS.has(action);
        const answer = answerCallback(
          queryId,
          isDrawAction ? drawUnavailable : undefined,
        );
        if (action !== BACK) {
          await answer;
          return respond(OK);
        }
        confirmation = answer.catch(() => undefined);
      }
      await Promise.all([
        sendMessage(userId, renderMenu(deckId, screen)),
        confirmation,
      ]);
      return respond(OK);
    } catch {
      return respond(BAD_GATEWAY);
    }
  };
}
