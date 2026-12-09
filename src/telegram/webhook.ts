import { timingSafeEqual } from "node:crypto";

import { ALLOW_POST_HEADERS, HTTP_METHOD, HTTP_STATUS } from "../lib/http.ts";
import { isRecord, isSafeInteger } from "../lib/validation.ts";
import { readFavoriteViewAction } from "../services/favorite-view.ts";
import { readFavoriteAction } from "../services/favorites.ts";
import {
  FAVORITE_COPY,
  FAVORITE_KEYBOARD_EDIT_ATTEMPTS,
  FAVORITE_VIEW_ACTION,
  FAVORITE_VIEW_COPY,
} from "../services/favorites.constants.ts";
import {
  MENU_CALLBACK,
  MENU_COPY,
  MENU_SCREEN,
} from "../services/menu.constants.ts";
import {
  type MenuMessage,
  readCategoryRestart,
  readDrawCategory,
  readResetAction,
  renderCardKeyboard,
  renderCardPhoto,
  renderCategoryRestartOffer,
  renderCategoryRestartResult,
  renderMenu,
  renderResetPrompt,
  renderResetResult,
  resolveDeck,
} from "../services/menu.ts";
import type {
  ActiveCardReadResult,
  CardCategory,
  CardDrawResult,
  CardMenuState,
  CardRemaining,
  IssuedCard,
} from "../types/card-catalog.ts";
import type { DeckId } from "../types/deck.ts";
import type {
  FavoriteCardChange,
  FavoriteCardScope,
  SavedFavoriteAction,
} from "../types/favorite-card.ts";
import { EMPTY_STRING, TELEGRAM_COPY } from "./constants.ts";
import {
  createFavoriteViewHandler,
  type FavoriteViewDependencies,
} from "./favorite-view.ts";
import {
  CALLBACK_QUERY_UPDATE_TYPE,
  HELP_COMMAND,
  MESSAGE_UPDATE_TYPE,
  RESET_COMMAND,
  START_COMMAND,
  WEBHOOK_SECRET_HEADER,
} from "./protocol.ts";
import {
  DEV_PROXY_RECEIVED_AT_HEADER,
  START_TIMING_RESULT,
  START_TIMING_STEP,
} from "./start-timing.constants.ts";
import {
  createStartTiming,
  readTimingTick,
  type StartTiming,
  type StartTimingStep,
} from "./start-timing.ts";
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
const { ACTIVE_CARD, BACK, DRAW_FAVORITE, FAVORITES, RESET_CONFIRM } =
  MENU_CALLBACK;
const { resetPrompt } = MENU_COPY;
const { INTRO, MAIN, HELP } = MENU_SCREEN;
const { staleReset } = TELEGRAM_COPY;
const { added, removed } = FAVORITE_COPY;
const { ACTIVATE } = FAVORITE_VIEW_ACTION;
const { activated } = FAVORITE_VIEW_COPY;
const { ACCESS, REGISTER, MENU, TELEGRAM } = START_TIMING_STEP;
const { FIRST, REPEAT, SUPPRESSED } = START_TIMING_RESULT;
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
type FavoriteAction = NonNullable<ReturnType<typeof readFavoriteAction>>;

interface CardResponse extends CardDrawResult {
  canDeliver: () => Promise<boolean>;
}

export interface WebhookDependencies extends FavoriteViewDependencies {
  secret: string;
  ensureUserDeckAccess: (userId: number) => Promise<boolean>;
  registerStart: (
    userId: number,
    deckId: DeckId,
    updateId: number,
  ) => Promise<boolean | null>;
  readResetVersion: (userId: number, deckId: DeckId) => Promise<string | null>;
  resetCardProgress: (
    userId: number,
    deckId: DeckId,
    updateId: number,
    entryVersion: string | null,
  ) => Promise<CardRemaining | null>;
  readMenuState: (userId: number, deckId: DeckId) => Promise<CardMenuState>;
  readActiveCard: (
    userId: number,
    deckId: DeckId,
  ) => Promise<ActiveCardReadResult>;
  canDeliverDeckResponse: (
    userId: number,
    deckId: DeckId,
    updateId: number | null,
    resetVersion: string | null,
  ) => Promise<boolean>;
  drawCard: (
    userId: number,
    deckId: DeckId,
    updateId: number,
    category: CardCategory | null,
  ) => Promise<CardDrawResult>;
  drawFavorite: (
    userId: number,
    deckId: DeckId,
    updateId: number,
  ) => Promise<IssuedCard | null>;
  restartCategory: (
    userId: number,
    deckId: DeckId,
    updateId: number,
    category: CardCategory,
  ) => Promise<number | null>;
  readFavorite: (scope: FavoriteCardScope) => Promise<boolean | null>;
  setFavorite: (change: FavoriteCardChange) => Promise<boolean | null>;
  activateSavedFavorite: (
    request: SavedFavoriteAction,
  ) => Promise<boolean | null>;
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

function measureStartStep<T>(
  timing: StartTiming | undefined,
  step: StartTimingStep,
  operation: () => Promise<T>,
): Promise<T> {
  return timing?.measure(step, operation) ?? operation();
}

export function createWebhookHandler(
  {
    secret,
    ensureUserDeckAccess,
    registerStart,
    readResetVersion,
    resetCardProgress,
    readMenuState,
    readActiveCard,
    canDeliverDeckResponse,
    drawCard,
    drawFavorite,
    restartCategory,
    readCardImage,
    readFavorite,
    setFavorite,
    readFavoriteView,
    removeSavedFavorite,
    activateSavedFavorite,
    sendCardPhoto,
    editCardPhoto,
    editCachedCardPhoto,
    editCardKeyboard,
    sendMessage,
    editMessage,
    answerCallback,
  }: WebhookDependencies,
) {
  const expectedSecret = encoder.encode(secret);
  const { length: expectedSecretLength } = expectedSecret;
  const readAvailableDeck = async (userId: number) =>
    resolveDeck(await ensureUserDeckAccess(userId));
  const tryReadMenuState = (userId: number, deckId: DeckId) =>
    readMenuState(userId, deckId).catch(() => undefined);
  const handleFavoriteView = createFavoriteViewHandler({
    readFavoriteView,
    removeSavedFavorite,
    readCardImage,
    sendCardPhoto,
    editCardPhoto,
    editCachedCardPhoto,
    editCardKeyboard,
    sendMessage,
  });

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

  async function respondToMessage(
    { userId, command }: MenuMessageEvent,
    deckId: DeckId,
    updateId: number,
    timing?: StartTiming,
  ): Promise<Response> {
    if (command === HELP_COMMAND) {
      await sendMessage(userId, renderMenu(deckId, HELP));
      return respond(OK);
    }

    if (command === RESET_COMMAND) {
      const entryVersion = await readResetVersion(userId, deckId)
        .catch(() => undefined);
      if (entryVersion === undefined) return respond(SERVICE_UNAVAILABLE);
      await sendMessage(userId, renderResetPrompt(deckId, entryVersion));
      return respond(OK);
    }

    const isFirstStart = await measureStartStep(
      timing,
      REGISTER,
      () => registerStart(userId, deckId, updateId),
    ).catch(() => undefined);
    if (isFirstStart === undefined) return respond(SERVICE_UNAVAILABLE);
    if (isFirstStart === null) {
      timing?.setResult(SUPPRESSED);
      return respond(OK);
    }
    timing?.setResult(isFirstStart ? FIRST : REPEAT);
    const state = await measureStartStep(
      timing,
      MENU,
      () => tryReadMenuState(userId, deckId),
    );
    if (state === undefined) return respond(SERVICE_UNAVAILABLE);
    const screen = isFirstStart ? INTRO : MAIN;
    const message = renderMenu(deckId, screen, state);
    await measureStartStep(
      timing,
      TELEGRAM,
      () => sendMessage(userId, message),
    );
    return respond(OK);
  }

  async function respondToReset(
    { userId, queryId }: MenuCallbackEvent,
    deckId: DeckId,
    messageId: number,
    updateId: number,
    reset: ResetAction,
  ): Promise<Response> {
    const isConfirmed = reset.type === RESET_CONFIRM;
    const isMatchingConfirmation = isConfirmed && reset.deckId === deckId;
    const confirmation = isMatchingConfirmation
      ? await resetCardProgress(userId, deckId, updateId, reset.entryVersion)
        .then((remaining) =>
          remaining === null
            ? null
            : { remaining, isActiveCardAvailable: false, favoriteCount: 0 }
        ).catch(() => undefined)
      : null;
    const isStale = isConfirmed && confirmation === null;
    return respondWithCallbackAnswer(queryId, async () => {
      const state = isConfirmed
        ? confirmation
        : await tryReadMenuState(userId, deckId);
      if (state === undefined) return respond(SERVICE_UNAVAILABLE);
      if (state === null) return respond(OK);
      await editMessage(
        userId,
        messageId,
        renderResetResult(deckId, isConfirmed, state),
      );
      return respond(OK);
    }, isStale ? staleReset : undefined);
  }

  async function deliverCardResponse(
    canDeliver: () => Promise<boolean>,
    send: () => Promise<void>,
  ): Promise<Response> {
    const isCurrent = await canDeliver().catch(() => undefined);
    if (isCurrent === undefined) return respond(SERVICE_UNAVAILABLE);
    if (isCurrent) await send();
    return respond(OK);
  }

  function respondWithCard(
    { userId, queryId }: MenuCallbackEvent,
    deckId: DeckId,
    loadCard: () => Promise<CardResponse>,
  ): Promise<Response> {
    return respondWithCallbackAnswer(queryId, async () => {
      const result = await loadCard().catch(() => undefined);
      if (result === undefined) return respond(SERVICE_UNAVAILABLE);
      const { card, exhaustedCategory, canDeliver } = result;
      const isCardMissing = card === null;
      const isExhaustedChoice = isCardMissing && exhaustedCategory !== null;
      if (isExhaustedChoice) {
        return await deliverCardResponse(
          canDeliver,
          () =>
            sendMessage(
              userId,
              renderCategoryRestartOffer(deckId, exhaustedCategory),
            ),
        );
      }
      if (isCardMissing) return respond(OK);
      const { deck_id: cardDeck, id: cardId, category, storage_path: path } =
        card;
      if (cardDeck !== deckId) return respond(SERVICE_UNAVAILABLE);
      const photo = await readCardImage(path);
      const restartableCategory = exhaustedCategory === category
        ? category
        : null;
      const isFavorite = await readFavorite({ userId, deckId, cardId })
        .catch(() => undefined);
      if (isFavorite === undefined) return respond(SERVICE_UNAVAILABLE);
      if (isFavorite === null) return respond(OK);
      const response = renderCardPhoto(
        photo,
        { deckId, cardId, restartableCategory },
        isFavorite,
      );
      return await deliverCardResponse(
        canDeliver,
        () => sendCardPhoto(userId, response),
      );
    });
  }

  function respondToCategoryRestart(
    { userId, queryId }: MenuCallbackEvent,
    deckId: DeckId,
    updateId: number,
    category: CardCategory,
    canDeliver: () => Promise<boolean>,
  ): Promise<Response> {
    return respondWithCallbackAnswer(queryId, async () => {
      const count = await restartCategory(userId, deckId, updateId, category)
        .catch(() => undefined);
      if (count === undefined) return respond(SERVICE_UNAVAILABLE);
      if (count === null) return respond(OK);
      return await deliverCardResponse(
        canDeliver,
        () =>
          sendMessage(
            userId,
            renderCategoryRestartResult(deckId, category, count),
          ),
      );
    });
  }

  async function respondToFavorite(
    { userId, queryId }: MenuCallbackEvent,
    messageId: number,
    updateId: number,
    favorite: FavoriteAction,
  ): Promise<Response> {
    const { deckId, cardId, isFavorite } = favorite;
    const scope = { userId, deckId, cardId };
    const isSavedFavorite = await setFavorite({
      ...scope,
      updateId,
      isFavorite,
    })
      .catch(() => undefined);
    const isFavoriteConfirmed = typeof isSavedFavorite === "boolean";
    const notice = isFavoriteConfirmed
      ? (isSavedFavorite ? added : removed)
      : undefined;
    return await respondWithCallbackAnswer(queryId, async () => {
      if (isSavedFavorite === undefined) return respond(SERVICE_UNAVAILABLE);
      if (isSavedFavorite === null) return respond(OK);
      let isRenderedFavorite = isSavedFavorite;
      for (
        let attempt = 0;
        attempt < FAVORITE_KEYBOARD_EDIT_ATTEMPTS;
        attempt++
      ) {
        const replyMarkup = renderCardKeyboard(favorite, isRenderedFavorite);
        await editCardKeyboard(userId, messageId, replyMarkup);

        const isCurrentFavorite = await readFavorite(scope)
          .catch(() => undefined);
        if (isCurrentFavorite === undefined) {
          return respond(SERVICE_UNAVAILABLE);
        }
        const isCurrentKeyboard = isCurrentFavorite === isRenderedFavorite;
        if (isCurrentFavorite === null || isCurrentKeyboard) return respond(OK);
        isRenderedFavorite = isCurrentFavorite;
      }
      return respond(SERVICE_UNAVAILABLE);
    }, notice);
  }

  async function respondToCallback(
    event: MenuCallbackEvent,
    updateId: number,
  ): Promise<Response> {
    const {
      userId,
      queryId,
      action,
      messageId,
      messageText,
      photoAction,
      photoFileId,
    } = event;
    const isResetPrompt = messageId !== undefined &&
      messageText === resetPrompt;
    const resetAction = isResetPrompt ? readResetAction(action) : undefined;
    const parsedViewAction = readFavoriteViewAction(photoAction);
    const isIncompleteActivation = parsedViewAction?.action === ACTIVATE &&
      photoFileId === undefined;
    const viewAction = isIncompleteActivation ? undefined : parsedViewAction;
    const favorite = readFavoriteAction(photoAction);
    const selection = readDrawCategory(action);
    const categoryToRestart = readCategoryRestart(action);
    const isMenuAction = action === BACK || action === ACTIVE_CARD ||
      action === DRAW_FAVORITE || action === FAVORITES;
    const isPhotoAction = messageId !== undefined &&
      (viewAction !== undefined || favorite !== undefined);
    const isSupported = isMenuAction || isPhotoAction ||
      resetAction !== undefined || selection !== undefined ||
      categoryToRestart !== undefined;
    if (!isSupported) {
      await answerCallback(queryId);
      return respond(OK);
    }

    const deckId = await readAvailableDeck(userId).catch(() => undefined);
    if (deckId === undefined) return respond(SERVICE_UNAVAILABLE);
    if (resetAction && isResetPrompt) {
      return await respondToReset(
        event,
        deckId,
        messageId,
        updateId,
        resetAction,
      );
    }
    const isOpenFavorites = action === FAVORITES;
    const isValidFavoriteView = viewAction?.deckId === deckId &&
      messageId !== undefined;
    if (isValidFavoriteView && viewAction.action === ACTIVATE) {
      const { cardId, saveOrder } = viewAction;
      const result = await activateSavedFavorite({
        userId,
        deckId,
        cardId,
        saveOrder,
        updateId,
      }).catch(() => undefined);
      return await respondWithCallbackAnswer(queryId, async () => {
        if (result === undefined) return respond(SERVICE_UNAVAILABLE);
        if (result !== true) return respond(OK);
        const status = await handleFavoriteView({
          userId,
          deckId,
          messageId,
          updateId,
          action: viewAction,
          photoFileId,
        });
        return respond(status);
      }, result === true ? activated : undefined);
    }
    if (isOpenFavorites || isValidFavoriteView) {
      const request = { userId, deckId, updateId };
      return await respondWithCallbackAnswer(queryId, async () => {
        const status = await handleFavoriteView(
          isOpenFavorites
            ? request
            : { ...request, messageId, action: viewAction },
        );
        return respond(status);
      });
    }
    const isCurrentFavorite = favorite?.deckId === deckId;
    if (isCurrentFavorite && messageId !== undefined) {
      return await respondToFavorite(event, messageId, updateId, favorite);
    }
    const canDeliver = () =>
      canDeliverDeckResponse(userId, deckId, updateId, null);
    if (action === DRAW_FAVORITE) {
      return await respondWithCard(event, deckId, async () => ({
        card: await drawFavorite(userId, deckId, updateId),
        exhaustedCategory: null,
        canDeliver,
      }));
    }
    if (selection !== undefined) {
      return await respondWithCard(
        event,
        deckId,
        async () => ({
          ...await drawCard(userId, deckId, updateId, selection),
          canDeliver,
        }),
      );
    }
    if (action === ACTIVE_CARD) {
      return await respondWithCard(
        event,
        deckId,
        async () => {
          const { card, resetVersion } = await readActiveCard(userId, deckId);
          return {
            card,
            exhaustedCategory: null,
            canDeliver: () =>
              canDeliverDeckResponse(userId, deckId, null, resetVersion),
          };
        },
      );
    }
    if (categoryToRestart !== undefined) {
      return await respondToCategoryRestart(
        event,
        deckId,
        updateId,
        categoryToRestart,
        canDeliver,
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

    const proxyReceivedAt = headers.get(DEV_PROXY_RECEIVED_AT_HEADER);
    const edgeStartedAt = proxyReceivedAt === null
      ? undefined
      : readTimingTick();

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
    if (type === CALLBACK_QUERY_UPDATE_TYPE) {
      return await respondToCallback(event, updateId).catch(() =>
        respond(BAD_GATEWAY)
      );
    }
    const { message } = update;
    const isMeasuredStart = edgeStartedAt !== undefined &&
      event.command === START_COMMAND;
    const timing = isMeasuredStart
      ? createStartTiming(
        proxyReceivedAt,
        isRecord(message) ? message.date : undefined,
        edgeStartedAt,
      )
      : undefined;
    const finish = (response: Response) => timing?.attach(response) ?? response;
    const deckId = await measureStartStep(
      timing,
      ACCESS,
      () => readAvailableDeck(userId),
    ).catch(() => undefined);
    if (deckId === undefined) return finish(respond(SERVICE_UNAVAILABLE));
    try {
      return finish(await respondToMessage(event, deckId, updateId, timing));
    } catch {
      return finish(respond(BAD_GATEWAY));
    }
  };
}
