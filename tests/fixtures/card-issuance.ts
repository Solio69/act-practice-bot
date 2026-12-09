import { HTTP_METHOD, HTTP_STATUS } from "../../src/lib/http.ts";
import { cardPngExtension, cardPngSamples } from "./card-png.ts";
import { originalDeckId, resetVersion, testDeckId } from "./menu.ts";

const { POST } = HTTP_METHOD;
const { BAD_REQUEST } = HTTP_STATUS;
const apiUrl = "https://card-state.test";
const serviceKey = "synthetic-service-key";
const userId = 123456;
const updateId = 123457;
const rpcPath = "rest/v1/rpc";
const menuStateRpc = "act_read_card_menu_with_favorites";
const activeCardRpc = "act_read_active_card_with_reset_version";
const applyActionRpc = "act_apply_deck_action";
const ensureAccessRpc = "act_ensure_user_deck_access";
const readFavoriteRpc = "act_read_card_favorite";
const setFavoriteRpc = "act_set_card_favorite";
const readFavoriteListRpc = "act_read_favorite_view";
const removeFavoriteRpc = "act_remove_saved_favorite";
const activateFavoriteRpc = "act_activate_saved_favorite";
const startAction = "start";
const drawAction = "draw";
const restartAction = "restart";
const resetAction = "reset";
const resetVersionRpc = "act_read_card_reset_version";
const checkDeliveryRpc = "act_can_deliver_deck_response";
const invalidVersion = "invalid-version";
const cardId = "M02";
const cardCategory = "awareness";
const otherCategory = "engagement";
const unknownCategory = "unknown";
const { initial } = cardPngSamples;
const { hash } = initial;
const imageName = `${hash}${cardPngExtension}`;
const saveOrder = "9007199254740993";
const otherFavoriteOrder = "9007199254740992";
const otherFavoriteCardId = "M03";
const invalidFavoriteOrder = "0001";
const activeCard = {
  deck_id: testDeckId,
  id: cardId,
  category: cardCategory,
  storage_path: `${testDeckId}/${cardId}/${imageName}`,
};
const remaining = { openness: 0, awareness: 7, engagement: 8 };
const favoriteCount = 2;
const menuSnapshot = {
  remaining,
  is_active_card_available: true,
  favorite_count: favoriteCount,
};
const drawnCard = { card: activeCard, exhausted_category: null };
const exhaustedCategory = { card: null, exhausted_category: cardCategory };
const emptyDraw = { card: null, exhausted_category: null };
const emptyDrawResult = { card: null, exhaustedCategory: null };
const guarded = (result: unknown) => ({ result });
const lastCard = {
  response: guarded({ ...drawnCard, exhausted_category: cardCategory }),
  result: { card: activeCard, exhaustedCategory: cardCategory },
};
const wrongDeckPath = `${originalDeckId}/${cardId}/${imageName}`;
const event = { p_update_id: updateId };
const restoredCount = 8;
const restoredPool = { openness: 8, awareness: 8, engagement: 8 };
const rejectedResponse = { message: "Synthetic PostgREST failure" };

function rpcRequest(
  name: string,
  parameters?: {
    p_update_id?: number | null;
    p_action?: string;
    p_category?: string | null;
    p_entry_version?: string | null;
    p_reset_version?: string | null;
    p_card_id?: string;
    p_save_order?: string;
    p_is_favorite?: boolean;
  },
  deckId: string | null = testDeckId,
) {
  const deckScope = deckId === null ? {} : { p_deck_id: deckId };
  return {
    url: `${apiUrl}/${rpcPath}/${name}`,
    method: POST,
    body: { p_telegram_user_id: userId, ...deckScope, ...parameters },
  };
}

function deckActionRequest(
  action: string,
  category: string | null = null,
  entryVersion: string | null = null,
) {
  return rpcRequest(applyActionRpc, {
    ...event,
    p_action: action,
    p_category: category,
    p_entry_version: entryVersion,
  });
}

const categoryDrawRequest = deckActionRequest(drawAction, cardCategory);
const randomDrawRequest = deckActionRequest(drawAction);
const categoryDraw = {
  request: categoryDrawRequest,
  category: cardCategory,
} as const;
const randomDraw = { request: randomDrawRequest, category: null };
const versionedReset = {
  entryVersion: resetVersion,
  request: deckActionRequest(resetAction, null, resetVersion),
};
const unversionedReset = {
  entryVersion: null,
  request: deckActionRequest(resetAction),
};
const deliveryCases = [
  { updateId, resetVersion: null, response: true },
  { updateId: null, resetVersion, response: false },
  { updateId: null, resetVersion: null, response: true },
].map(({ updateId, resetVersion, response }) => ({
  updateId,
  resetVersion,
  response,
  request: rpcRequest(checkDeliveryRpc, {
    p_update_id: updateId,
    p_reset_version: resetVersion,
  }),
}));

export const issuanceAdapterCase = {
  apiUrl,
  serviceKey,
  userId,
  updateId,
  deckId: testDeckId,
  favorite: {
    scope: { userId, deckId: testDeckId, cardId },
    read: rpcRequest(readFavoriteRpc, { p_card_id: cardId }),
    change: { userId, deckId: testDeckId, cardId, updateId, isFavorite: false },
    write: rpcRequest(setFavoriteRpc, {
      ...event,
      p_card_id: cardId,
      p_is_favorite: false,
    }),
    outcomes: [true, false, null],
    invalidResponse: { is_favorite: true },
    rejectedResponse,
    rejectedStatus: BAD_REQUEST,
    readError: "Reading card favorite failed",
    writeError: "Saving card favorite failed",
  },
  favoriteList: {
    read: rpcRequest(readFavoriteListRpc),
    remove: rpcRequest(removeFavoriteRpc, {
      ...event,
      p_card_id: cardId,
      p_save_order: saveOrder,
    }),
    activate: rpcRequest(activateFavoriteRpc, {
      ...event,
      p_card_id: cardId,
      p_save_order: saveOrder,
    }),
    removal: { userId, deckId: testDeckId, cardId, saveOrder, updateId },
    response: [{
      card_id: cardId,
      storage_path: activeCard.storage_path,
      save_order: saveOrder,
    }],
    entries: [{ cardId, storagePath: activeCard.storage_path, saveOrder }],
    activeCardId: cardId,
    invalidActiveCardId: invalidFavoriteOrder,
    invalidResponses: [
      [{ card_id: cardId, storage_path: wrongDeckPath, save_order: saveOrder }],
      [{
        card_id: cardId,
        storage_path: activeCard.storage_path,
        save_order: invalidFavoriteOrder,
      }],
      [
        {
          card_id: cardId,
          storage_path: activeCard.storage_path,
          save_order: otherFavoriteOrder,
        },
        {
          card_id: otherFavoriteCardId,
          storage_path: `${testDeckId}/${otherFavoriteCardId}/${imageName}`,
          save_order: saveOrder,
        },
      ],
    ],
    readError: "Reading favorites failed",
  },
  access: {
    request: rpcRequest(ensureAccessRpc, undefined, null),
    outcomes: [true, false],
    invalidResponses: [null, 0, "false"],
    rejectedResponse,
    rejectedStatus: BAD_REQUEST,
    rejection: { message: "Reading deck access failed" },
  },
  start: {
    request: deckActionRequest(startAction),
    outcomes: [
      { response: guarded(true), result: true },
      { response: guarded(false), result: false },
      { response: null, result: null },
    ],
    invalidResponses: [guarded(null), guarded(1), {}, {
      result: true,
      extra: false,
    }],
    rejection: { message: "Menu start registration failed" },
  },
  menu: {
    request: rpcRequest(menuStateRpc),
    response: menuSnapshot,
    state: { remaining, isActiveCardAvailable: true, favoriteCount },
    rejection: { message: "Reading card menu state failed" },
    invalidResponses: [
      { ...menuSnapshot, is_active_card_available: 1 },
      { ...menuSnapshot, favorite_count: -1 },
      { ...menuSnapshot, remaining: { ...remaining, awareness: -1 } },
    ],
  },
  active: {
    request: rpcRequest(activeCardRpc),
    outcomes: [
      {
        response: { card: activeCard, reset_version: resetVersion },
        result: { card: activeCard, resetVersion },
      },
      {
        response: { card: null, reset_version: null },
        result: { card: null, resetVersion: null },
      },
    ],
    rejection: { message: "Reading active card failed" },
    invalidResponses: [
      {
        card: { ...activeCard, storage_path: wrongDeckPath },
        reset_version: resetVersion,
      },
      { card: activeCard, reset_version: invalidVersion },
      { card: activeCard },
    ],
  },
  draw: {
    ...categoryDraw,
    randomRequest: randomDrawRequest,
    outcomes: [
      {
        ...categoryDraw,
        response: guarded(drawnCard),
        result: { card: activeCard, exhaustedCategory: null },
      },
      {
        ...categoryDraw,
        response: guarded(exhaustedCategory),
        result: { card: null, exhaustedCategory: cardCategory },
      },
      { ...categoryDraw, ...lastCard },
      {
        ...randomDraw,
        response: guarded(emptyDraw),
        result: emptyDrawResult,
      },
      { ...randomDraw, ...lastCard },
      {
        ...randomDraw,
        response: null,
        result: emptyDrawResult,
      },
    ],
    rejection: { message: "Card draw failed" },
    invalidResponses: [
      guarded({ ...exhaustedCategory, exhausted_category: unknownCategory }),
      guarded({ ...exhaustedCategory, exhausted_category: otherCategory }),
      guarded({ ...drawnCard, exhausted_category: otherCategory }),
      guarded({
        ...drawnCard,
        card: { ...activeCard, category: otherCategory },
      }),
      guarded({
        ...drawnCard,
        card: { ...activeCard, storage_path: wrongDeckPath },
      }),
      guarded(null),
    ],
    invalidRandomResponse: guarded(exhaustedCategory),
  },
  restart: {
    category: cardCategory,
    request: deckActionRequest(restartAction, cardCategory),
    outcomes: [
      { response: guarded(restoredCount), result: restoredCount },
      { response: guarded(null), result: null },
      { response: null, result: null },
    ],
    rejection: { message: "Card category restart failed" },
    invalidResponses: [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, [
      restoredCount,
    ]].map(guarded),
  },
  resetVersion: {
    outcomes: [resetVersion, null],
    invalidVersion,
    request: rpcRequest(resetVersionRpc),
    rejection: { message: "Reading card reset version failed" },
  },
  reset: {
    outcomes: [
      {
        ...versionedReset,
        response: guarded(restoredPool),
        result: restoredPool,
      },
      {
        ...unversionedReset,
        response: guarded(restoredPool),
        result: restoredPool,
      },
      { ...versionedReset, response: guarded(null), result: null },
      { ...versionedReset, response: null, result: null },
    ],
    invalid: {
      ...versionedReset,
      response: guarded({ ...restoredPool, engagement: -1 }),
    },
    rejection: { message: "Resetting card progress failed" },
  },
  delivery: {
    cases: deliveryCases,
    invalid: { can_deliver: true },
    rejectedResponse,
    rejectedStatus: BAD_REQUEST,
    rejection: { message: "Checking deck response delivery failed" },
  },
} as const;
