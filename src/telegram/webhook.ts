import { timingSafeEqual } from "node:crypto";

import { ALLOW_POST_HEADERS, HTTP_METHOD, HTTP_STATUS } from "../lib/http.ts";
import { isRecord, isSafeInteger } from "../lib/validation.ts";
import {
  MENU_CALLBACK,
  MENU_COPY,
  MENU_DRAW_CALLBACKS,
  MENU_SCREEN,
} from "../services/menu.constants.ts";
import {
  type MenuMessage,
  type MenuScreen,
  readResetAction,
  renderMenu,
  renderResetPrompt,
  renderResetResult,
  resolveDeck,
} from "../services/menu.ts";
import type { DeckId } from "../types/deck.ts";
import { EMPTY_STRING, TELEGRAM_COPY } from "./constants.ts";
import {
  CALLBACK_QUERY_UPDATE_TYPE,
  HELP_COMMAND,
  MESSAGE_UPDATE_TYPE,
  RESET_COMMAND,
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
const { BACK, RESET_CONFIRM } = MENU_CALLBACK;
const { resetPrompt } = MENU_COPY;
const { INTRO, MAIN, HELP } = MENU_SCREEN;
const { drawUnavailable, staleReset } = TELEGRAM_COPY;
const encoder = new TextEncoder();

export interface WebhookDependencies {
  secret: string;
  ownerId?: number;
  registerStart: (
    userId: number,
    deckId: DeckId,
    updateId: number,
  ) => Promise<boolean>;
  readStartVersion: (userId: number, deckId: DeckId) => Promise<string | null>;
  resetStart: (
    userId: number,
    deckId: DeckId,
    entryVersion: string,
  ) => Promise<boolean>;
  sendMessage: (chatId: number, message: MenuMessage) => Promise<void>;
  editMessage: (
    chatId: number,
    messageId: number,
    message: MenuMessage,
  ) => Promise<void>;
  answerCallback: (queryId: string, text?: string) => Promise<void>;
}

function respond(status: number, headers?: HeadersInit): Response {
  return new Response(null, { status, headers });
}

export function createWebhookHandler(
  {
    secret,
    ownerId,
    registerStart,
    readStartVersion,
    resetStart,
    sendMessage,
    editMessage,
    answerCallback,
  }: WebhookDependencies,
) {
  const expectedSecret = encoder.encode(secret);
  const { length: expectedSecretLength } = expectedSecret;

  async function confirmReset(
    userId: number,
    deckId: DeckId,
    entryVersion: string | undefined,
  ): Promise<boolean> {
    if (entryVersion !== undefined) {
      const isEntryDeleted = await resetStart(userId, deckId, entryVersion);
      if (isEntryDeleted) return true;
    }
    const currentVersion = await readStartVersion(userId, deckId);
    return currentVersion === null;
  }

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
    let message: MenuMessage | undefined;
    if (type === MESSAGE_UPDATE_TYPE) {
      const { command } = event;
      if (command === HELP_COMMAND) screen = HELP;
      if (command === START_COMMAND) {
        const isFirstStart = await registerStart(userId, deckId, updateId)
          .catch(() => undefined);
        if (isFirstStart === undefined) return respond(SERVICE_UNAVAILABLE);
        screen = isFirstStart ? INTRO : MAIN;
      }
      if (command === RESET_COMMAND) {
        const entryVersion = await readStartVersion(userId, deckId)
          .catch(() => undefined);
        if (entryVersion === undefined) return respond(SERVICE_UNAVAILABLE);
        message = renderResetPrompt(entryVersion);
      }
    }

    try {
      let confirmation: Promise<void> | undefined;
      if (type === CALLBACK_QUERY_UPDATE_TYPE) {
        const { queryId, action, messageId, messageText } = event;
        const resetAction = readResetAction(action);
        const isResetPrompt = messageId !== undefined &&
          messageText === resetPrompt;
        if (resetAction && isResetPrompt) {
          const { type: resetType, entryVersion } = resetAction;
          const isConfirmed = resetType === RESET_CONFIRM;
          const isResetComplete = isConfirmed
            ? await confirmReset(userId, deckId, entryVersion)
              .catch(() => undefined)
            : true;
          const isStale = isResetComplete === false;
          const resetAnswer = answerCallback(
            queryId,
            isStale ? staleReset : undefined,
          )
            .catch(() => undefined);
          if (!isResetComplete) {
            await resetAnswer;
            return respond(isStale ? OK : SERVICE_UNAVAILABLE);
          }
          await Promise.all([
            editMessage(
              userId,
              messageId,
              renderResetResult(deckId, isConfirmed),
            ),
            resetAnswer,
          ]);
          return respond(OK);
        }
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
        sendMessage(userId, message ?? renderMenu(deckId, screen)),
        confirmation,
      ]);
      return respond(OK);
    } catch {
      return respond(BAD_GATEWAY);
    }
  };
}
