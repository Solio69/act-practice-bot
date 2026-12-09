import { HTTP_METHOD } from "../../src/lib/http.ts";

import { cardPngExtension, cardPngSamples } from "./card-png.ts";
import {
  favoriteButton,
  favoriteNotifications,
  favoriteRemoveLabel,
} from "./favorite-card.ts";
import {
  back,
  drawCallbacks,
  drawRandom,
  helpCommand,
  menuReplies,
  menuStockCases,
  originalDeckId,
  resetCallbacks,
  resetReplies,
  resetVersion,
  testDeckId,
} from "./menu.ts";
import { secretHeader, testWebhookSecret, webhookPath } from "./telegram.ts";

const { GET, POST } = HTTP_METHOD;
const localOrigin = "http://localhost";
const webhookUrl = `${localOrigin}${webhookPath}`;
const malformedBody = "{";
const startCommand = "/start";
const resetCommand = "/reset";
const privateChatType = "private";
const groupChatType = "group";
const callbackId = "menu-test";
const chatId = 123;
const ownerId = 456;
const groupId = -10;
const differentLengthSecret = "wrong-secret";
const sameLengthSecret = "test-webhook-masked";
const staleAction = "old:menu";
const database = "database";
const send = "send";
const acknowledge = "acknowledge";
const firstUpdateId = 1;
const secondUpdateId = 4;
const chat = { id: chatId, type: privateChatType };
const from = { id: chatId };
const privateContext = { chat, from };

export const start = {
  update_id: firstUpdateId,
  message: { text: startCommand, ...privateContext },
};
export const repeatedStart = { ...start, update_id: secondUpdateId };

const telegramSentAtSeconds = 1_800_000_000;
const proxyReceivedAt = "1800000000421";
const devTimingHeader = "x-act-dev-proxy-received-at";
export const devStartTiming = {
  requestHeader: devTimingHeader,
  responseHeader: "x-act-dev-start-timing",
  proxyReceivedAt,
  first: {
    ...start,
    message: { ...start.message, date: telegramSentAtSeconds },
  },
  repeat: {
    ...repeatedStart,
    message: { ...repeatedStart.message, date: telegramSentAtSeconds },
  },
  expectedAge: 421,
  firstResult: "first",
  repeatResult: "repeat",
  suppressedResult: "suppressed",
  invalidSecret: "synthetic-invalid-token",
  measuredFields: [
    "edge_ms",
    "access_ms",
    "register_ms",
    "menu_ms",
    "telegram_ms",
  ],
  unavailableAfterAccess: ["register_ms", "menu_ms", "telegram_ms"],
};
export const help = {
  update_id: 5,
  message: { text: helpCommand, ...privateContext },
};
const tappedCommandUpdateId = 13;
const botCommandEntity = {
  type: "bot_command",
  offset: 0,
  length: helpCommand.length,
};
export const helpFromOnboarding = {
  update_id: tappedCommandUpdateId,
  message: { ...help.message, entities: [botCommandEntity] },
};
export const ownerStart = {
  update_id: 6,
  message: {
    text: startCommand,
    chat: { id: ownerId, type: privateChatType },
    from: { id: ownerId },
  },
};
const secondReaderId = 789;
const secondReaderUpdateId = 56;
const secondReaderStart = {
  update_id: secondReaderUpdateId,
  message: {
    text: startCommand,
    chat: { id: secondReaderId, type: privateChatType },
    from: { id: secondReaderId },
  },
};
export const multipleOriginalReaders = {
  originalDeckUsers: [ownerId, secondReaderId],
  starts: [ownerStart, secondReaderStart, start],
  reads: [ownerId, secondReaderId, chatId],
  messages: [
    { chatId: ownerId, ...menuReplies.originalOnboarding },
    { chatId: secondReaderId, ...menuReplies.originalOnboarding },
    { chatId, ...menuReplies.testOnboarding },
  ],
};
const callback = { id: callbackId, message: { chat }, from };
export const callbackUpdates = {
  back: { update_id: 7, callback_query: { ...callback, data: back } },
  stale: { update_id: 9, callback_query: { ...callback, data: staleAction } },
};

const resetUpdateIds = {
  requested: 14,
  cancelled: 15,
  confirmedByOwner: 16,
  confirmedWithoutEntry: 17,
  wrongChat: 18,
  wrongMessage: 19,
  missingMessageId: 20,
  badVersion: 21,
  confirmedByTestUser: 33,
};
export const resetPromptMessageId = 47;
const resetMessage = {
  chat,
  message_id: resetPromptMessageId,
  text: resetReplies.prompt.text,
};
const resetCallback = { ...callback, message: resetMessage };
const invalidVersion = "invalid-version";
const { chat: ownerChat, from: ownerSender } = ownerStart.message;
const {
  cancel,
  confirm,
  legacyWithVersion,
  withoutEntry,
  versionedConfirm,
  originalVersionedConfirm,
} = resetCallbacks;
export const resetUpdates = {
  requested: {
    update_id: resetUpdateIds.requested,
    message: { text: resetCommand, ...privateContext },
  },
  cancelled: {
    update_id: resetUpdateIds.cancelled,
    callback_query: { ...resetCallback, data: cancel },
  },
  confirmedByOwner: {
    update_id: resetUpdateIds.confirmedByOwner,
    callback_query: {
      ...resetCallback,
      from: ownerSender,
      message: { ...resetMessage, chat: ownerChat },
      data: originalVersionedConfirm,
    },
  },
  confirmedByTestUser: {
    update_id: resetUpdateIds.confirmedByTestUser,
    callback_query: { ...resetCallback, data: versionedConfirm },
  },
  confirmedWithoutEntry: {
    update_id: resetUpdateIds.confirmedWithoutEntry,
    callback_query: { ...resetCallback, data: withoutEntry },
  },
  legacyConfirmations: [confirm, legacyWithVersion].map((data, index) => ({
    update_id: resetUpdateIds.confirmedWithoutEntry + index,
    callback_query: { ...resetCallback, data },
  })),
  rejected: [
    {
      update_id: resetUpdateIds.wrongChat,
      callback_query: {
        ...resetCallback,
        from: ownerSender,
        data: versionedConfirm,
      },
    },
    {
      update_id: resetUpdateIds.wrongMessage,
      callback_query: {
        ...resetCallback,
        message: { ...resetMessage, text: menuReplies.mainMenu },
        data: versionedConfirm,
      },
    },
    {
      update_id: resetUpdateIds.missingMessageId,
      callback_query: {
        ...resetCallback,
        message: { chat, text: resetMessage.text },
        data: versionedConfirm,
      },
    },
    {
      update_id: resetUpdateIds.badVersion,
      callback_query: {
        ...resetCallback,
        data: `${confirm}:${invalidVersion}`,
      },
    },
  ],
};
export const resetEntries = {
  test: { userId: chatId, deckId: testDeckId },
  original: { userId: ownerId, deckId: originalDeckId },
};
export const ownerResetAttempt = {
  ...resetEntries.original,
  updateId: resetUpdateIds.confirmedByOwner,
  version: resetVersion,
};
export const testResetAttempt = {
  ...resetEntries.test,
  updateId: resetUpdateIds.confirmedByTestUser,
  version: resetVersion,
};
export const unversionedResetAttempt = {
  ...resetEntries.test,
  updateId: resetUpdateIds.confirmedWithoutEntry,
  version: null,
};
const { cancelled, confirmed, ownerConfirmed } = resetReplies;
export const resetEdits = {
  cancelled: { ...cancelled, chatId, messageId: resetPromptMessageId },
  confirmed: { ...confirmed, chatId, messageId: resetPromptMessageId },
  ownerConfirmed: {
    ...ownerConfirmed,
    chatId: ownerId,
    messageId: resetPromptMessageId,
  },
};
export const noStartEntry = { startVersion: null };
export const otherUnversionedConfirmation = {
  ...resetUpdates.confirmedWithoutEntry,
  update_id: resetUpdateIds.confirmedByTestUser,
};
const newStartVersion = "1a05cd01-a787-4bdb-97ba-9bef3f71cb2c";
export const replacedStartEntry = { startVersion: newStartVersion };
export const resetEpoch = "41caea6e-3274-4030-b8cb-331c38636125";
export const resetEpochPrompt = {
  ...resetReplies.prompt,
  replyMarkup: {
    inline_keyboard: [[
      resetReplies.prompt.replyMarkup.inline_keyboard[0][0],
      {
        ...resetReplies.prompt.replyMarkup.inline_keyboard[0][1],
        callback_data: `${withoutEntry}:${resetEpoch}`,
      },
    ]],
  },
};
export const firstEditUnavailable = { isFirstEditAvailable: false };
export const otherUpdates = [
  {
    update_id: 2,
    message: {
      text: startCommand,
      chat: { id: groupId, type: groupChatType },
      from,
    },
  },
  { update_id: 3, callback_query: { id: callbackId } },
  { update_id: 10, message: { text: startCommand, chat } },
  {
    update_id: 11,
    message: { text: startCommand, chat, from: { id: ownerId } },
  },
  {
    update_id: 12,
    callback_query: { ...callback, data: back, from: { id: ownerId } },
  },
];
export const emptyUpdate = {};
export const wrongSecrets = [differentLengthSecret, sameLengthSecret];
export const databaseUnavailable = { isDatabaseReady: false };
export const sendUnavailable = { isSendAvailable: false };
export const callbackUnavailable = { isCallbackAvailable: false };
export const originalDeckConfigured = { originalDeckUsers: [ownerId] };
export const requests = {
  wrongMethod: { url: webhookUrl, init: { method: GET } },
  missingSecret: {
    url: webhookUrl,
    init: { method: POST, body: malformedBody },
  },
  malformed: {
    url: webhookUrl,
    init: {
      method: POST,
      body: malformedBody,
      headers: { [secretHeader]: testWebhookSecret },
    },
  },
};
export const status = {
  ok: 200,
  badRequest: 400,
  unauthorized: 401,
  methodNotAllowed: 405,
  badGateway: 502,
  serviceUnavailable: 503,
};
export const dependencyCalls = { database, send, acknowledge };
export const databaseError = "Database unavailable";
export const sendError = "Bot API unavailable";
export const callbackError = "Callback expired";
export const noCalls: string[] = [];
export const databaseOnly = [database];
export const registeredAndSent = [database, send];
export const helpAndBackCalls = [send, send, acknowledge, send];
export const backCalls = [acknowledge, send];
export const acknowledged = { queryId: callbackId, text: undefined };
const staleResetNotice =
  "Этот запрос на сброс устарел. Отправьте /reset ещё раз.";
export const staleResetAcknowledged = {
  queryId: callbackId,
  text: staleResetNotice,
};
export const firstRegistration = {
  userId: chatId,
  deckId: testDeckId,
  updateId: firstUpdateId,
};
export const secondRegistration = {
  userId: chatId,
  deckId: testDeckId,
  updateId: secondUpdateId,
};
export const ownerRegistration = {
  userId: ownerId,
  deckId: originalDeckId,
  updateId: ownerStart.update_id,
};

const [, drawOpenness, drawAwareness, drawEngagement] = drawCallbacks;
const openness = "openness";
const awareness = "awareness";
const engagement = "engagement";
export const initialRemaining = {
  [originalDeckId]: { openness: 21, awareness: 19, engagement: 15 },
  [testDeckId]: { openness: 8, awareness: 8, engagement: 8 },
};
const firstDrawUpdateId = 22;
const drawButtons = [
  { action: drawRandom, filter: null, category: openness },
  { action: drawOpenness, filter: openness, category: openness },
  { action: drawAwareness, filter: awareness, category: awareness },
  { action: drawEngagement, filter: engagement, category: engagement },
] as const;
const deckDrawCases = [
  {
    deckId: testDeckId,
    chat,
    from,
    config: {},
    ids: { openness: "O01", awareness: "M02", engagement: "V03" },
  },
  {
    deckId: originalDeckId,
    chat: ownerChat,
    from: ownerSender,
    config: originalDeckConfigured,
    ids: { openness: "Y01", awareness: "B02", engagement: "R03" },
  },
] as const;
const { initial, revised } = cardPngSamples;
const pngByCategory = {
  [openness]: initial,
  [awareness]: revised,
  [engagement]: initial,
};
const { replyMarkup: cardReplyMarkup } = menuReplies.testHelpMenu;
export const drawCases = deckDrawCases.flatMap((deck, deckIndex) => {
  const { deckId, chat, from, config, ids } = deck;
  const { id: userId } = from;
  return drawButtons.map(({ action, filter, category }, index) => {
    const id = ids[category];
    const { photo, hash } = pngByCategory[category];
    const storagePath = `${deckId}/${id}/${hash}${cardPngExtension}`;
    const updateId = firstDrawUpdateId + deckIndex * drawButtons.length + index;
    return {
      title:
        `выдача ${deckId} через ${action} отправляет изображение своей колоды`,
      config,
      update: {
        update_id: updateId,
        callback_query: { ...callback, message: { chat }, from, data: action },
      },
      draw: { userId, deckId, updateId, category: filter },
      card: { deck_id: deckId, id, category, storage_path: storagePath },
      photo: {
        chatId: userId,
        photo,
        replyMarkup: {
          inline_keyboard: [
            [favoriteButton(deckId, id)],
            ...cardReplyMarkup.inline_keyboard,
          ],
        },
      },
    };
  });
});
export const issuedCardImages = new Map(
  drawCases.map(({ card: { storage_path }, photo: { photo } }) => [
    storage_path,
    photo,
  ]),
);

const { state: { remaining }, keyboard: partialTestKeyboard } =
  menuStockCases[testDeckId];
const { testOnboarding, testMainMenu } = menuReplies;
const { text: mainMenuText } = testMainMenu;
const activeCardAction = "menu:active-card";
const activeCardButton = {
  text: "🃏 Активная карта",
  callback_data: activeCardAction,
};
const currentMainWithActive = {
  ...testMainMenu,
  replyMarkup: {
    inline_keyboard: [...partialTestKeyboard, [activeCardButton]],
  },
};
const cardBackUpdateId = 32;
const cardMessageId = 48;
export const currentMenuCase = {
  config: { remaining, activeCard: drawCases[0].card },
  cardBack: {
    update_id: cardBackUpdateId,
    callback_query: {
      ...callback,
      message: { chat, message_id: cardMessageId, caption: "Любопытство" },
      data: back,
    },
  },
  menu: { chatId, ...currentMainWithActive },
  cancelled: {
    chatId,
    messageId: resetPromptMessageId,
    ...currentMainWithActive,
    text: `Сброс отменён\n\n${mainMenuText}`,
  },
};
const activeCardUpdateId = 34;
export const activeCardCases = deckDrawCases.map(({ deckId }, deckIndex) => {
  const first = drawCases[deckIndex * drawButtons.length];
  const next = drawCases[deckIndex * drawButtons.length + 2];
  const { callback_query: firstDrawCallback } = first.update;
  const { userId } = first.draw;
  const menuMessage = {
    ...firstDrawCallback.message,
    message_id: cardMessageId,
  };
  const activeCallback = {
    ...firstDrawCallback,
    message: menuMessage,
    data: activeCardAction,
  };
  const updateId = activeCardUpdateId + deckIndex;
  return {
    title: `старая кнопка показывает текущую активную карту колоды ${deckId}`,
    first,
    next,
    config: {
      ...first.config,
      issuedCard: first.card,
      subsequentCard: next.card,
    },
    entry: { userId, deckId },
    show: { update_id: updateId, callback_query: activeCallback },
    showBeforeNextDraw: {
      update_id: updateId + deckDrawCases.length,
      callback_query: activeCallback,
    },
    showAgain: {
      update_id: updateId + 2 * deckDrawCases.length,
      callback_query: activeCallback,
    },
  };
});
const [testActive, ownerActive] = activeCardCases;
const { show: ownerShow } = ownerActive;
const { callback_query: ownerCallback } = ownerShow;
export const activeCardFailures = {
  empty: {
    config: {},
    show: ownerShow,
    entry: { userId: ownerId, deckId: testDeckId },
  },
  wrongDeck: {
    config: { activeCard: ownerActive.first.card },
    show: ownerShow,
  },
  group: {
    ...ownerShow,
    callback_query: {
      ...ownerCallback,
      message: { chat: { id: groupId, type: groupChatType } },
    },
  },
  read: { ...testActive.first.config, isActiveReadAvailable: false },
};
export const issuanceFailures = {
  empty: { issuedCard: null },
  remaining: { isRemainingAvailable: false },
  draw: { isDrawAvailable: false },
  image: { isFirstImageAvailable: false },
  photo: { isFirstPhotoAvailable: false },
  storageError: "Card image unavailable",
};
export const activeDeliveryFailures = [
  {
    title: "повтор просмотра после отказа Storage",
    config: issuanceFailures.image,
    attempts: 1,
  },
  {
    title: "повтор просмотра после отказа Telegram",
    config: issuanceFailures.photo,
    attempts: 2,
  },
];

const restartAction = "menu:restart:openness";
const restartButton = {
  text: "🔄 Начать категорию заново",
  callback_data: restartAction,
} as const;
const restartKeyboard = {
  inline_keyboard: [[restartButton], ...cardReplyMarkup.inline_keyboard],
};
const restartMenuExpectations = [
  {
    categoryName: "Любопытство",
    counts: { openness: 0, awareness: 7, engagement: 8 },
    confirmation: "В ней снова 8 карт.",
    totalLabel: "🎲 Случайная карта · 23",
    awarenessLabel: "🔵 Замечание · 7",
    menu: menuReplies.testMainMenu,
  },
  {
    categoryName: "Открытость",
    counts: { openness: 0, awareness: 18, engagement: 15 },
    confirmation: "В ней снова 21 карта.",
    totalLabel: "🎲 Случайная карта · 54",
    awarenessLabel: "🔵 Осознанность · 18",
    menu: menuReplies.originalMainMenu,
  },
] as const;
const restartUpdateId = 50;
export const categoryRestartCases = deckDrawCases.map(({ deckId }, index) => {
  const first = index * drawButtons.length;
  const random = drawCases[first];
  const selected = drawCases[first + 1];
  const { config, card, photo, draw, update } = selected;
  const { userId } = draw;
  const { category, id, storage_path: path } = card;
  const { callback_query: selectedCallback } = update;
  const {
    categoryName,
    counts,
    confirmation,
    totalLabel,
    awarenessLabel,
    menu,
  } = restartMenuExpectations[index];
  const {
    replyMarkup: {
      inline_keyboard: [, opennessRow, [awarenessButton], engagementRow],
    },
  } = menu;
  const updateId = restartUpdateId + index;
  const size = initialRemaining[deckId].openness;
  const notice = `Все карты категории «${categoryName}» получены.`;
  return {
    title: `последняя карта категории и нулевой выбор в колоде ${deckId}`,
    restartTitle:
      `перезапуск категории и меню с полным вектором колоды ${deckId}`,
    drawConfig: {
      ...config,
      issuedCard: card,
      exhaustedCategory: category,
    },
    restartConfig: {
      ...config,
      activeCard: card,
      remaining: counts,
      restoredCount: size,
    },
    randomUpdate: random.update,
    selectedUpdate: update,
    draws: [random.draw, selected.draw],
    path,
    cardPhoto: {
      ...photo,
      replyMarkup: {
        inline_keyboard: [
          [favoriteButton(deckId, id, false, category)],
          ...restartKeyboard.inline_keyboard,
        ],
      },
    },
    finalPool: { config: { ...config, issuedCard: card }, photo },
    notice: { chatId: userId, text: notice, replyMarkup: restartKeyboard },
    restart: {
      update_id: updateId,
      callback_query: { ...selectedCallback, data: restartAction },
    },
    back: {
      update_id: updateId + deckDrawCases.length,
      callback_query: { ...selectedCallback, data: back },
    },
    request: { userId, deckId, updateId, category },
    confirmed: {
      chatId: userId,
      text: `Категория «${categoryName}» начата заново.\n${confirmation}`,
      replyMarkup: cardReplyMarkup,
    },
    menu: {
      chatId: userId,
      ...menu,
      replyMarkup: {
        inline_keyboard: [
          [{ text: totalLabel, callback_data: drawRandom }],
          opennessRow,
          [{ ...awarenessButton, text: awarenessLabel }],
          engagementRow,
          [activeCardButton],
        ],
      },
    },
  };
});

const favoritePhotoMessageId = 87;
const firstFavoriteUpdateId = 101;
const favoriteViewCallback = "menu:favorites";
const favoriteViewLabel = "⭐ Избранное";
const favoriteViewSeparator = " · ";
const favoriteViewCounter = 1;
const favoriteViewUpdateId = 171;
const favoriteViewPrefix = "favorites";
const viewRemove = "remove";
const viewActivate = "activate";
const activateFavoriteLabel = "🃏 Сделать активной";
const favoriteAlreadyActiveLabel = "✅ Уже активна";
const favoriteActivationNotice = "Карта стала активной";
const viewPage = "page";
const viewIdle = "favorites:idle";
const previousFavoriteLabel = "◀️";
const nextFavoriteLabel = "▶️";
const emptyFavorites = "В избранном пока нет карт";
const badFavoriteOrder = "9223372036854775808";
const favoriteViewPageBase = 201;
const favoriteActivationRow = (
  deckId: typeof testDeckId | typeof originalDeckId,
  cardId: string,
  saveOrder: string,
  isActive: boolean,
) => {
  const action =
    `${favoriteViewPrefix}:${viewActivate}:${deckId}:${saveOrder}:${cardId}` as const;
  return [
    {
      text: isActive ? favoriteAlreadyActiveLabel : activateFavoriteLabel,
      callback_data: isActive ? viewIdle : action,
    } as const,
  ];
};
const favoritePhotoSize = {
  file_id: "synthetic-card-photo",
  width: 720,
  height: 1080,
};
const unusableFavoritePhoto = { ...favoritePhotoSize, file_id: "" };
const favoriteThumbnail = {
  file_id: "synthetic-card-thumbnail",
  width: 90,
  height: 135,
};
const invalidFavoriteAction = "favorite:add:test:bad";
export const openFavoritesCases = activeCardCases.map(
  ({ config, first: { card, photo }, show }, index) => {
    const { deck_id: deckId, id: cardId, storage_path: storagePath } = card;
    const { callback_query: { message, from } } = show;
    const { id: chatId } = from;
    const saveOrder = String(favoriteViewUpdateId + index);
    const removeCallback =
      `${favoriteViewPrefix}:${viewRemove}:${deckId}:${saveOrder}:${cardId}`;
    return {
      title: `главное меню открывает сохранённую карту колоды ${deckId}`,
      config: {
        ...config,
        activeCard: card,
        favorites: [{ cardId, storagePath, saveOrder }],
        favoriteDeck: { userId: chatId, deckId },
      },
      label:
        `${favoriteViewLabel}${favoriteViewSeparator}${favoriteViewCounter}`,
      menu: {
        update_id: favoriteViewUpdateId + index,
        callback_query: { ...show.callback_query, data: back },
      },
      open: {
        update_id: favoriteViewUpdateId + index + 10,
        callback_query: {
          ...show.callback_query,
          data: favoriteViewCallback,
          message,
        },
      },
      photo: {
        ...photo,
        chatId,
        replyMarkup: {
          inline_keyboard: [
            favoriteActivationRow(deckId, cardId, saveOrder, true),
            [{ text: favoriteRemoveLabel, callback_data: removeCallback }],
            ...cardReplyMarkup.inline_keyboard,
          ],
        },
      },
    };
  },
);

export const favoritePageCases = openFavoritesCases.map((openCase, index) => {
  const { config, menu, open } = openCase;
  const { favoriteDeck: { deckId, userId } } = config;
  const { callback_query: { from, message } } = open;
  const baseUpdateId = favoriteViewPageBase + index * 20;
  const favoriteMessage = {
    ...message,
    message_id: favoritePhotoMessageId,
    photo: [favoritePhotoSize, favoriteThumbnail],
  };
  const { first, next } = activeCardCases[index];
  const third = drawCases[index * drawButtons.length + 3];
  const entries = [first, next, third].map(({ card, photo }, offset) => {
    const { id: cardId, storage_path: storagePath } = card;
    return {
      card: { cardId, storagePath, saveOrder: String(baseUpdateId - offset) },
      photo,
    };
  });
  const [newest, middle, oldest] = entries;
  const page = (saveOrder: string) =>
    `${favoriteViewPrefix}:${viewPage}:${deckId}:${saveOrder}` as const;
  const removal = ({ cardId, saveOrder }: typeof newest.card) =>
    `${favoriteViewPrefix}:${viewRemove}:${deckId}:${saveOrder}:${cardId}` as const;
  const removalRow = (card: typeof newest.card) => [
    {
      text: favoriteRemoveLabel,
      callback_data: removal(card),
    } as const,
  ];
  const activation = ({ cardId, saveOrder }: typeof newest.card) =>
    `${favoriteViewPrefix}:${viewActivate}:${deckId}:${saveOrder}:${cardId}`;
  const viewMarkup = (
    { card }: typeof newest,
    counter: string,
    before: ReturnType<typeof page> | typeof viewIdle,
    after: ReturnType<typeof page> | typeof viewIdle,
  ) => ({
    inline_keyboard: [
      [
        { text: previousFavoriteLabel, callback_data: before } as const,
        { text: counter, callback_data: viewIdle } as const,
        { text: nextFavoriteLabel, callback_data: after } as const,
      ],
      favoriteActivationRow(
        deckId,
        card.cardId,
        card.saveOrder,
        card.cardId === newest.card.cardId,
      ),
      removalRow(card),
      ...cardReplyMarkup.inline_keyboard,
    ],
  });
  const newestPage = viewMarkup(
    newest,
    "1 из 3",
    viewIdle,
    page(middle.card.saveOrder),
  );
  const middlePage = viewMarkup(
    middle,
    "2 из 3",
    page(newest.card.saveOrder),
    page(oldest.card.saveOrder),
  );
  const oldestPage = viewMarkup(
    oldest,
    "3 из 3",
    page(middle.card.saveOrder),
    viewIdle,
  );
  const afterMiddleRemoval = viewMarkup(
    oldest,
    "2 из 2",
    page(newest.card.saveOrder),
    viewIdle,
  );
  const singleView = ({ card }: typeof newest) => ({
    inline_keyboard: [
      favoriteActivationRow(
        deckId,
        card.cardId,
        card.saveOrder,
        card.cardId === newest.card.cardId,
      ),
      removalRow(card),
      ...cardReplyMarkup.inline_keyboard,
    ],
  });
  const callbackUpdate = (
    step: number,
    data: string,
    replyMarkup: typeof newestPage,
  ) => ({
    update_id: baseUpdateId + step,
    callback_query: {
      id: `${callbackId}-favorite-view-${step}`,
      from,
      message: { ...favoriteMessage, reply_markup: replyMarkup },
      data,
    },
  });
  const deleteMiddle = callbackUpdate(5, removal(middle.card), middlePage);
  const deleteOldest = callbackUpdate(
    6,
    removal(oldest.card),
    afterMiddleRemoval,
  );
  const lastView = singleView(newest);
  const deleteNewest = callbackUpdate(7, removal(newest.card), lastView);
  const [middlePager, , ...middleActions] = middlePage.inline_keyboard;
  const activateMiddle = callbackUpdate(
    10,
    activation(middle.card),
    middlePage,
  );
  const mismatchedActivation = callbackUpdate(
    11,
    activation(oldest.card),
    middlePage,
  );
  const { callback_query: activationCallback } = activateMiddle;
  const activationWithoutFile = {
    ...activateMiddle,
    callback_query: {
      ...activationCallback,
      message: {
        ...activationCallback.message,
        photo: [unusableFavoritePhoto],
      },
    },
  };
  const activeFavorite = {
    ...next.photo,
    replyMarkup: {
      inline_keyboard: [
        [favoriteButton(deckId, middle.card.cardId, true)],
        ...cardReplyMarkup.inline_keyboard,
      ],
    },
  };
  const resavedNewest = {
    ...newest,
    card: { ...newest.card, saveOrder: String(baseUpdateId + 1) },
  };
  const makeOpenPhoto = (
    entry: typeof newest,
    replyMarkup: typeof newestPage,
  ) => ({ ...entry.photo, replyMarkup });
  const concurrentFavorites = [
    {
      title: "пересохранение той же карты",
      entries: [resavedNewest.card, middle.card, oldest.card],
      photo: makeOpenPhoto(
        resavedNewest,
        viewMarkup(
          resavedNewest,
          "1 из 3",
          viewIdle,
          page(middle.card.saveOrder),
        ),
      ),
    },
    {
      title: "удаление соседней карты",
      entries: [newest.card, oldest.card],
      photo: makeOpenPhoto(
        newest,
        viewMarkup(newest, "1 из 2", viewIdle, page(oldest.card.saveOrder)),
      ),
    },
    {
      title: "удаление загружаемой карты",
      entries: [middle.card, oldest.card],
      photo: makeOpenPhoto(
        middle,
        viewMarkup(middle, "1 из 2", viewIdle, page(oldest.card.saveOrder)),
      ),
    },
  ];
  const edit = (entry: typeof newest, replyMarkup: typeof newestPage) => ({
    ...makeOpenPhoto(entry, replyMarkup),
    messageId: favoritePhotoMessageId,
  });
  return {
    title:
      `листает и удаляет сохранённые карты колоды ${deckId} в том же сообщении`,
    config: { ...config, favorites: entries.map(({ card }) => card) },
    menu,
    open,
    initialPhoto: makeOpenPhoto(newest, newestPage),
    concurrentFavorites,
    concurrentEmpty: {
      entries: [oldest.card],
      photo: edit(oldest, singleView(oldest)),
    },
    next: callbackUpdate(1, page(middle.card.saveOrder), newestPage),
    idle: callbackUpdate(2, viewIdle, middlePage),
    last: callbackUpdate(3, page(oldest.card.saveOrder), middlePage),
    previous: callbackUpdate(4, page(middle.card.saveOrder), oldestPage),
    deleteMiddle,
    deleteOldest,
    deleteNewest,
    activation: {
      title: `назначает карту из избранного колоды ${deckId} без замены PNG`,
      update: activateMiddle,
      mismatched: mismatchedActivation,
      withoutFile: activationWithoutFile,
      acknowledgedWithoutFile: {
        queryId: activationCallback.id,
        text: undefined,
      },
      notice: {
        queryId: activateMiddle.callback_query.id,
        text: favoriteActivationNotice,
      },
      request: {
        ...config.favoriteDeck,
        cardId: middle.card.cardId,
        saveOrder: middle.card.saveOrder,
        updateId: activateMiddle.update_id,
      },
      edit: {
        chatId: userId,
        messageId: favoritePhotoMessageId,
        fileId: favoritePhotoSize.file_id,
        replyMarkup: {
          inline_keyboard: [
            middlePager,
            [
              {
                text: favoriteAlreadyActiveLabel,
                callback_data: viewIdle,
              } as const,
            ],
            ...middleActions,
          ],
        },
      },
      show: activeCardCases[index].show,
      activeFavorite,
    },
    forged: callbackUpdate(8, removal(oldest.card), middlePage),
    invalidOrder: callbackUpdate(9, page(badFavoriteOrder), {
      inline_keyboard: [[{
        text: nextFavoriteLabel,
        callback_data: page(badFavoriteOrder),
      }]],
    }),
    label: `${favoriteViewLabel}${favoriteViewSeparator}3`,
    cleared: {
      chatId: userId,
      messageId: favoritePhotoMessageId,
      replyMarkup: { inline_keyboard: [] },
    },
    empty: {
      chatId: userId,
      text: emptyFavorites,
      replyMarkup: cardReplyMarkup,
    },
    edits: [
      edit(middle, middlePage),
      edit(oldest, oldestPage),
      edit(middle, middlePage),
      edit(oldest, afterMiddleRemoval),
      edit(newest, lastView),
    ],
    removals: [
      {
        ...config.favoriteDeck,
        updateId: deleteMiddle.update_id,
        cardId: middle.card.cardId,
        saveOrder: middle.card.saveOrder,
      },
      {
        ...config.favoriteDeck,
        updateId: deleteOldest.update_id,
        cardId: oldest.card.cardId,
        saveOrder: oldest.card.saveOrder,
      },
      {
        ...config.favoriteDeck,
        updateId: deleteNewest.update_id,
        cardId: newest.card.cardId,
        saveOrder: newest.card.saveOrder,
      },
    ],
  };
});

const favoriteDrawAction = "menu:draw:favorite";
const favoriteDrawLabel = "🔀 Случайная из избранного";
const favoriteDrawUpdateId = 290;
const favoriteDrawRowIndex = 4;
export const favoriteRandomCases = favoritePageCases.map(
  ({ config, menu, open, activation }, index) => {
    const { favorites, favoriteDeck } = config;
    const { userId, deckId } = favoriteDeck;
    const [, chosen] = favorites;
    const allowed = index === 0 ? [chosen] : favorites.slice(0, 2);
    const updateId = favoriteDrawUpdateId + index;
    return {
      title: `выбирает сохранённую карту колоды ${deckId} без расхода пула`,
      config: { ...config, favorites: allowed },
      menu,
      click: {
        ...open,
        update_id: updateId,
        callback_query: { ...open.callback_query, data: favoriteDrawAction },
      },
      request: { userId, deckId, updateId },
      photo: activation.activeFavorite,
      show: activation.show,
      rowIndex: favoriteDrawRowIndex,
      expectedButton: {
        text: favoriteDrawLabel,
        callback_data: favoriteDrawAction,
      },
    };
  },
);

const [testFavoriteDraw, originalFavoriteDraw] = favoriteRandomCases;
const {
  config: {
    favorites: testFavorites,
    favoriteDeck: { deckId: testFavoriteDeck },
  },
  photo: testFavoritePhoto,
} = testFavoriteDraw;
const {
  config: originalFavoriteConfig,
  click: previousMenuClick,
  request: { userId: originalFavoriteUser, updateId: oldMenuClickId },
} = originalFavoriteDraw;
export const favoriteDrawAccessChange = {
  userId: originalFavoriteUser,
  config: {
    ...originalFavoriteConfig,
    favoriteDeck: { userId: originalFavoriteUser, deckId: testFavoriteDeck },
    favorites: testFavorites,
  },
  click: previousMenuClick,
  request: {
    userId: originalFavoriteUser,
    deckId: testFavoriteDeck,
    updateId: oldMenuClickId,
  },
  photo: { ...testFavoritePhoto, chatId: originalFavoriteUser },
};

export const favoriteSnapshotCases = favoritePageCases.flatMap(
  ({ config, open, concurrentFavorites }) => {
    const { favoriteDeck: { deckId } } = config;
    return concurrentFavorites.map(({ title, entries, photo }) => ({
      title:
        `просмотр избранного сверяет снимок после PNG: ${deckId}, ${title}`,
      config,
      open,
      entries,
      photo,
    }));
  },
);

export const favoriteCardCases = categoryRestartCases.map(
  ({ drawConfig, cardPhoto, restart, selectedUpdate }, index) => {
    const { issuedCard: { deck_id: deckId, id, category } } = drawConfig;
    const { callback_query: { message, from } } = restart;
    const { id: userId } = from;
    const updateId = firstFavoriteUpdateId + index * 6;
    const photoMessage = {
      ...message,
      message_id: favoritePhotoMessageId,
      photo: [favoritePhotoSize],
    };
    const buildUpdate = (
      step: number,
      data: string,
      photo = photoMessage,
      replyMarkup = cardPhoto.replyMarkup,
    ) => ({
      update_id: updateId + step,
      callback_query: {
        from,
        message: { ...photo, reply_markup: replyMarkup },
        id: `${callbackId}-favorite-${step}`,
        data,
      },
    });
    const addButton = favoriteButton(deckId, id, false, category);
    const removeButton = favoriteButton(deckId, id, true, category);
    const added = buildUpdate(0, addButton.callback_data);
    const wrongDeck = deckId === testDeckId ? originalDeckId : testDeckId;
    const rejected = [
      buildUpdate(2, favoriteButton(wrongDeck, id).callback_data),
      buildUpdate(3, invalidFavoriteAction),
      buildUpdate(4, addButton.callback_data, { ...photoMessage, photo: [] }),
      buildUpdate(5, addButton.callback_data, {
        ...photoMessage,
        message_id: 0,
      }),
    ];
    const { replyMarkup } = cardPhoto;
    const { inline_keyboard: [, ...otherRows] } = replyMarkup;
    const savedMarkup = { inline_keyboard: [[removeButton], ...otherRows] };
    const removed = buildUpdate(
      1,
      removeButton.callback_data,
      photoMessage,
      savedMarkup,
    );
    const edit = { chatId: userId, messageId: favoritePhotoMessageId };
    const scope = { userId, deckId, cardId: id };
    const { show, next, next: { photo: nextPhoto } } = activeCardCases[index];
    const { card: { id: nextCardId } } = next;
    const mismatchedCard = buildUpdate(
      0,
      favoriteButton(deckId, nextCardId, false, category).callback_data,
    );
    const activeSavedPhoto = {
      ...cardPhoto,
      replyMarkup: {
        inline_keyboard: [
          [favoriteButton(deckId, id, true)],
          ...cardReplyMarkup.inline_keyboard,
        ],
      },
    };
    return {
      title: `избранное под тем же фото колоды ${deckId}`,
      config: drawConfig,
      draw: selectedUpdate,
      cardPhoto,
      show,
      next,
      nextPhoto,
      activeSavedPhoto,
      added,
      removed,
      rejected,
      mismatchedCard,
      requests: [
        { ...scope, updateId, isFavorite: true },
        { ...scope, updateId: removed.update_id, isFavorite: false },
      ],
      addEdit: { ...edit, replyMarkup: savedMarkup },
      removeEdit: { ...edit, replyMarkup },
      notices: [
        { queryId: added.callback_query.id, text: favoriteNotifications.added },
        {
          queryId: removed.callback_query.id,
          text: favoriteNotifications.removed,
        },
      ],
    };
  },
);

const [testRestartCase, ownerRestartCase] = categoryRestartCases;
const { restart: ownerRestart } = ownerRestartCase;
const { callback_query: restartCallback } = ownerRestart;
const invalidRestartAction = "menu:restart:unknown";
export const categoryRestartFailures = {
  expectedRequest: { ...ownerRestartCase.request, deckId: testDeckId },
  stale: ownerRestart,
  rejected: [
    {
      ...ownerRestart,
      callback_query: { ...restartCallback, data: invalidRestartAction },
    },
    {
      ...ownerRestart,
      callback_query: {
        ...restartCallback,
        message: { chat: { id: groupId, type: groupChatType } },
      },
    },
  ],
  unavailable: { isRestartAvailable: false },
  firstSendFailure: {
    ...testRestartCase.restartConfig,
    isFirstSendAvailable: false,
  },
};

const progressResetUpdateId = 64;
export const resetProgressCases = activeCardCases.map((activeCase, index) => {
  const { config, first, show, entry } = activeCase;
  const { confirmedByTestUser, confirmedByOwner } = resetUpdates;
  const confirmations = [confirmedByTestUser, confirmedByOwner];
  const replies = [resetEdits.confirmed, resetEdits.ownerConfirmed];
  return {
    title:
      `полный сброс восстанавливает остатки и пропускает старую выдачу колоды ${entry.deckId}`,
    photoTitle: `сброс до отправки задержанного PNG для колоды ${entry.deckId}`,
    config: {
      ...config,
      activeCard: first.card,
      remaining,
    },
    draw: first.update,
    active: show,
    confirm: {
      ...confirmations[index],
      update_id: progressResetUpdateId + index,
    },
    confirmed: replies[index],
    photo: first.photo,
  };
});

const freshStartUpdateId = 70;
export const resetFavoriteCases = resetProgressCases.map(
  ({ config, confirm, confirmed }, index) => {
    const { config: viewConfig, open, label, empty } = favoritePageCases[index];
    return {
      title:
        `сброс сохраняет меню при отмене и очищает избранное колоды ${viewConfig.favoriteDeck.deckId}`,
      config: {
        ...config,
        favorites: viewConfig.favorites,
        favoriteDeck: viewConfig.favoriteDeck,
      },
      cancel: {
        ...confirm,
        callback_query: { ...confirm.callback_query, data: cancel },
      },
      cancelText: resetEdits.cancelled.text,
      confirm,
      confirmed,
      open,
      label,
      empty,
    };
  },
);
export const freshStartAfterReset = { ...start, update_id: freshStartUpdateId };
export const freshTestIntro = { chatId, ...testOnboarding };

export const resetProgressFailures = {
  mutation: { isResetAvailable: false },
  delivery: { isDeliveryCheckAvailable: false },
};

const originalDrawCase = drawCases[drawButtons.length];
const {
  update: originalDrawUpdate,
  card: originalDrawCard,
  draw: { userId: originalReaderId },
} = originalDrawCase;
const freshAccessUpdateId = 92;
const freshAccessDraw = {
  ...originalDrawUpdate,
  update_id: freshAccessUpdateId,
};
const { card: testCard, photo: testPhoto } = drawCases[0];
const resetFromOtherDeckAction = `${confirm}:${originalDeckId}`;
const resetForOtherDeck = {
  ...resetUpdates.confirmedWithoutEntry,
  callback_query: {
    ...resetCallback,
    data: resetFromOtherDeckAction,
  },
};
export const deckAccessCases = {
  readFailure: { isDeckAccessAvailable: false },
  suppressedStart: { isStartSuppressed: true },
  switchedReset: resetForOtherDeck,
  revokedPhoto: {
    update: originalDrawUpdate,
    userId: originalReaderId,
    config: { ...originalDeckConfigured, issuedCard: originalDrawCard },
  },
  pendingPaths: [originalDrawCard.storage_path],
  newClick: {
    update: freshAccessDraw,
    config: {
      ...originalDeckConfigured,
      issuedCard: originalDrawCard,
      subsequentCard: testCard,
    },
    expectedDraws: [
      originalDrawCase.draw,
      {
        ...originalDrawCase.draw,
        updateId: freshAccessUpdateId,
        deckId: testDeckId,
      },
    ],
    expectedPhotos: [originalDrawCase.photo, {
      ...testPhoto,
      chatId: originalReaderId,
    }],
  },
};

export function post(update: unknown, token = testWebhookSecret) {
  return new Request(webhookUrl, {
    method: POST,
    headers: { [secretHeader]: token },
    body: JSON.stringify(update),
  });
}
