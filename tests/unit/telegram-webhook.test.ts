import assert from "node:assert/strict";

import type { CardPhoto, MenuMessage } from "../../src/services/menu.ts";
import { parseTelegramOwnerId } from "../../src/telegram/updates.ts";
import { createWebhookHandler } from "../../src/telegram/webhook.ts";
import type {
  CardCategory,
  CardRemaining,
  IssuedCard,
} from "../../src/types/card-catalog.ts";
import type { DeckId } from "../../src/types/deck.ts";
import { menuReplies, resetReplies, resetVersion } from "../fixtures/menu.ts";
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
  dependencyCalls,
  drawCases,
  emptyUpdate,
  firstEditUnavailable,
  firstRegistration,
  help,
  helpAndBackCalls,
  helpFromOnboarding,
  initialRemaining,
  issuanceFailures,
  issuedCardImages,
  noCalls,
  noStartEntry,
  originalDeckConfigured,
  otherUpdates,
  ownerIdSettings,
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
  resetUpdates,
  secondRegistration,
  sendError,
  sendUnavailable,
  staleResetAcknowledged,
  start,
  status,
  testResetAttempt,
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
const { test: testResetEntry, original: originalResetEntry } = resetEntries;
const {
  requested: reset,
  cancelled: resetCancel,
  confirmedByOwner: ownerResetConfirm,
  confirmedByTestUser: testResetConfirm,
  confirmedWithoutEntry: resetConfirmWithoutEntry,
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
  confirmed: currentConfirmEdit,
  intro: currentIntro,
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

const readPhotoBytes = async ({ photo }: CardPhoto) =>
  new Uint8Array(await photo.arrayBuffer());

function setup(
  {
    isDatabaseReady = true,
    isSendAvailable = true,
    isFirstSendAvailable = true,
    isCallbackAvailable = true,
    isFirstEditAvailable = true,
    isRemainingAvailable = true,
    isDrawAvailable = true,
    isRestartAvailable = true,
    isActiveReadAvailable = true,
    isFirstImageAvailable = true,
    isFirstPhotoAvailable = true,
    ownerId,
    startVersion = resetVersion,
    remaining,
    issuedCard = sampleDraw.card,
    activeCard = null,
    subsequentCard = issuedCard,
    exhaustedCategory = null,
    restoredCount = null,
  }: {
    isDatabaseReady?: boolean;
    isSendAvailable?: boolean;
    isFirstSendAvailable?: boolean;
    isCallbackAvailable?: boolean;
    isFirstEditAvailable?: boolean;
    isRemainingAvailable?: boolean;
    isDrawAvailable?: boolean;
    isRestartAvailable?: boolean;
    isActiveReadAvailable?: boolean;
    isFirstImageAvailable?: boolean;
    isFirstPhotoAvailable?: boolean;
    ownerId?: number;
    startVersion?: string | null;
    remaining?: CardRemaining;
    issuedCard?: IssuedCard | null;
    activeCard?: IssuedCard | null;
    subsequentCard?: IssuedCard | null;
    exhaustedCategory?: CardCategory | null;
    restoredCount?: number | null;
  } = {},
) {
  const calls: string[] = [];
  const registrations: (MenuEntry & { updateId: number })[] = [];
  const messages: (MenuMessage & { chatId: number })[] = [];
  const edits: (MenuMessage & { chatId: number; messageId: number })[] = [];
  const startVersionReads: MenuEntry[] = [];
  const startResets: (MenuEntry & { version: string })[] = [];
  const remainingReads: MenuEntry[] = [];
  const activeCardReads: MenuEntry[] = [];
  const draws:
    (MenuEntry & { updateId: number; category: CardCategory | null })[] = [];
  const categoryRestarts:
    (MenuEntry & { updateId: number; category: CardCategory })[] = [];
  const imageReads: string[] = [];
  const photos: (CardPhoto & { chatId: number })[] = [];
  const callbackAnswers: { queryId: string; text?: string }[] = [];
  const firstUpdates = new Map<number, number>();
  let currentStartVersion = startVersion;
  let currentActiveCard = activeCard;
  let currentRemaining = remaining;
  const issuanceDependencies = {
    readMenuState: (userId: number, deckId: DeckId) => {
      remainingReads.push({ userId, deckId });
      return isRemainingAvailable
        ? Promise.resolve({
          remaining: currentRemaining ?? initialRemaining[deckId],
          isActiveCardAvailable: currentActiveCard !== null,
        })
        : Promise.reject(new Error(databaseError));
    },
    readActiveCard: (userId: number, deckId: DeckId) => {
      activeCardReads.push({ userId, deckId });
      return isActiveReadAvailable
        ? Promise.resolve(currentActiveCard)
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
      if (restoredCount === null) return Promise.resolve(null);
      currentRemaining = {
        ...(currentRemaining ?? initialRemaining[deckId]),
        [category]: restoredCount,
      };
      return Promise.resolve(restoredCount);
    },
    readCardImage: (path: string) => {
      imageReads.push(path);
      const photo = issuedCardImages.get(path);
      const isAvailable = isFirstImageAvailable || imageReads.length > 1;
      if (!isAvailable || !photo) {
        return Promise.reject(new Error(storageError));
      }
      return Promise.resolve(photo);
    },
    sendCardPhoto: (chatId: number, photo: CardPhoto) => {
      photos.push({ ...photo, chatId });
      const isAvailable = isFirstPhotoAvailable || photos.length > 1;
      return isAvailable
        ? Promise.resolve()
        : Promise.reject(new Error(sendError));
    },
  };
  const resetDependencies = {
    readStartVersion: (userId: number, deckId: DeckId) => {
      startVersionReads.push({ userId, deckId });
      return Promise.resolve(currentStartVersion);
    },
    resetStart: (userId: number, deckId: DeckId, version: string) => {
      startResets.push({ userId, deckId, version });
      const isCurrentVersion = currentStartVersion === version;
      if (isCurrentVersion) currentStartVersion = null;
      return Promise.resolve(isCurrentVersion);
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
    ownerId,
    ...resetDependencies,
    ...issuanceDependencies,
    registerStart: (userId, deckId, updateId) => {
      calls.push(database);
      if (!isDatabaseReady) return Promise.reject(new Error(databaseError));
      registrations.push({ userId, deckId, updateId });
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
    calls,
    registrations,
    messages,
    callbackAnswers,
    edits,
    startVersionReads,
    startResets,
    remainingReads,
    activeCardReads,
    draws,
    categoryRestarts,
    imageReads,
    photos,
  };
}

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

Deno.test("личный чат владельца получает оригинальную колоду", async () => {
  const { handle, registrations, messages } = setup(originalDeckConfigured);
  assert.equal((await handle(post(ownerStart))).status, ok);
  assert.deepEqual(registrations, [ownerRegistration]);
  const { userId } = ownerRegistration;
  assert.deepEqual(messages, [{ chatId: userId, ...originalOnboarding }]);
});

Deno.test("оригинальная колода требует числовой ID в настройке владельца", () => {
  const { raw, parsed, invalid } = ownerIdSettings;
  assert.equal(parseTelegramOwnerId(raw), parsed);
  for (const value of invalid) {
    assert.equal(parseTelegramOwnerId(value), undefined);
  }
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
  const { handle, messages, edits, startVersionReads, startResets } = setup();
  const { userId } = testResetEntry;
  assert.equal((await handle(post(reset))).status, ok);
  assert.deepEqual(messages, [{ chatId: userId, ...resetPrompt }]);
  assert.deepEqual(startVersionReads, [testResetEntry]);
  assert.deepEqual(startResets, []);
  assert.deepEqual(edits, []);
});

Deno.test("отмена сброса заменяет исходный вопрос обычным меню без записи", async () => {
  const { handle, messages, edits, startResets, callbackAnswers } = setup();
  assert.equal((await handle(post(resetCancel))).status, ok);
  assert.deepEqual(startResets, []);
  assert.deepEqual(messages, []);
  assert.deepEqual(callbackAnswers, [acknowledged]);
  assert.deepEqual(edits, [cancelledResetEdit]);
});

Deno.test("подтверждение сброса сбрасывает первый вход владелицы и показывает приветствие", async () => {
  const { handle, messages, edits, startResets, callbackAnswers } = setup(
    originalDeckConfigured,
  );
  assert.equal((await handle(post(ownerResetConfirm))).status, ok);
  assert.deepEqual(startResets, [ownerResetAttempt]);
  assert.deepEqual(messages, []);
  assert.deepEqual(callbackAnswers, [acknowledged]);
  assert.deepEqual(edits, [ownerResetEdit]);
});

Deno.test("/reset без отметки первого входа показывает приветствие без записи", async () => {
  const { handle, messages, edits, startResets } = setup(noStartEntry);
  const { userId } = testResetEntry;
  assert.equal((await handle(post(reset))).status, ok);
  assert.deepEqual(messages, [{ chatId: userId, ...noEntryPrompt }]);
  assert.equal((await handle(post(resetConfirmWithoutEntry))).status, ok);
  assert.deepEqual(startResets, []);
  assert.deepEqual(edits, [resetEdit]);
});

Deno.test("устаревшее подтверждение с версией сохраняет исходное сообщение", async () => {
  const { handle, edits, startResets, startVersionReads, callbackAnswers } =
    setup({ ...originalDeckConfigured, ...replacedStartEntry });
  assert.equal((await handle(post(ownerResetConfirm))).status, ok);
  assert.deepEqual(startResets, [ownerResetAttempt]);
  assert.deepEqual(startVersionReads, [originalResetEntry]);
  assert.deepEqual(edits, []);
  assert.deepEqual(callbackAnswers, [staleResetAcknowledged]);
});

Deno.test("устаревшее подтверждение без версии сохраняет исходное сообщение", async () => {
  const { handle, edits, startResets, startVersionReads, callbackAnswers } =
    setup(replacedStartEntry);
  assert.equal((await handle(post(resetConfirmWithoutEntry))).status, ok);
  assert.deepEqual(startResets, []);
  assert.deepEqual(startVersionReads, [testResetEntry]);
  assert.deepEqual(edits, []);
  assert.deepEqual(callbackAnswers, [staleResetAcknowledged]);
});

Deno.test("подтверждение после ошибки Telegram повторяет обновление исходного сообщения", async () => {
  const { handle, edits, startResets, startVersionReads, callbackAnswers } =
    setup({ ...originalDeckConfigured, ...firstEditUnavailable });
  assert.equal((await handle(post(ownerResetConfirm))).status, badGateway);
  assert.equal((await handle(post(ownerResetConfirm))).status, ok);

  assert.deepEqual(startResets, [ownerResetAttempt, ownerResetAttempt]);
  assert.deepEqual(startVersionReads, [originalResetEntry]);
  assert.deepEqual(edits, [ownerResetEdit, ownerResetEdit]);
  assert.deepEqual(callbackAnswers, [acknowledged, acknowledged]);
});

Deno.test("сброс игнорирует подтверждение из другого чата и повреждённые кнопки", async () => {
  const { handle, messages, edits, startResets } = setup(
    originalDeckConfigured,
  );
  for (const update of rejectedResetUpdates) {
    assert.equal((await handle(post(update))).status, ok);
  }
  assert.deepEqual(startResets, []);
  assert.deepEqual(messages, []);
  assert.deepEqual(edits, []);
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

Deno.test("пустой выбор и старая кнопка только подтверждают нажатие", async () => {
  const { handle, callbackAnswers, draws, imageReads, messages, photos } =
    setup(emptyDraw);
  assert.equal((await handle(post(sampleDraw.update))).status, ok);
  assert.equal((await handle(post(stale))).status, ok);
  assert.deepEqual(callbackAnswers, [acknowledged, acknowledged]);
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
    assert.deepEqual(empty.imageReads, []);
    assert.deepEqual(empty.categoryRestarts, []);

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
    const { handle, draws, activeCardReads, photos, imageReads, edits } = setup(
      config,
    );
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
  const { handle, edits, startResets, remainingReads } = setup(
    currentRemainingConfig,
  );
  assert.equal((await handle(post(resetCancel))).status, ok);
  assert.deepEqual(edits, [currentCancelEdit]);
  assert.deepEqual(startResets, []);
  assert.deepEqual(remainingReads, [testResetEntry]);
});

Deno.test("подтверждение сброса и повтор события показывают те же актуальные остатки, что и /start", async () => {
  const {
    handle,
    edits,
    messages,
    startResets,
    startVersionReads,
    remainingReads,
    draws,
  } = setup(currentRemainingConfig);
  assert.equal((await handle(post(reset))).status, ok);
  assert.equal((await handle(post(testResetConfirm))).status, ok);
  assert.deepEqual(edits, [currentConfirmEdit]);

  assert.equal((await handle(post(testResetConfirm))).status, ok);
  assert.equal((await handle(post(start))).status, ok);
  assert.deepEqual(edits, [currentConfirmEdit, currentConfirmEdit]);
  assert.deepEqual(messages.at(-1), currentIntro);
  assert.deepEqual(startResets, [testResetAttempt, testResetAttempt]);
  assert.deepEqual(startVersionReads, [testResetEntry, testResetEntry]);
  assert.deepEqual(remainingReads, [
    testResetEntry,
    testResetEntry,
    testResetEntry,
  ]);
  assert.deepEqual(draws, []);
});

Deno.test("подтверждение сброса без остатков для меню возвращает 503", async () => {
  const { handle, edits, callbackAnswers } = setup(remainingUnavailable);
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
