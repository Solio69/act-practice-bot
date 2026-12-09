import assert from "node:assert/strict";

import type { CardPhoto, MenuMessage } from "../../src/services/menu.ts";
import { createWebhookHandler } from "../../src/telegram/webhook.ts";
import type {
  CardCategory,
  CardRemaining,
  IssuedCard,
} from "../../src/types/card-catalog.ts";
import type { DeckId } from "../../src/types/deck.ts";
import type {
  SavedFavorite,
  SavedFavoriteAction,
} from "../../src/types/favorite-card.ts";
import {
  menuReplies,
  originalDeckId,
  resetReplies,
  resetVersion,
} from "../fixtures/menu.ts";
import {
  acknowledged,
  activeCardCases,
  activeCardFailures,
  activeDeliveryFailures,
  backCalls,
  callbackError,
  callbackUnavailable,
  callbackUpdates,
  categoryRestartCases,
  categoryRestartFailures,
  currentMenuCase,
  databaseError,
  databaseOnly,
  databaseUnavailable,
  deckAccessCases,
  dependencyCalls,
  devStartTiming,
  drawCases,
  emptyUpdate,
  favoriteCardCases,
  favoriteDrawAccessChange,
  favoritePageCases,
  favoriteRandomCases,
  favoriteSnapshotCases,
  firstEditUnavailable,
  firstRegistration,
  freshStartAfterReset,
  freshTestIntro,
  help,
  helpAndBackCalls,
  helpFromOnboarding,
  initialRemaining,
  issuanceFailures,
  issuedCardImages,
  multipleOriginalReaders,
  noCalls,
  noStartEntry,
  openFavoritesCases,
  originalDeckConfigured,
  otherUnversionedConfirmation,
  otherUpdates,
  ownerRegistration,
  ownerResetAttempt,
  ownerStart,
  post,
  registeredAndSent,
  repeatedStart,
  replacedStartEntry,
  requests,
  resetEdits,
  resetEntries,
  resetEpoch,
  resetEpochPrompt,
  resetFavoriteCases,
  resetProgressCases,
  resetProgressFailures,
  resetUpdates,
  secondRegistration,
  sendError,
  sendUnavailable,
  staleResetAcknowledged,
  start,
  status,
  testResetAttempt,
  unversionedResetAttempt,
  wrongSecrets,
} from "../fixtures/telegram-webhook.ts";
import { testWebhookSecret } from "../fixtures/telegram.ts";

const { wrongMethod, missingSecret, malformed } = requests;
const {
  badGateway,
  badRequest,
  methodNotAllowed,
  ok,
  serviceUnavailable,
  unauthorized,
} = status;
const { database, send, acknowledge } = dependencyCalls;
const { back, stale } = callbackUpdates;
const {
  mainMenu,
  testMainMenu,
  originalOnboarding,
  testOnboarding,
  testHelpMenu,
} = menuReplies;
const { test: testResetEntry } = resetEntries;
const {
  requested: reset,
  cancelled: resetCancel,
  confirmedByOwner: ownerResetConfirm,
  confirmedByTestUser: testResetConfirm,
  confirmedWithoutEntry: resetConfirmWithoutEntry,
  legacyConfirmations,
  rejected: rejectedResetUpdates,
} = resetUpdates;
const { prompt: resetPrompt, noEntryPrompt } = resetReplies;
const {
  cancelled: cancelledResetEdit,
  confirmed: resetEdit,
  ownerConfirmed: ownerResetEdit,
} = resetEdits;
const [sampleDraw] = drawCases;
const {
  config: currentRemainingConfig,
  cardBack,
  menu: currentMenu,
  cancelled: currentCancelEdit,
} = currentMenuCase;
const {
  empty: emptyDraw,
  remaining: remainingUnavailable,
  draw: drawUnavailable,
  image: firstImageUnavailable,
  photo: firstPhotoUnavailable,
  storageError,
} = issuanceFailures;

type MenuEntry = { userId: number; deckId: DeckId };

const readPhotoBytes = async ({ photo }: Pick<CardPhoto, "photo">) =>
  new Uint8Array(await photo.arrayBuffer());

function setup(
  {
    isDatabaseReady = true,
    isDeckAccessAvailable = true,
    isStartSuppressed = false,
    isSendAvailable = true,
    isFirstSendAvailable = true,
    isCallbackAvailable = true,
    isFirstEditAvailable = true,
    isFirstFavoriteEditAvailable = true,
    isFavoriteDatabaseAvailable = true,
    beforeFavoriteEdit,
    isRemainingAvailable = true,
    isDrawAvailable = true,
    isRestartAvailable = true,
    isActiveReadAvailable = true,
    isResetAvailable = true,
    isDeliveryCheckAvailable = true,
    isFirstImageAvailable = true,
    isFirstPhotoAvailable = true,
    originalDeckUsers = [],
    startVersion = resetVersion,
    remaining,
    issuedCard = sampleDraw.card,
    activeCard = null,
    subsequentCard = issuedCard,
    exhaustedCategory = null,
    restoredCount = null,
    favorites = [],
    favoriteDeck,
    isFirstPhotoEditAvailable = true,
    beforeImageRead,
    beforeDeliveryRead,
  }: {
    isDatabaseReady?: boolean;
    isDeckAccessAvailable?: boolean;
    isStartSuppressed?: boolean;
    isSendAvailable?: boolean;
    isFirstSendAvailable?: boolean;
    isCallbackAvailable?: boolean;
    isFirstEditAvailable?: boolean;
    isFirstFavoriteEditAvailable?: boolean;
    isFavoriteDatabaseAvailable?: boolean;
    beforeFavoriteEdit?: () => Promise<void>;
    isRemainingAvailable?: boolean;
    isDrawAvailable?: boolean;
    isRestartAvailable?: boolean;
    isActiveReadAvailable?: boolean;
    isResetAvailable?: boolean;
    isDeliveryCheckAvailable?: boolean;
    isFirstImageAvailable?: boolean;
    isFirstPhotoAvailable?: boolean;
    originalDeckUsers?: readonly number[];
    startVersion?: string | null;
    remaining?: CardRemaining;
    issuedCard?: IssuedCard | null;
    activeCard?: IssuedCard | null;
    subsequentCard?: IssuedCard | null;
    exhaustedCategory?: CardCategory | null;
    restoredCount?: number | null;
    favorites?: readonly SavedFavorite[];
    favoriteDeck?: MenuEntry;
    isFirstPhotoEditAvailable?: boolean;
    beforeImageRead?: () => Promise<void>;
    beforeDeliveryRead?: () => Promise<void>;
  } = {},
) {
  const calls: string[] = [];
  const accessReads: number[] = [];
  const originalReaders = new Set(originalDeckUsers);
  const registrations: (MenuEntry & { updateId: number })[] = [];
  const messages: (MenuMessage & { chatId: number })[] = [];
  const edits: (MenuMessage & { chatId: number; messageId: number })[] = [];
  const startVersionReads: MenuEntry[] = [];
  const progressResets:
    (MenuEntry & { updateId: number; version: string | null })[] = [];
  const remainingReads: MenuEntry[] = [];
  const activeCardReads: MenuEntry[] = [];
  const draws:
    (MenuEntry & { updateId: number; category: CardCategory | null })[] = [];
  const categoryRestarts:
    (MenuEntry & { updateId: number; category: CardCategory })[] = [];
  const imageReads: string[] = [];
  const photos: (CardPhoto & { chatId: number })[] = [];
  const callbackAnswers: { queryId: string; text?: string }[] = [];
  const favoriteEvents = new Set<number>();
  const activationEvents = new Set<number>();
  const favoriteActivations: SavedFavoriteAction[] = [];
  const favoriteDraws: (MenuEntry & { updateId: number })[] = [];
  const favoriteDrawReceipts = new Map<number, SavedFavorite | undefined>();
  const savedCards = new Set<string>();
  const savedEntries = new Map(favorites.map((card) => [card.saveOrder, card]));
  const replaceFavoriteEntries = (entries: readonly SavedFavorite[]) => {
    savedEntries.clear();
    for (const entry of entries) savedEntries.set(entry.saveOrder, entry);
  };
  const savedRemovals: SavedFavoriteAction[] = [];
  const photoEdits: (CardPhoto & { chatId: number; messageId: number })[] = [];
  const favoriteRequests: (MenuEntry & {
    updateId: number;
    cardId: string;
    isFavorite: boolean;
  })[] = [];
  const favoriteEdits: {
    chatId: number;
    messageId: number;
    replyMarkup: CardPhoto["replyMarkup"];
  }[] = [];
  const cachedPhotoEdits:
    (typeof favoriteEdits[number] & { fileId: string })[] = [];
  const favoriteKey = (
    { userId, deckId, cardId }: MenuEntry & { cardId: string },
  ) => `${userId}/${deckId}/${cardId}`;
  const isFavoriteDeck = (userId: number, deckId: DeckId) =>
    favoriteDeck?.userId === userId && favoriteDeck.deckId === deckId;
  const isFavoriteDeckAllowed = (userId: number, deckId: DeckId) =>
    originalReaders.has(userId) === (deckId === originalDeckId);
  const hasSavedEntry = (
    { userId, deckId, cardId }: MenuEntry & { cardId: string },
  ) =>
    isFavoriteDeck(userId, deckId) &&
    [...savedEntries.values()].some((card) => card.cardId === cardId);
  const favoriteDependencies = {
    drawFavorite: (userId: number, deckId: DeckId, updateId: number) => {
      favoriteDraws.push({ userId, deckId, updateId });
      if (!isFavoriteDeck(userId, deckId)) return Promise.resolve(null);
      const isReplay = favoriteDrawReceipts.has(updateId);
      const entry = isReplay
        ? favoriteDrawReceipts.get(updateId)
        : [...savedEntries.values()].at(-1);
      if (!isReplay) favoriteDrawReceipts.set(updateId, entry);
      const isCurrentEntry = entry !== undefined &&
        savedEntries.has(entry.saveOrder);
      if (!isCurrentEntry) return Promise.resolve(null);
      const selected = drawCases.find(({ card }) =>
        card.id === entry.cardId &&
        card.deck_id === deckId
      )?.card ?? null;
      if (!isReplay) currentActiveCard = selected;
      return Promise.resolve(selected);
    },
    activateSavedFavorite: (input: SavedFavoriteAction) => {
      favoriteActivations.push(input);
      const { deckId, userId, cardId, saveOrder, updateId } = input;
      const isAvailable = isFavoriteDeck(userId, deckId) &&
        isFavoriteDeckAllowed(userId, deckId) &&
        savedEntries.get(saveOrder)?.cardId === cardId;
      if (!isAvailable) return Promise.resolve(null);
      if (!activationEvents.has(updateId)) {
        const selected = drawCases.find(({ card }) =>
          card.id === cardId &&
          card.deck_id === deckId
        );
        currentActiveCard = selected?.card ?? null;
        activationEvents.add(updateId);
      }
      return Promise.resolve(currentActiveCard?.id === cardId ? true : null);
    },
    readFavorite: (scope: MenuEntry & { cardId: string }) => {
      if (!isFavoriteDatabaseAvailable) {
        return Promise.reject(new Error(databaseError));
      }
      const { userId, deckId } = scope;
      const isScopeAllowed = favoriteDeck === undefined ||
        isFavoriteDeckAllowed(userId, deckId);
      if (!isScopeAllowed) return Promise.resolve(null);
      return Promise.resolve(
        savedCards.has(favoriteKey(scope)) || hasSavedEntry(scope),
      );
    },
    readFavoriteView: (userId: number, deckId: DeckId) => {
      if (!isFavoriteDeckAllowed(userId, deckId)) return Promise.resolve(null);
      const entries = isFavoriteDeck(userId, deckId)
        ? [...savedEntries.values()]
        : [];
      const activeCardId = currentActiveCard?.deck_id === deckId
        ? currentActiveCard.id
        : null;
      return Promise.resolve({ entries, activeCardId });
    },
    removeSavedFavorite: (input: SavedFavoriteAction) => {
      savedRemovals.push(input);
      const { userId, deckId, cardId, saveOrder } = input;
      const isMatchingEntry = isFavoriteDeck(userId, deckId) &&
        savedEntries.get(saveOrder)?.cardId === cardId;
      if (isMatchingEntry) savedEntries.delete(saveOrder);
      return Promise.resolve(false);
    },
    editCardPhoto: (chatId: number, messageId: number, photo: CardPhoto) => {
      photoEdits.push({ chatId, messageId, ...photo });
      const isAvailable = isFirstPhotoEditAvailable || photoEdits.length > 1;
      return isAvailable
        ? Promise.resolve()
        : Promise.reject(new Error(sendError));
    },
    editCachedCardPhoto: (
      chatId: number,
      messageId: number,
      fileId: string,
      replyMarkup: CardPhoto["replyMarkup"],
    ) => {
      cachedPhotoEdits.push({ chatId, messageId, fileId, replyMarkup });
      const isAvailable = isFirstFavoriteEditAvailable ||
        cachedPhotoEdits.length > 1;
      return isAvailable
        ? Promise.resolve()
        : Promise.reject(new Error(sendError));
    },
    setFavorite: (input: typeof favoriteRequests[number]) => {
      favoriteRequests.push(input);
      if (!isFavoriteDatabaseAvailable) {
        return Promise.reject(new Error(databaseError));
      }
      const { updateId, isFavorite } = input;
      const key = favoriteKey(input);
      if (!favoriteEvents.has(updateId)) {
        favoriteEvents.add(updateId);
        if (isFavorite) savedCards.add(key);
        else savedCards.delete(key);
      }
      return Promise.resolve(savedCards.has(key));
    },
    editCardKeyboard: async (
      chatId: number,
      messageId: number,
      replyMarkup: CardPhoto["replyMarkup"],
    ) => {
      await beforeFavoriteEdit?.();
      favoriteEdits.push({ chatId, messageId, replyMarkup });
      const isEditRejected = !isFirstFavoriteEditAvailable &&
        favoriteEdits.length === 1;
      if (isEditRejected) throw new Error(sendError);
    },
  };
  const firstUpdates = new Map<number, number>();
  const suppressedUpdates = new Set<number>();
  let currentStartVersion = startVersion;
  let currentActiveCard = activeCard;
  let currentRemaining = remaining;
  let currentResetEpoch: string | null = null;
  let lastResetId: number | undefined;
  const issuanceDependencies = {
    readMenuState: (userId: number, deckId: DeckId) => {
      remainingReads.push({ userId, deckId });
      return isRemainingAvailable
        ? Promise.resolve({
          remaining: currentRemaining ?? initialRemaining[deckId],
          isActiveCardAvailable: currentActiveCard !== null,
          favoriteCount: isFavoriteDeck(userId, deckId) ? savedEntries.size : 0,
        })
        : Promise.reject(new Error(databaseError));
    },
    readActiveCard: (userId: number, deckId: DeckId) => {
      activeCardReads.push({ userId, deckId });
      return isActiveReadAvailable
        ? Promise.resolve({
          card: currentActiveCard,
          resetVersion: currentResetEpoch,
        })
        : Promise.reject(new Error(databaseError));
    },
    drawCard: (
      userId: number,
      deckId: DeckId,
      updateId: number,
      category: CardCategory | null,
    ) => {
      const card = draws.length === 0 ? issuedCard : subsequentCard;
      draws.push({ userId, deckId, updateId, category });
      if (!isDrawAvailable) return Promise.reject(new Error(databaseError));
      if (suppressedUpdates.has(updateId)) {
        return Promise.resolve({ card: null, exhaustedCategory: null });
      }
      if (card !== null) currentActiveCard = card;
      return Promise.resolve({ card, exhaustedCategory });
    },
    restartCategory: (
      userId: number,
      deckId: DeckId,
      updateId: number,
      category: CardCategory,
    ) => {
      categoryRestarts.push({ userId, deckId, updateId, category });
      if (!isRestartAvailable) return Promise.reject(new Error(databaseError));
      if (suppressedUpdates.has(updateId)) return Promise.resolve(null);
      if (restoredCount === null) return Promise.resolve(null);
      currentRemaining = {
        ...(currentRemaining ?? initialRemaining[deckId]),
        [category]: restoredCount,
      };
      return Promise.resolve(restoredCount);
    },
    readCardImage: async (path: string) => {
      imageReads.push(path);
      await beforeImageRead?.();
      const photo = issuedCardImages.get(path);
      const isAvailable = isFirstImageAvailable || imageReads.length > 1;
      if (!isAvailable || !photo) {
        throw new Error(storageError);
      }
      return photo;
    },
    sendCardPhoto: (chatId: number, photo: CardPhoto) => {
      photos.push({ ...photo, chatId });
      const isAvailable = isFirstPhotoAvailable || photos.length > 1;
      return isAvailable
        ? Promise.resolve()
        : Promise.reject(new Error(sendError));
    },
  };
  const readResetVersion = (userId: number, deckId: DeckId) => {
    startVersionReads.push({ userId, deckId });
    return Promise.resolve(currentStartVersion ?? currentResetEpoch);
  };
  const resetDependencies = {
    ensureUserDeckAccess: (userId: number) => {
      accessReads.push(userId);
      return isDeckAccessAvailable
        ? Promise.resolve(originalReaders.has(userId))
        : Promise.reject(new Error(databaseError));
    },
    readResetVersion,
    canDeliverDeckResponse: async (
      userId: number,
      deckId: DeckId,
      updateId: number | null,
      resetVersion: string | null,
    ) => {
      await beforeDeliveryRead?.();
      if (!isDeliveryCheckAvailable) throw new Error(databaseError);
      const hasDeckAccess = originalReaders.has(userId) ===
        (deckId === originalDeckId);
      const isCurrent = updateId === null
        ? resetVersion === currentResetEpoch
        : !suppressedUpdates.has(updateId);
      const randomEntry = updateId === null
        ? undefined
        : favoriteDrawReceipts.get(updateId);
      const isCurrentFavorite = randomEntry === undefined ||
        savedEntries.has(randomEntry.saveOrder);
      return hasDeckAccess && isCurrent && isCurrentFavorite;
    },
    resetCardProgress: (
      userId: number,
      deckId: DeckId,
      updateId: number,
      version: string | null,
    ) => {
      progressResets.push({ userId, deckId, updateId, version });
      if (!isResetAvailable) return Promise.reject(new Error(databaseError));
      if (updateId === lastResetId) {
        return Promise.resolve(
          currentStartVersion === null ? initialRemaining[deckId] : null,
        );
      }
      if ((currentStartVersion ?? currentResetEpoch) !== version) {
        return Promise.resolve(null);
      }
      for (const { updateId: previousId } of [...draws, ...categoryRestarts]) {
        suppressedUpdates.add(previousId);
      }
      lastResetId = updateId;
      currentStartVersion = null;
      currentResetEpoch = resetEpoch;
      currentActiveCard = null;
      currentRemaining = initialRemaining[deckId];
      if (isFavoriteDeck(userId, deckId)) savedEntries.clear();
      firstUpdates.delete(userId);
      return Promise.resolve(currentRemaining);
    },
    editMessage: (chatId: number, messageId: number, message: MenuMessage) => {
      edits.push({ ...message, chatId, messageId });
      const isEditAvailable = isFirstEditAvailable || edits.length > 1;
      return isEditAvailable
        ? Promise.resolve()
        : Promise.reject(new Error(sendError));
    },
  };
  const handle = createWebhookHandler({
    secret: testWebhookSecret,
    ...resetDependencies,
    ...issuanceDependencies,
    ...favoriteDependencies,
    registerStart: (userId, deckId, updateId) => {
      calls.push(database);
      if (!isDatabaseReady) return Promise.reject(new Error(databaseError));
      if (isStartSuppressed) return Promise.resolve(null);
      registrations.push({ userId, deckId, updateId });
      if (currentResetEpoch !== null && currentStartVersion === null) {
        currentStartVersion = replacedStartEntry.startVersion;
      }
      if (!firstUpdates.has(userId)) firstUpdates.set(userId, updateId);
      return Promise.resolve(firstUpdates.get(userId) === updateId);
    },
    sendMessage: (chatId, message) => {
      calls.push(send);
      messages.push({ ...message, chatId });
      const isAvailable = isSendAvailable &&
        (isFirstSendAvailable || messages.length > 1);
      return isAvailable
        ? Promise.resolve()
        : Promise.reject(new Error(sendError));
    },
    answerCallback: (queryId, text) => {
      calls.push(acknowledge);
      callbackAnswers.push({ queryId, text });
      return isCallbackAvailable
        ? Promise.resolve()
        : Promise.reject(new Error(callbackError));
    },
  });
  return {
    handle,
    accessReads,
    revokeOriginalAccess: (userId: number) => originalReaders.delete(userId),
    calls,
    registrations,
    messages,
    callbackAnswers,
    edits,
    startVersionReads,
    progressResets,
    remainingReads,
    activeCardReads,
    draws,
    categoryRestarts,
    imageReads,
    photos,
    favoriteRequests,
    favoriteEdits,
    favoriteActivations,
    favoriteDraws,
    cachedPhotoEdits,
    savedRemovals,
    photoEdits,
    replaceFavoriteEntries,
  };
}

for (const { title, config, label, menu, open, photo } of openFavoritesCases) {
  Deno.test(title, async () => {
    const { handle, messages, photos, draws } = setup(config);
    assert.equal((await handle(post(menu))).status, ok);
    assert.equal((await handle(post(open))).status, ok);
    const [main] = messages;
    assert.ok(main);
    const { replyMarkup: { inline_keyboard: keyboard } } = main;
    assert.equal(keyboard.at(-1)?.[0].text, label);
    assert.deepEqual(photos, [photo]);
    assert.deepEqual(draws, []);
  });
}

for (const scenario of favoriteRandomCases) {
  Deno.test(scenario.title, async () => {
    const {
      config,
      menu,
      click,
      request,
      photo,
      show,
      expectedButton,
      rowIndex,
    } = scenario;
    const { handle, favoriteDraws, photos, messages, draws } = setup(config);
    assert.equal((await handle(post(menu))).status, ok);
    const [main] = messages;
    assert.deepEqual(main.replyMarkup.inline_keyboard[rowIndex], [
      expectedButton,
    ]);
    assert.equal((await handle(post(click))).status, ok);
    assert.equal((await handle(post(show))).status, ok);
    assert.equal((await handle(post(menu))).status, ok);
    assert.deepEqual(favoriteDraws, [request]);
    assert.deepEqual(draws, []);
    assert.deepEqual(photos, [photo, photo]);
    assert.deepEqual(messages, [main, main]);
  });
}

Deno.test("новый клик в старом меню выбирает из текущей доступной колоды", async () => {
  const { config, userId, click, request, photo } = favoriteDrawAccessChange;
  const { handle, revokeOriginalAccess, favoriteDraws, photos } = setup(config);
  revokeOriginalAccess(userId);
  assert.equal((await handle(post(click))).status, ok);
  assert.deepEqual(favoriteDraws, [request]);
  assert.deepEqual(photos, [photo]);
});

Deno.test("повтор случайного выбора после отказа Telegram использует ту же карту", async () => {
  const [, { config, click, photo, request }] = favoriteRandomCases;
  const { handle, photos, favoriteDraws, draws } = setup({
    ...config,
    isFirstPhotoAvailable: false,
  });
  assert.equal((await handle(post(click))).status, badGateway);
  assert.equal((await handle(post(click))).status, ok);
  assert.deepEqual(photos, [photo, photo]);
  assert.deepEqual(favoriteDraws, [request, request]);
  assert.deepEqual(draws, []);
});

Deno.test("старый случайный выбор не виден в меню и не отправляет фото после удаления последней карты", async () => {
  const [{ config, click, menu, expectedButton }] = favoriteRandomCases;
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const { handle, replaceFavoriteEntries, messages, photos } = setup({
    ...config,
    beforeImageRead: () => {
      started.resolve();
      return release.promise;
    },
  });
  const pending = handle(post(click));
  await started.promise;
  replaceFavoriteEntries([]);
  release.resolve();
  assert.equal((await pending).status, ok);
  assert.equal((await handle(post(click))).status, ok);
  assert.equal((await handle(post(menu))).status, ok);
  const [main] = messages;
  assert.ok(
    main.replyMarkup.inline_keyboard.flat().every(({ callback_data }) =>
      callback_data !== expectedButton.callback_data
    ),
  );
  assert.deepEqual(photos, []);
});

for (const { config, menu, next, activation } of favoritePageCases) {
  Deno.test(activation.title, async () => {
    const { update, request, notice, edit, show, activeFavorite, mismatched } =
      activation;
    const {
      handle,
      favoriteActivations,
      favoriteEdits,
      cachedPhotoEdits,
      photoEdits,
      photos,
      draws,
      messages,
      callbackAnswers,
    } = setup(config);
    assert.equal((await handle(post(next))).status, ok);
    assert.equal((await handle(post(mismatched))).status, ok);
    assert.deepEqual(favoriteActivations, []);
    assert.equal((await handle(post(menu))).status, ok);
    assert.equal((await handle(post(update))).status, ok);
    assert.deepEqual(favoriteActivations, [request]);
    assert.deepEqual(cachedPhotoEdits, [edit]);
    assert.deepEqual(favoriteEdits, []);
    assert.deepEqual(callbackAnswers.filter(({ text }) => text !== undefined), [
      notice,
    ]);
    assert.equal(photoEdits.length, 1);
    assert.deepEqual(photos, []);
    assert.equal((await handle(post(show))).status, ok);
    assert.equal((await handle(post(menu))).status, ok);
    assert.deepEqual(photos, [activeFavorite]);
    assert.deepEqual(draws, []);
    const [before, after] = messages;
    assert.deepEqual(before, after);
  });
}

Deno.test("назначение без пригодного файла подтверждается без регистрации пользователя", async () => {
  const [{ config, activation: { withoutFile, acknowledgedWithoutFile } }] =
    favoritePageCases;
  const { handle, accessReads, favoriteActivations, callbackAnswers } = setup({
    ...config,
    isDeckAccessAvailable: false,
  });
  assert.equal((await handle(post(withoutFile))).status, ok);
  assert.deepEqual(accessReads, []);
  assert.deepEqual(favoriteActivations, []);
  assert.deepEqual(callbackAnswers, [acknowledgedWithoutFile]);
});

Deno.test("повтор назначения после отказа Telegram восстанавливает кнопки под тем же фото", async () => {
  const [
    { config, activation: { update, request, edit, show, activeFavorite } },
  ] = favoritePageCases;
  const { handle, favoriteActivations, cachedPhotoEdits, photoEdits, photos } =
    setup({
      ...config,
      isFirstFavoriteEditAvailable: false,
    });
  assert.equal((await handle(post(update))).status, badGateway);
  assert.equal((await handle(post(update))).status, ok);
  assert.deepEqual(favoriteActivations, [request, request]);
  assert.deepEqual(cachedPhotoEdits, [edit, edit]);
  assert.deepEqual(photoEdits, []);
  assert.deepEqual(photos, []);
  assert.equal((await handle(post(show))).status, ok);
  assert.deepEqual(photos, [activeFavorite]);
});

for (const scenario of favoritePageCases) {
  Deno.test(scenario.title, async () => {
    const {
      config,
      label,
      menu,
      open,
      initialPhoto,
      next,
      idle,
      last,
      previous,
      forged,
      invalidOrder,
      deleteMiddle,
      deleteOldest,
      deleteNewest,
      edits,
      removals,
      cleared,
      empty,
    } = scenario;
    const {
      handle,
      messages,
      photos,
      photoEdits,
      savedRemovals,
      favoriteEdits,
      draws,
      activeCardReads,
    } = setup(config);
    for (
      const update of [
        menu,
        open,
        next,
        idle,
        last,
        previous,
        forged,
        invalidOrder,
        deleteMiddle,
        deleteOldest,
        deleteNewest,
        open,
        menu,
      ]
    ) {
      assert.equal((await handle(post(update))).status, ok);
    }
    const [main, afterLastRemoval, emptyOpen, nextMenu] = messages;
    assert.ok(main && nextMenu);
    assert.equal(main.replyMarkup.inline_keyboard.at(-1)?.[0].text, label);
    assert.notEqual(
      nextMenu.replyMarkup.inline_keyboard.at(-1)?.[0].text,
      label,
    );
    assert.deepEqual(afterLastRemoval, empty);
    assert.deepEqual(emptyOpen, empty);
    assert.deepEqual(photos, [initialPhoto]);
    assert.deepEqual(photoEdits, edits);
    assert.deepEqual(savedRemovals, removals);
    assert.deepEqual(favoriteEdits, [cleared]);
    assert.deepEqual(draws, []);
    assert.deepEqual(activeCardReads, []);
  });
}

Deno.test("повтор удаления из просмотра после сбоя Telegram открывает ту же соседнюю карту", async () => {
  const [{ config, deleteMiddle, edits, removals }] = favoritePageCases;
  const { handle, photoEdits, savedRemovals, photos } = setup({
    ...config,
    isFirstPhotoEditAvailable: false,
  });
  assert.equal((await handle(post(deleteMiddle))).status, badGateway);
  assert.equal((await handle(post(deleteMiddle))).status, ok);
  const [, , , neighbor] = edits;
  const [removal] = removals;
  assert.deepEqual(photoEdits, [neighbor, neighbor]);
  assert.deepEqual(savedRemovals, [removal, removal]);
  assert.deepEqual(photos, []);
});

for (const { title, config, open, entries, photo } of favoriteSnapshotCases) {
  Deno.test(title, async () => {
    const started = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const { handle, replaceFavoriteEntries, photos } = setup({
      ...config,
      beforeImageRead: () => {
        started.resolve();
        return release.promise;
      },
    });
    const pending = handle(post(open));
    await started.promise;
    replaceFavoriteEntries(entries);
    release.resolve();
    assert.equal((await pending).status, ok);
    assert.deepEqual(photos, [photo]);
  });
}

Deno.test("сохранение во время снятия кнопок оставляет открытым просмотр избранного", async () => {
  const [{ config, deleteNewest, cleared, concurrentEmpty }] =
    favoritePageCases;
  const { favorites: [last] } = config;
  const { entries, photo } = concurrentEmpty;
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const {
    handle,
    replaceFavoriteEntries,
    messages,
    favoriteEdits,
    photoEdits,
  } = setup({
    ...config,
    favorites: [last],
    beforeFavoriteEdit: () => {
      started.resolve();
      return release.promise;
    },
  });
  const pending = handle(post(deleteNewest));
  await started.promise;
  replaceFavoriteEntries(entries);
  release.resolve();
  assert.equal((await pending).status, ok);
  assert.deepEqual(favoriteEdits, [cleared]);
  assert.deepEqual(messages, []);
  assert.deepEqual(photoEdits, [photo]);
});

Deno.test("отзыв оригинала во время чтения PNG подавляет просмотр и удаление из старой колоды", async () => {
  const [, { config, open, deleteMiddle }] = favoritePageCases;
  const { favoriteDeck: { userId } } = config;
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const { handle, revokeOriginalAccess, photos, photoEdits, savedRemovals } =
    setup({
      ...config,
      beforeImageRead: () => {
        started.resolve();
        return release.promise;
      },
    });
  const pending = handle(post(open));
  await started.promise;
  revokeOriginalAccess(userId);
  release.resolve();
  assert.equal((await pending).status, ok);
  assert.equal((await handle(post(deleteMiddle))).status, ok);
  assert.deepEqual(photos, []);
  assert.deepEqual(photoEdits, []);
  assert.deepEqual(savedRemovals, []);
});

for (const scenario of favoriteCardCases) {
  Deno.test(scenario.title, async () => {
    const {
      config,
      draw,
      cardPhoto,
      added,
      removed,
      requests,
      addEdit,
      removeEdit,
      notices,
      rejected,
    } = scenario;
    const {
      handle,
      photos,
      messages,
      draws,
      favoriteEdits,
      favoriteRequests,
      callbackAnswers,
      imageReads,
    } = setup(config);
    assert.equal((await handle(post(draw))).status, ok);
    assert.equal((await handle(post(added))).status, ok);
    assert.equal((await handle(post(removed))).status, ok);
    for (const update of rejected) {
      assert.equal((await handle(post(update))).status, ok);
    }
    assert.deepEqual(photos, [cardPhoto]);
    assert.deepEqual(favoriteRequests, requests);
    assert.deepEqual(favoriteEdits, [addEdit, removeEdit]);
    assert.deepEqual(
      callbackAnswers.filter(({ text }) => text !== undefined),
      notices,
    );
    assert.equal(draws.length, 1);
    assert.equal(imageReads.length, 1);
    assert.deepEqual(messages, []);
  });

  Deno.test(`${scenario.title} сохраняется при повторном открытии и привязано к старому фото`, async () => {
    const {
      config,
      draw,
      cardPhoto,
      added,
      show,
      next,
      nextPhoto,
      activeSavedPhoto,
      requests: [add],
    } = scenario;
    const { handle, photos, favoriteRequests, draws } = setup({
      ...config,
      subsequentCard: next.card,
    });
    assert.equal((await handle(post(draw))).status, ok);
    assert.equal((await handle(post(added))).status, ok);
    assert.equal((await handle(post(show))).status, ok);
    assert.equal((await handle(post(next.update))).status, ok);
    assert.equal((await handle(post(added))).status, ok);
    assert.equal((await handle(post(show))).status, ok);
    assert.deepEqual(favoriteRequests, [add, add]);
    assert.deepEqual(photos, [
      cardPhoto,
      activeSavedPhoto,
      nextPhoto,
      nextPhoto,
    ]);
    assert.equal(draws.length, 2);
  });
}

Deno.test("отказ базы избранного не показывает фото, клавиатуру или уведомление об успехе", async () => {
  const [{ config, draw, added }] = favoriteCardCases;
  const { handle, photos, favoriteEdits, callbackAnswers } = setup({
    ...config,
    isFavoriteDatabaseAvailable: false,
  });
  assert.equal((await handle(post(draw))).status, serviceUnavailable);
  assert.equal((await handle(post(added))).status, serviceUnavailable);
  assert.deepEqual(photos, []);
  assert.deepEqual(favoriteEdits, []);
  assert.ok(callbackAnswers.every(({ text }) => text === undefined));
});

Deno.test("повтор избранного восстанавливает клавиатуру после отказа Telegram", async () => {
  const [{ config, added, removed, addEdit, removeEdit, requests }] =
    favoriteCardCases;
  const { handle, favoriteEdits, favoriteRequests } = setup({
    ...config,
    isFirstFavoriteEditAvailable: false,
  });
  assert.equal((await handle(post(added))).status, badGateway);
  assert.equal((await handle(post(added))).status, ok);
  assert.equal((await handle(post(removed))).status, ok);
  assert.equal((await handle(post(added))).status, ok);
  const [add, remove] = requests;
  assert.deepEqual(favoriteRequests, [add, add, remove, add]);
  assert.deepEqual(favoriteEdits, [addEdit, addEdit, removeEdit, removeEdit]);
});

Deno.test("избранное проверяет ID карты по клавиатуре исходного фото", async () => {
  const [{ config, mismatchedCard }] = favoriteCardCases;
  const { handle, favoriteRequests, favoriteEdits } = setup(config);
  assert.equal((await handle(post(mismatchedCard))).status, ok);
  assert.deepEqual(favoriteRequests, []);
  assert.deepEqual(favoriteEdits, []);
});

Deno.test("задержавшийся повтор избранного сохраняет новую кнопку под тем же фото", async () => {
  const [{ config, added, removed, addEdit, removeEdit }] = favoriteCardCases;
  const pendingEdit = Promise.withResolvers<void>();
  const resumeEdit = Promise.withResolvers<void>();
  let editCount = 0;
  const { handle, favoriteEdits } = setup({
    ...config,
    beforeFavoriteEdit: () => {
      editCount++;
      if (editCount !== 2) return Promise.resolve();
      pendingEdit.resolve();
      return resumeEdit.promise;
    },
  });
  assert.equal((await handle(post(added))).status, ok);
  const retry = handle(post(added));
  await pendingEdit.promise;
  try {
    assert.equal((await handle(post(removed))).status, ok);
  } finally {
    resumeEdit.resolve();
  }
  assert.equal((await retry).status, ok);
  assert.deepEqual(favoriteEdits, [addEdit, removeEdit, addEdit, removeEdit]);
});

Deno.test("вебхук проверяет метод и секрет до обработки", async () => {
  const { handle, calls } = setup();
  assert.equal(
    (await handle(new Request(wrongMethod.url, wrongMethod.init))).status,
    methodNotAllowed,
  );
  assert.equal(
    (await handle(new Request(missingSecret.url, missingSecret.init))).status,
    unauthorized,
  );
  for (const secret of wrongSecrets) {
    const { status: actualStatus } = await handle(post(start, secret));
    assert.equal(actualStatus, unauthorized);
  }
  assert.deepEqual(calls, noCalls);
});

Deno.test("повреждённое обновление отклоняется без обращения к базе", async () => {
  const { handle, calls } = setup();
  const { url, init } = malformed;
  assert.equal((await handle(new Request(url, init))).status, badRequest);
  assert.equal((await handle(post(emptyUpdate))).status, badRequest);
  assert.deepEqual(calls, noCalls);
});

Deno.test("групповые и чужие события подтверждаются без ответа", async () => {
  const { handle, calls } = setup(originalDeckConfigured);
  for (const update of otherUpdates) {
    assert.equal((await handle(post(update))).status, ok);
  }
  assert.deepEqual(calls, noCalls);
});

Deno.test("первый, повторный и доставленный заново /start открывают нужный экран", async () => {
  const { handle, calls, messages, registrations, remainingReads } = setup();
  assert.equal((await handle(post(start))).status, ok);
  assert.deepEqual(calls, registeredAndSent);
  const [intro] = messages;
  const { userId } = firstRegistration;
  assert.deepEqual(intro, { chatId: userId, ...testOnboarding });
  assert.equal((await handle(post(repeatedStart))).status, ok);
  assert.deepEqual(messages[1], { chatId: userId, ...testMainMenu });
  assert.equal((await handle(post(start))).status, ok);
  assert.deepEqual(messages[2], intro);
  assert.deepEqual(registrations, [
    firstRegistration,
    secondRegistration,
    firstRegistration,
  ]);
  assert.deepEqual(remainingReads, [
    testResetEntry,
    testResetEntry,
    testResetEntry,
  ]);
});

const {
  requestHeader: timingRequestHeader,
  responseHeader: timingResponseHeader,
  proxyReceivedAt,
  first: timedFirst,
  repeat: timedRepeat,
  firstResult,
  repeatResult,
  suppressedResult,
  expectedAge,
  invalidSecret,
  measuredFields,
  unavailableAfterAccess,
} = devStartTiming;

function postWithTiming(update: unknown, secret?: string): Request {
  const request = post(update, secret);
  request.headers.set(timingRequestHeader, proxyReceivedAt);
  return request;
}

function readTimingResponse(response: Response) {
  const value = response.headers.get(timingResponseHeader);
  assert.ok(value);
  return JSON.parse(value);
}

Deno.test("DEV /start передаёт возраст события и этапы первого и повторного входа", async () => {
  const { handle } = setup();
  const firstTiming = readTimingResponse(
    await handle(postWithTiming(timedFirst)),
  );
  const repeatTiming = readTimingResponse(
    await handle(postWithTiming(timedRepeat)),
  );
  assert.equal(firstTiming.result, firstResult);
  assert.equal(repeatTiming.result, repeatResult);
  for (const timing of [firstTiming, repeatTiming]) {
    assert.equal(timing.webhook_age_ms, expectedAge);
    assert.equal(Object.keys(timing).length, measuredFields.length + 2);
    for (const key of measuredFields) {
      assert.ok(Number.isSafeInteger(timing[key]) && timing[key] >= 0, key);
    }
  }
});

Deno.test("DEV /start с отказом чтения или отправки сохраняет фактически пройденные этапы", async () => {
  const failedAccess = await setup(deckAccessCases.readFailure).handle(
    postWithTiming(timedFirst),
  );
  assert.equal(failedAccess.status, serviceUnavailable);
  const accessTiming = readTimingResponse(failedAccess);
  assert.equal(accessTiming.result, null);
  assert.ok(Number.isSafeInteger(accessTiming.access_ms));
  for (const key of unavailableAfterAccess) {
    assert.equal(accessTiming[key], null);
  }

  const failedTelegram = await setup(sendUnavailable).handle(
    postWithTiming(timedFirst),
  );
  assert.equal(failedTelegram.status, badGateway);
  const telegramTiming = readTimingResponse(failedTelegram);
  assert.equal(telegramTiming.result, firstResult);
  assert.ok(Number.isSafeInteger(telegramTiming.telegram_ms));

  const skipped = await setup(deckAccessCases.suppressedStart).handle(
    postWithTiming(start),
  );
  assert.equal(skipped.status, ok);
  const skippedTiming = readTimingResponse(skipped);
  assert.equal(skippedTiming.result, suppressedResult);
  assert.equal(skippedTiming.webhook_age_ms, null);
  assert.equal(skippedTiming.menu_ms, null);
  assert.equal(skippedTiming.telegram_ms, null);
});

Deno.test("обычный webhook, неподтверждённый запрос и /help сохраняют HTTP-контракт без DEV замеров", async () => {
  const { handle } = setup();
  for (
    const request of [
      post(timedFirst),
      postWithTiming(timedFirst, invalidSecret),
      postWithTiming(help),
    ]
  ) {
    const response = await handle(request);
    assert.equal(response.headers.get(timingResponseHeader), null);
  }
});

Deno.test("настройка доступа открывает оригинал двум аккаунтам, а третий получает тестовую колоду", async () => {
  const { originalDeckUsers, starts, reads, messages: expectedMessages } =
    multipleOriginalReaders;
  const { handle, accessReads, messages } = setup({ originalDeckUsers });
  for (const update of starts) {
    assert.equal((await handle(post(update))).status, ok);
  }
  assert.deepEqual(accessReads, reads);
  assert.deepEqual(messages, expectedMessages);
});

Deno.test("ошибка чтения доступа возвращает 503 до действий с прогрессом", async () => {
  const { readFailure } = deckAccessCases;
  const {
    handle,
    registrations,
    draws,
    categoryRestarts,
    progressResets,
    messages,
    photos,
  } = setup(readFailure);
  const [{ restart }] = categoryRestartCases;
  for (
    const update of [start, help, sampleDraw.update, restart, testResetConfirm]
  ) {
    assert.equal((await handle(post(update))).status, serviceUnavailable);
  }
  assert.deepEqual(registrations, []);
  assert.deepEqual(draws, []);
  assert.deepEqual(categoryRestarts, []);
  assert.deepEqual(progressResets, []);
  assert.deepEqual(messages, []);
  assert.deepEqual(photos, []);
});

Deno.test("подавленный старт пропускает чтение остатков и ответ меню", async () => {
  const { suppressedStart } = deckAccessCases;
  const { handle, remainingReads, messages } = setup(suppressedStart);
  assert.equal((await handle(post(start))).status, ok);
  assert.deepEqual(remainingReads, []);
  assert.deepEqual(messages, []);
});

Deno.test("подтверждение сброса другой колоды до первого входа устаревает", async () => {
  const { switchedReset } = deckAccessCases;
  const { handle, callbackAnswers, edits, progressResets } = setup(
    noStartEntry,
  );
  assert.equal((await handle(post(switchedReset))).status, ok);
  assert.deepEqual(callbackAnswers, [staleResetAcknowledged]);
  assert.deepEqual(edits, []);
  assert.deepEqual(progressResets, []);
});

Deno.test("отзыв оригинальной колоды во время загрузки подавляет прежний PNG", async () => {
  const { revokedPhoto, pendingPaths } = deckAccessCases;
  const { config, update, userId } = revokedPhoto;
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const { handle, accessReads, imageReads, photos, revokeOriginalAccess } =
    setup({
      ...config,
      beforeImageRead: () => {
        started.resolve();
        return release.promise;
      },
    });
  const pending = handle(post(update));
  await started.promise;
  revokeOriginalAccess(userId);
  release.resolve();
  assert.equal((await pending).status, ok);
  assert.deepEqual(accessReads, [userId]);
  assert.deepEqual(imageReads, pendingPaths);
  assert.deepEqual(photos, []);
});

Deno.test("новый клик старой кнопки после смены доступа открывает тестовую карту", async () => {
  const { revokedPhoto, newClick } = deckAccessCases;
  const { userId, update: oldClick } = revokedPhoto;
  const { config, update, expectedDraws, expectedPhotos } = newClick;
  const { handle, revokeOriginalAccess, draws, photos } = setup(config);
  assert.equal((await handle(post(oldClick))).status, ok);
  revokeOriginalAccess(userId);
  assert.equal((await handle(post(update))).status, ok);
  assert.deepEqual(draws, expectedDraws);
  assert.deepEqual(photos, expectedPhotos);
});

Deno.test("личный чат владельца получает оригинальную колоду", async () => {
  const { handle, registrations, messages } = setup(originalDeckConfigured);
  assert.equal((await handle(post(ownerStart))).status, ok);
  assert.deepEqual(registrations, [ownerRegistration]);
  const { userId } = ownerRegistration;
  assert.deepEqual(messages, [{ chatId: userId, ...originalOnboarding }]);
});

Deno.test("/help из приветствия и меню открывает одну справку без регистрации первого входа", async () => {
  const { handle, calls, messages, callbackAnswers, registrations } = setup();
  assert.equal((await handle(post(help))).status, ok);
  const { userId } = firstRegistration;
  assert.deepEqual(messages[0], { chatId: userId, ...testHelpMenu });
  assert.equal((await handle(post(helpFromOnboarding))).status, ok);
  assert.deepEqual(messages[1], messages[0]);
  assert.equal((await handle(post(back))).status, ok);
  assert.deepEqual(messages[2], { chatId: userId, ...testMainMenu });
  assert.deepEqual(calls, helpAndBackCalls);
  assert.deepEqual(callbackAnswers, [acknowledged]);
  assert.deepEqual(registrations, []);
  assert.equal((await handle(post(start))).status, ok);
  assert.deepEqual(messages[3], { chatId: userId, ...testOnboarding });
  assert.deepEqual(registrations, [firstRegistration]);
});

Deno.test("/reset открывает запрос подтверждения с текущей версией первого входа", async () => {
  const { handle, messages, edits, startVersionReads, progressResets } =
    setup();
  const { userId } = testResetEntry;
  assert.equal((await handle(post(reset))).status, ok);
  assert.deepEqual(messages, [{ chatId: userId, ...resetPrompt }]);
  assert.deepEqual(startVersionReads, [testResetEntry]);
  assert.deepEqual(progressResets, []);
  assert.deepEqual(edits, []);
});

Deno.test("отмена сброса заменяет исходный вопрос обычным меню без записи", async () => {
  const { handle, messages, edits, progressResets, callbackAnswers } = setup();
  assert.equal((await handle(post(resetCancel))).status, ok);
  assert.deepEqual(progressResets, []);
  assert.deepEqual(messages, []);
  assert.deepEqual(callbackAnswers, [acknowledged]);
  assert.deepEqual(edits, [cancelledResetEdit]);
});

Deno.test("подтверждение сброса владелицы показывает приветствие", async () => {
  const { handle, messages, edits, progressResets, callbackAnswers } = setup(
    originalDeckConfigured,
  );
  assert.equal((await handle(post(ownerResetConfirm))).status, ok);
  assert.deepEqual(progressResets, [ownerResetAttempt]);
  assert.deepEqual(messages, []);
  assert.deepEqual(callbackAnswers, [acknowledged]);
  assert.deepEqual(edits, [ownerResetEdit]);
});

Deno.test("/reset без отметки первого входа передаёт пустую версию и показывает приветствие", async () => {
  const { handle, messages, edits, progressResets } = setup(noStartEntry);
  const { userId } = testResetEntry;
  assert.equal((await handle(post(reset))).status, ok);
  assert.deepEqual(messages, [{ chatId: userId, ...noEntryPrompt }]);
  assert.equal((await handle(post(resetConfirmWithoutEntry))).status, ok);
  assert.deepEqual(progressResets, [unversionedResetAttempt]);
  assert.deepEqual(edits, [resetEdit]);
});

Deno.test("устаревшее подтверждение с версией сохраняет исходное сообщение", async () => {
  const { handle, edits, progressResets, startVersionReads, callbackAnswers } =
    setup({ ...originalDeckConfigured, ...replacedStartEntry });
  assert.equal((await handle(post(ownerResetConfirm))).status, ok);
  assert.deepEqual(progressResets, [ownerResetAttempt]);
  assert.deepEqual(startVersionReads, []);
  assert.deepEqual(edits, []);
  assert.deepEqual(callbackAnswers, [staleResetAcknowledged]);
});

Deno.test("устаревшее подтверждение без версии сохраняет исходное сообщение", async () => {
  const { handle, edits, progressResets, startVersionReads, callbackAnswers } =
    setup(replacedStartEntry);
  assert.equal((await handle(post(resetConfirmWithoutEntry))).status, ok);
  assert.deepEqual(progressResets, [unversionedResetAttempt]);
  assert.deepEqual(startVersionReads, []);
  assert.deepEqual(edits, []);
  assert.deepEqual(callbackAnswers, [staleResetAcknowledged]);
});

Deno.test("старый запрос без обозначения колоды всегда устаревает", async () => {
  const { handle, edits, progressResets, callbackAnswers } = setup(
    noStartEntry,
  );
  for (const update of legacyConfirmations) {
    assert.equal((await handle(post(update))).status, ok);
  }
  assert.deepEqual(progressResets, []);
  assert.deepEqual(edits, []);
  assert.deepEqual(
    callbackAnswers,
    legacyConfirmations.map(() => staleResetAcknowledged),
  );
});

Deno.test("подтверждение после ошибки Telegram повторяет обновление исходного сообщения", async () => {
  const { handle, edits, progressResets, startVersionReads, callbackAnswers } =
    setup({ ...originalDeckConfigured, ...firstEditUnavailable });
  assert.equal((await handle(post(ownerResetConfirm))).status, badGateway);
  assert.equal((await handle(post(ownerResetConfirm))).status, ok);

  assert.deepEqual(progressResets, [ownerResetAttempt, ownerResetAttempt]);
  assert.deepEqual(startVersionReads, []);
  assert.deepEqual(edits, [ownerResetEdit, ownerResetEdit]);
  assert.deepEqual(callbackAnswers, [acknowledged, acknowledged]);
});

Deno.test("сброс игнорирует подтверждение из другого чата и повреждённые кнопки", async () => {
  const { handle, messages, edits, progressResets } = setup(
    originalDeckConfigured,
  );
  for (const update of rejectedResetUpdates) {
    assert.equal((await handle(post(update))).status, ok);
  }
  assert.deepEqual(progressResets, []);
  assert.deepEqual(messages, []);
  assert.deepEqual(edits, []);
});

for (const scenario of resetFavoriteCases) {
  Deno.test(scenario.title, async () => {
    const {
      config,
      cancel,
      cancelText,
      confirm,
      confirmed,
      open,
      label,
      empty,
    } = scenario;
    const { handle, edits, photos, messages, progressResets } = setup(config);
    assert.equal((await handle(post(cancel))).status, ok);
    assert.deepEqual(progressResets, []);
    const [cancelled] = edits;
    assert.equal(cancelled.text, cancelText);
    assert.equal(cancelled.replyMarkup.inline_keyboard.at(-1)?.[0].text, label);
    assert.equal((await handle(post(confirm))).status, ok);
    assert.equal((await handle(post(open))).status, ok);
    assert.deepEqual(edits.slice(1), [confirmed]);
    assert.deepEqual(messages, [empty]);
    assert.deepEqual(photos, []);
    assert.equal(progressResets.length, 1);
  });
}

for (const resetCase of resetProgressCases) {
  const { title, photoTitle, config, draw, active, confirm, confirmed, photo } =
    resetCase;
  Deno.test(title, async () => {
    const { handle, edits, photos, progressResets } = setup(config);
    assert.equal((await handle(post(draw))).status, ok);
    assert.equal((await handle(post(confirm))).status, ok);
    assert.deepEqual(edits, [confirmed]);
    assert.equal((await handle(post(active))).status, ok);
    assert.equal((await handle(post(draw))).status, ok);
    assert.deepEqual(photos, [photo]);
    assert.equal(progressResets.length, 1);
  });

  Deno.test(photoTitle, async () => {
    const started = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const { handle, photos } = setup({
      ...config,
      beforeImageRead: () => {
        started.resolve();
        return release.promise;
      },
    });
    const pendingDraw = handle(post(draw));
    await started.promise;
    const resetResponse = await handle(post(confirm)).finally(release.resolve);
    assert.equal(resetResponse.status, ok);
    assert.equal((await pendingDraw).status, ok);
    assert.deepEqual(photos, []);
  });
}

Deno.test("активное фото, прочитанное до сброса, пропускается после загрузки", async () => {
  const [{ config, active, confirm }] = resetProgressCases;
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const { handle, photos } = setup({
    ...config,
    beforeImageRead: () => {
      started.resolve();
      return release.promise;
    },
  });
  const pendingPhoto = handle(post(active));
  await started.promise;
  const resetResponse = await handle(post(confirm)).finally(release.resolve);
  assert.equal(resetResponse.status, ok);
  assert.equal((await pendingPhoto).status, ok);
  assert.deepEqual(photos, []);
});

Deno.test("сброс при финальной проверке блокирует прежние фото", async () => {
  const [{ config, draw, active, confirm, confirmed }] = resetProgressCases;
  for (const update of [draw, active]) {
    const started = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const { handle, edits, photos } = setup({
      ...config,
      beforeDeliveryRead: () => {
        started.resolve();
        return release.promise;
      },
    });
    const pendingPhoto = handle(post(update));
    await started.promise;
    const resetResponse = await handle(post(confirm)).finally(release.resolve);
    assert.equal(resetResponse.status, ok);
    assert.equal((await pendingPhoto).status, ok);
    assert.deepEqual(edits, [confirmed]);
    assert.deepEqual(photos, []);
  }
});

Deno.test("новый запрос сброса без /start получает новую версию, старая кнопка показывает уведомление", async () => {
  const { handle, messages, edits, callbackAnswers } = setup(noStartEntry);
  const { userId } = testResetEntry;
  assert.equal((await handle(post(resetConfirmWithoutEntry))).status, ok);
  assert.equal((await handle(post(otherUnversionedConfirmation))).status, ok);
  assert.deepEqual(callbackAnswers, [acknowledged, staleResetAcknowledged]);
  assert.deepEqual(edits, [resetEdit]);
  assert.equal((await handle(post(reset))).status, ok);
  assert.deepEqual(messages, [{ chatId: userId, ...resetEpochPrompt }]);
});

Deno.test("ошибка проверки живости квитанции пропускает PNG и разрешает повтор события", async () => {
  const [{ config, draw }] = resetProgressCases;
  const { delivery } = resetProgressFailures;
  const { handle, photos } = setup({ ...config, ...delivery });
  assert.equal((await handle(post(draw))).status, serviceUnavailable);
  assert.deepEqual(photos, []);
});

for (const { title, config, update, draw, card, photo } of drawCases) {
  Deno.test(title, async () => {
    const { handle, callbackAnswers, draws, imageReads, photos, messages } =
      setup({ ...config, issuedCard: card });
    assert.equal((await handle(post(update))).status, ok);
    assert.deepEqual(draws, [draw]);
    assert.deepEqual(imageReads, [card.storage_path]);
    assert.deepEqual(photos, [photo]);
    assert.deepEqual(callbackAnswers, [acknowledged]);
    assert.deepEqual(messages, []);
  });
}

Deno.test("пустой выбор и неподдерживаемая кнопка подтверждают нажатие, а доступ читается только для выбора", async () => {
  const {
    handle,
    accessReads,
    callbackAnswers,
    draws,
    imageReads,
    messages,
    photos,
  } = setup(emptyDraw);
  assert.equal((await handle(post(sampleDraw.update))).status, ok);
  assert.equal((await handle(post(stale))).status, ok);
  assert.deepEqual(callbackAnswers, [acknowledged, acknowledged]);
  assert.deepEqual(accessReads, [sampleDraw.draw.userId]);
  assert.deepEqual(draws, [sampleDraw.draw]);
  assert.deepEqual(imageReads, []);
  assert.deepEqual(messages, []);
  assert.deepEqual(photos, []);
});

for (const restartCase of categoryRestartCases) {
  const { title, restartTitle } = restartCase;
  Deno.test(title, async () => {
    const {
      drawConfig,
      randomUpdate,
      selectedUpdate,
      draws: expectedDraws,
      path,
      cardPhoto,
      notice,
      finalPool,
    } = restartCase;
    const last = setup(drawConfig);
    assert.equal((await last.handle(post(randomUpdate))).status, ok);
    assert.equal((await last.handle(post(selectedUpdate))).status, ok);
    assert.deepEqual(last.draws, expectedDraws);
    assert.deepEqual(last.imageReads, [path, path]);
    assert.deepEqual(last.photos, [cardPhoto, cardPhoto]);
    assert.deepEqual(last.messages, []);

    const empty = setup({ ...drawConfig, ...emptyDraw });
    assert.equal((await empty.handle(post(selectedUpdate))).status, ok);
    assert.deepEqual(empty.messages, [notice]);
    assert.deepEqual(empty.photos, []);
    assert.deepEqual(empty.imageReads, []);
    assert.deepEqual(empty.categoryRestarts, []);

    const reopened = setup(finalPool.config);
    assert.equal((await reopened.handle(post(selectedUpdate))).status, ok);
    assert.deepEqual(reopened.photos, [finalPool.photo]);
    assert.deepEqual(reopened.messages, []);

    const fullyEmpty = setup(emptyDraw);
    assert.equal((await fullyEmpty.handle(post(selectedUpdate))).status, ok);
    assert.deepEqual(fullyEmpty.messages, []);
    assert.deepEqual(fullyEmpty.photos, []);
  });

  Deno.test(restartTitle, async () => {
    const { restartConfig, restart, request, back, confirmed, menu } =
      restartCase;
    const {
      handle,
      categoryRestarts,
      draws,
      imageReads,
      messages,
      photos,
      edits,
    } = setup(restartConfig);
    assert.equal((await handle(post(restart))).status, ok);
    assert.equal((await handle(post(back))).status, ok);
    assert.deepEqual(categoryRestarts, [request]);
    assert.deepEqual(messages, [confirmed, menu]);
    assert.deepEqual(draws, []);
    assert.deepEqual(imageReads, []);
    assert.deepEqual(photos, []);
    assert.deepEqual(edits, []);
  });
}

Deno.test("старая кнопка перезапуска проверяет текущую колоду, группа и неизвестная категория её не вызывают", async () => {
  const { rejected, stale, expectedRequest } = categoryRestartFailures;
  const { handle, categoryRestarts, messages, draws } = setup();
  for (const update of rejected) {
    assert.equal((await handle(post(update))).status, ok);
  }
  assert.deepEqual(categoryRestarts, []);
  assert.equal((await handle(post(stale))).status, ok);
  assert.deepEqual(categoryRestarts, [expectedRequest]);
  assert.deepEqual(messages, []);
  assert.deepEqual(draws, []);
});

Deno.test("ошибка записи перезапуска категории возвращает 503 без сообщения", async () => {
  const [{ restart, request }] = categoryRestartCases;
  const { unavailable } = categoryRestartFailures;
  const { handle, categoryRestarts, messages, photos } = setup(unavailable);
  assert.equal((await handle(post(restart))).status, serviceUnavailable);
  assert.deepEqual(categoryRestarts, [request]);
  assert.deepEqual(messages, []);
  assert.deepEqual(photos, []);
});

Deno.test("после отказа Telegram повтор перезапуска использует то же событие и подтверждение", async () => {
  const [{ restart, request, confirmed }] = categoryRestartCases;
  const { firstSendFailure } = categoryRestartFailures;
  const { handle, categoryRestarts, messages, draws } = setup(firstSendFailure);
  assert.equal((await handle(post(restart))).status, badGateway);
  assert.equal((await handle(post(restart))).status, ok);
  assert.deepEqual(categoryRestarts, [request, request]);
  assert.deepEqual(messages, [confirmed, confirmed]);
  assert.deepEqual(draws, []);
});

Deno.test("ошибка подтверждения нажатия не мешает выдать карту", async () => {
  const { handle, photos } = setup(callbackUnavailable);
  assert.equal((await handle(post(sampleDraw.update))).status, ok);
  assert.deepEqual(photos, [sampleDraw.photo]);
});

for (
  const {
    title,
    config,
    first,
    next,
    entry,
    show,
    showBeforeNextDraw,
    showAgain,
  } of activeCardCases
) {
  Deno.test(title, async () => {
    const {
      handle,
      draws,
      activeCardReads,
      photos,
      imageReads,
      messages,
      edits,
    } = setup(config);
    assert.equal((await handle(post(first.update))).status, ok);
    assert.equal((await handle(post(show))).status, ok);
    assert.equal((await handle(post(showBeforeNextDraw))).status, ok);
    assert.equal((await handle(post(next.update))).status, ok);
    assert.equal((await handle(post(showAgain))).status, ok);
    assert.deepEqual(draws, [first.draw, next.draw]);
    assert.deepEqual(activeCardReads, [entry, entry, entry]);
    const expectedPhotos = [
      first.photo,
      first.photo,
      first.photo,
      next.photo,
      next.photo,
    ];
    assert.deepEqual(photos, expectedPhotos);
    assert.deepEqual(
      await Promise.all(photos.map(readPhotoBytes)),
      await Promise.all(expectedPhotos.map(readPhotoBytes)),
    );
    assert.notDeepEqual(
      await readPhotoBytes(first.photo),
      await readPhotoBytes(next.photo),
    );
    const { storage_path: firstPath } = first.card;
    const { storage_path: nextPath } = next.card;
    assert.deepEqual(imageReads, [
      firstPath,
      firstPath,
      firstPath,
      nextPath,
      nextPath,
    ]);
    assert.deepEqual(messages, []);
    assert.deepEqual(edits, []);
  });
}

Deno.test("старая кнопка проверяет доступ заново и без карты подтверждает только нажатие", async () => {
  const { empty, wrongDeck, group } = activeCardFailures;
  const {
    handle,
    callbackAnswers,
    activeCardReads,
    draws,
    imageReads,
    photos,
  } = setup(empty.config);
  assert.equal((await handle(post(group))).status, ok);
  assert.deepEqual(activeCardReads, []);
  assert.equal((await handle(post(empty.show))).status, ok);
  assert.deepEqual(activeCardReads, [empty.entry]);
  assert.deepEqual(callbackAnswers, [acknowledged]);
  assert.deepEqual(draws, []);
  assert.deepEqual(imageReads, []);
  assert.deepEqual(photos, []);

  const mismatched = setup(wrongDeck.config);
  assert.equal(
    (await mismatched.handle(post(wrongDeck.show))).status,
    serviceUnavailable,
  );
  assert.deepEqual(mismatched.activeCardReads, [empty.entry]);
  assert.deepEqual(mismatched.imageReads, []);
});

Deno.test("ошибка чтения активной карты возвращает 503 без обращения в Storage", async () => {
  const [{ show, entry }] = activeCardCases;
  const { read } = activeCardFailures;
  const { handle, activeCardReads, imageReads, draws } = setup(read);
  assert.equal((await handle(post(show))).status, serviceUnavailable);
  assert.deepEqual(activeCardReads, [entry]);
  assert.deepEqual(imageReads, []);
  assert.deepEqual(draws, []);
});

for (const { title, config, attempts } of activeDeliveryFailures) {
  Deno.test(title, async () => {
    const [{ show, entry, first: { card, photo } }] = activeCardCases;
    const { handle, activeCardReads, imageReads, photos, draws } = setup({
      ...config,
      activeCard: card,
    });
    assert.equal((await handle(post(show))).status, badGateway);
    assert.equal((await handle(post(show))).status, ok);
    const { storage_path: path } = card;
    assert.deepEqual(activeCardReads, [entry, entry]);
    assert.deepEqual(imageReads, [path, path]);
    assert.deepEqual(photos, Array.from({ length: attempts }, () => photo));
    assert.deepEqual(draws, []);
  });
}

Deno.test("при повторном входе и возврате из справки или карты показываются текущие остатки", async () => {
  const { handle, messages, remainingReads } = setup(currentRemainingConfig);
  const { userId } = firstRegistration;
  assert.equal((await handle(post(start))).status, ok);
  assert.equal((await handle(post(repeatedStart))).status, ok);
  assert.equal((await handle(post(help))).status, ok);
  assert.equal((await handle(post(back))).status, ok);
  assert.equal((await handle(post(cardBack))).status, ok);
  assert.deepEqual(messages.slice(1), [
    currentMenu,
    { chatId: userId, ...testHelpMenu },
    currentMenu,
    currentMenu,
  ]);
  assert.deepEqual(remainingReads, [
    testResetEntry,
    testResetEntry,
    testResetEntry,
    testResetEntry,
  ]);
});

Deno.test("отмена сброса показывает актуальные остатки без изменения прогресса", async () => {
  const { handle, edits, progressResets, remainingReads } = setup(
    currentRemainingConfig,
  );
  assert.equal((await handle(post(resetCancel))).status, ok);
  assert.deepEqual(edits, [currentCancelEdit]);
  assert.deepEqual(progressResets, []);
  assert.deepEqual(remainingReads, [testResetEntry]);
});

Deno.test("сброс и повтор используют полный снимок, после нового /start старое подтверждение устаревает", async () => {
  const {
    handle,
    edits,
    messages,
    progressResets,
    startVersionReads,
    remainingReads,
    draws,
    callbackAnswers,
  } = setup(currentRemainingConfig);
  assert.equal((await handle(post(reset))).status, ok);
  assert.equal((await handle(post(testResetConfirm))).status, ok);
  assert.deepEqual(edits, [resetEdit]);

  assert.equal((await handle(post(testResetConfirm))).status, ok);
  assert.equal((await handle(post(freshStartAfterReset))).status, ok);
  assert.equal((await handle(post(testResetConfirm))).status, ok);
  assert.deepEqual(edits, [resetEdit, resetEdit]);
  assert.deepEqual(messages.at(-1), freshTestIntro);
  assert.deepEqual(progressResets, [
    testResetAttempt,
    testResetAttempt,
    testResetAttempt,
  ]);
  assert.deepEqual(startVersionReads, [testResetEntry]);
  assert.deepEqual(remainingReads, [testResetEntry]);
  assert.deepEqual(callbackAnswers, [
    acknowledged,
    acknowledged,
    staleResetAcknowledged,
  ]);
  assert.deepEqual(draws, []);
});

Deno.test("ошибка атомарного сброса возвращает 503 без редактирования вопроса", async () => {
  const { mutation } = resetProgressFailures;
  const { handle, edits, callbackAnswers } = setup(mutation);
  assert.equal(
    (await handle(post(testResetConfirm))).status,
    serviceUnavailable,
  );
  assert.deepEqual(edits, []);
  assert.deepEqual(callbackAnswers, [acknowledged]);
});

Deno.test("ошибка чтения остатков возвращает 503 и пропускает отправку меню", async () => {
  const { handle, messages, remainingReads } = setup(remainingUnavailable);
  assert.equal((await handle(post(start))).status, serviceUnavailable);
  assert.deepEqual(remainingReads, [testResetEntry]);
  assert.deepEqual(messages, []);
});

Deno.test("ошибка выбора карты возвращает 503 без чтения фото и ответа с изображением", async () => {
  const { handle, draws, imageReads, photos, messages } = setup(
    drawUnavailable,
  );
  assert.equal(
    (await handle(post(sampleDraw.update))).status,
    serviceUnavailable,
  );
  assert.deepEqual(draws, [sampleDraw.draw]);
  assert.deepEqual(imageReads, []);
  assert.deepEqual(photos, []);
  assert.deepEqual(messages, []);
});

Deno.test("после сбоя Storage повтор события отправляет ту же карту", async () => {
  const { handle, draws, imageReads, photos, messages } = setup(
    firstImageUnavailable,
  );
  const { update, draw, card: { storage_path }, photo } = sampleDraw;
  assert.equal((await handle(post(update))).status, badGateway);
  assert.deepEqual(photos, []);
  assert.equal((await handle(post(update))).status, ok);
  assert.deepEqual(draws, [draw, draw]);
  assert.deepEqual(imageReads, [storage_path, storage_path]);
  assert.deepEqual(photos, [photo]);
  assert.deepEqual(messages, []);
});

Deno.test("после сбоя отправки фото повтор события использует тот же выбор", async () => {
  const { handle, draws, imageReads, photos, messages } = setup(
    firstPhotoUnavailable,
  );
  const { update, draw, card: { storage_path }, photo } = sampleDraw;
  assert.equal((await handle(post(update))).status, badGateway);
  assert.equal((await handle(post(update))).status, ok);
  assert.deepEqual(draws, [draw, draw]);
  assert.deepEqual(imageReads, [storage_path, storage_path]);
  assert.deepEqual(photos, [photo, photo]);
  assert.deepEqual(messages, []);
});

Deno.test("при ошибке PostgreSQL вызов Telegram пропускается", async () => {
  const { handle, calls } = setup(databaseUnavailable);
  assert.equal((await handle(post(start))).status, serviceUnavailable);
  assert.deepEqual(calls, databaseOnly);
});

Deno.test("возврат открывает меню, если Telegram отклонил подтверждение кнопки", async () => {
  const { handle, calls, messages } = setup(callbackUnavailable);
  const { status: actualStatus } = await handle(post(back));
  assert.equal(actualStatus, ok);
  assert.deepEqual(calls, backCalls);
  const [{ text }] = messages;
  assert.equal(text, mainMenu);
});

Deno.test("ошибка Telegram подтверждается статусом 502", async () => {
  const { handle, calls } = setup(sendUnavailable);
  assert.equal((await handle(post(start))).status, badGateway);
  assert.deepEqual(calls, registeredAndSent);
});
