import { timingSafeEqual } from "node:crypto";

import { ALLOW_POST_HEADERS, HTTP_METHOD, HTTP_STATUS } from "../lib/http.ts";
import { isRecord, isSafeInteger } from "../lib/validation.ts";
import {
  MENU_CALLBACK,
  MENU_COPY,
  MENU_SCREEN,
} from "../services/menu.constants.ts";
import {
  type CardPhoto,
  type MenuMessage,
  readCategoryRestart,
  readDrawCategory,
  readResetAction,
  renderCardPhoto,
  renderCategoryRestartOffer,
  renderCategoryRestartResult,
  renderMenu,
  renderResetPrompt,
  renderResetResult,
  resolveDeck,
} from "../services/menu.ts";
import type {
  CardCategory,
  CardDrawResult,
  CardMenuState,
  IssuedCard,
} from "../types/card-catalog.ts";
import type { DeckId } from "../types/deck.ts";
import { EMPTY_STRING, TELEGRAM_COPY } from "./constants.ts";
import {
  CALLBACK_QUERY_UPDATE_TYPE,
  HELP_COMMAND,
  MESSAGE_UPDATE_TYPE,
  RESET_COMMAND,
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
const { ACTIVE_CARD, BACK, RESET_CONFIRM } = MENU_CALLBACK;
const { resetPrompt } = MENU_COPY;
const { INTRO, MAIN, HELP } = MENU_SCREEN;
const { staleReset } = TELEGRAM_COPY;
const encoder = new TextEncoder();

type MenuEvent = NonNullable<ReturnType<typeof readMenuEvent>>;
type MenuMessageEvent = Extract<
  MenuEvent,
  { type: typeof MESSAGE_UPDATE_TYPE }
>;
type MenuCallbackEvent = Extract<
  MenuEvent,
  { type: typeof CALLBACK_QUERY_UPDATE_TYPE }
>;
type ResetAction = NonNullable<ReturnType<typeof readResetAction>>;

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
  readMenuState: (userId: number, deckId: DeckId) => Promise<CardMenuState>;
  readActiveCard: (
    userId: number,
    deckId: DeckId,
  ) => Promise<IssuedCard | null>;
  drawCard: (
    userId: number,
    deckId: DeckId,
    updateId: number,
    category: CardCategory | null,
  ) => Promise<CardDrawResult>;
  restartCategory: (
    userId: number,
    deckId: DeckId,
    updateId: number,
    category: CardCategory,
  ) => Promise<number | null>;
  readCardImage: (path: string) => Promise<Blob>;
  sendCardPhoto: (chatId: number, photo: CardPhoto) => Promise<void>;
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
    readMenuState,
    readActiveCard,
    drawCard,
    restartCategory,
    readCardImage,
    sendCardPhoto,
    sendMessage,
    editMessage,
    answerCallback,
  }: WebhookDependencies,
) {
  const expectedSecret = encoder.encode(secret);
  const { length: expectedSecretLength } = expectedSecret;
  const tryReadMenuState = (userId: number, deckId: DeckId) =>
    readMenuState(userId, deckId).catch(() => undefined);

  async function respondWithCallbackAnswer(
    queryId: string,
    respondToAction: () => Promise<Response>,
    text?: string,
  ): Promise<Response> {
    const acknowledgment = answerCallback(queryId, text).catch(() => undefined);
    try {
      return await respondToAction();
    } finally {
      await acknowledgment;
    }
  }

  async function confirmReset(
    userId: number,
    deckId: DeckId,
    entryVersion: string | undefined,
  ): Promise<boolean> {
    const isEntryDeleted = entryVersion !== undefined &&
      await resetStart(userId, deckId, entryVersion);
    if (isEntryDeleted) return true;
    const currentVersion = await readStartVersion(userId, deckId);
    return currentVersion === null;
  }

  async function respondToMessage(
    { userId, command }: MenuMessageEvent,
    deckId: DeckId,
    updateId: number,
  ): Promise<Response> {
    if (command === HELP_COMMAND) {
      await sendMessage(userId, renderMenu(deckId, HELP));
      return respond(OK);
    }

    if (command === RESET_COMMAND) {
      const entryVersion = await readStartVersion(userId, deckId)
        .catch(() => undefined);
      if (entryVersion === undefined) return respond(SERVICE_UNAVAILABLE);
      await sendMessage(userId, renderResetPrompt(entryVersion));
      return respond(OK);
    }

    const state = await tryReadMenuState(userId, deckId);
    if (state === undefined) return respond(SERVICE_UNAVAILABLE);
    const isFirstStart = await registerStart(userId, deckId, updateId)
      .catch(() => undefined);
    if (isFirstStart === undefined) return respond(SERVICE_UNAVAILABLE);
    const screen = isFirstStart ? INTRO : MAIN;
    await sendMessage(userId, renderMenu(deckId, screen, state));
    return respond(OK);
  }

  async function respondToReset(
    { userId, queryId }: MenuCallbackEvent,
    deckId: DeckId,
    messageId: number,
    { type: resetType, entryVersion }: ResetAction,
  ): Promise<Response> {
    const isConfirmed = resetType === RESET_CONFIRM;
    const isResetComplete = isConfirmed
      ? await confirmReset(userId, deckId, entryVersion).catch(() => undefined)
      : true;
    const isStale = isResetComplete === false;
    return respondWithCallbackAnswer(queryId, async () => {
      if (!isResetComplete) return respond(isStale ? OK : SERVICE_UNAVAILABLE);
      const state = await tryReadMenuState(userId, deckId);
      if (state === undefined) return respond(SERVICE_UNAVAILABLE);
      await editMessage(
        userId,
        messageId,
        renderResetResult(deckId, isConfirmed, state),
      );
      return respond(OK);
    }, isStale ? staleReset : undefined);
  }

  function respondWithCard(
    { userId, queryId }: MenuCallbackEvent,
    deckId: DeckId,
    loadCard: () => Promise<CardDrawResult>,
  ): Promise<Response> {
    return respondWithCallbackAnswer(queryId, async () => {
      const result = await loadCard().catch(() => undefined);
      if (result === undefined) return respond(SERVICE_UNAVAILABLE);
      const { card, exhaustedCategory } = result;
      const isCardMissing = card === null;
      const isExhaustedChoice = isCardMissing && exhaustedCategory !== null;
      if (isExhaustedChoice) {
        await sendMessage(
          userId,
          renderCategoryRestartOffer(deckId, exhaustedCategory),
        );
      }
      if (isCardMissing) return respond(OK);
      const { deck_id: cardDeck, category, storage_path: path } = card;
      if (cardDeck !== deckId) return respond(SERVICE_UNAVAILABLE);
      const photo = await readCardImage(path);
      const isRestartAvailable = exhaustedCategory === category;
      await sendCardPhoto(
        userId,
        renderCardPhoto(deckId, category, photo, isRestartAvailable),
      );
      return respond(OK);
    });
  }

  function respondToCategoryRestart(
    { userId, queryId }: MenuCallbackEvent,
    deckId: DeckId,
    updateId: number,
    category: CardCategory,
  ): Promise<Response> {
    return respondWithCallbackAnswer(queryId, async () => {
      const count = await restartCategory(userId, deckId, updateId, category)
        .catch(() => undefined);
      if (count === undefined) return respond(SERVICE_UNAVAILABLE);
      if (count === null) return respond(OK);
      await sendMessage(
        userId,
        renderCategoryRestartResult(deckId, category, count),
      );
      return respond(OK);
    });
  }

  async function respondToCallback(
    event: MenuCallbackEvent,
    deckId: DeckId,
    updateId: number,
  ): Promise<Response> {
    const { userId, queryId, action, messageId, messageText } = event;
    const resetAction = readResetAction(action);
    const isResetPrompt = messageId !== undefined &&
      messageText === resetPrompt;
    if (resetAction && isResetPrompt) {
      return await respondToReset(event, deckId, messageId, resetAction);
    }
    const selection = readDrawCategory(action);
    if (selection !== undefined) {
      return await respondWithCard(
        event,
        deckId,
        () => drawCard(userId, deckId, updateId, selection),
      );
    }
    if (action === ACTIVE_CARD) {
      return await respondWithCard(
        event,
        deckId,
        async () => ({
          card: await readActiveCard(userId, deckId),
          exhaustedCategory: null,
        }),
      );
    }
    const categoryToRestart = readCategoryRestart(action);
    if (categoryToRestart !== undefined) {
      return await respondToCategoryRestart(
        event,
        deckId,
        updateId,
        categoryToRestart,
      );
    }
    if (action !== BACK) {
      await answerCallback(queryId);
      return respond(OK);
    }

    return respondWithCallbackAnswer(queryId, async () => {
      const state = await tryReadMenuState(userId, deckId);
      if (state === undefined) return respond(SERVICE_UNAVAILABLE);
      await sendMessage(userId, renderMenu(deckId, MAIN, state));
      return respond(OK);
    });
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
    try {
      return type === MESSAGE_UPDATE_TYPE
        ? await respondToMessage(event, deckId, updateId)
        : await respondToCallback(event, deckId, updateId);
    } catch {
      return respond(BAD_GATEWAY);
    }
  };
}
