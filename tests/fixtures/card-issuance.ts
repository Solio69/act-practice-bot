import { HTTP_METHOD } from "../../src/lib/http.ts";
import { cardPngExtension, cardPngSamples } from "./card-png.ts";
import { originalDeckId, resetVersion, testDeckId } from "./menu.ts";

const { POST } = HTTP_METHOD;
const apiUrl = "https://card-state.test";
const serviceKey = "synthetic-service-key";
const userId = 123456;
const updateId = 123457;
const rpcPath = "rest/v1/rpc";
const menuStateRpc = "act_read_card_menu_state";
const activeCardRpc = "act_read_active_card_with_reset_version";
const drawRpc = "act_draw_card_with_status";
const restartRpc = "act_restart_category";
const resetVersionRpc = "act_read_card_reset_version";
const resetEpochRpc = "act_read_card_reset_epoch";
const resetProgressRpc = "act_reset_card_progress";
const checkDeliveryRpc = "act_can_deliver_card_update";
const invalidVersion = "invalid-version";
const cardId = "M02";
const cardCategory = "awareness";
const otherCategory = "engagement";
const unknownCategory = "unknown";
const { initial } = cardPngSamples;
const { hash } = initial;
const imageName = `${hash}${cardPngExtension}`;
const activeCard = {
  deck_id: testDeckId,
  id: cardId,
  category: cardCategory,
  storage_path: `${testDeckId}/${cardId}/${imageName}`,
};
const remaining = { openness: 0, awareness: 7, engagement: 8 };
const menuSnapshot = { remaining, is_active_card_available: true };
const drawnCard = { card: activeCard, exhausted_category: null };
const exhaustedCategory = { card: null, exhausted_category: cardCategory };
const emptyDraw = { card: null, exhausted_category: null };
const lastCard = {
  response: { ...drawnCard, exhausted_category: cardCategory },
  result: { card: activeCard, exhaustedCategory: cardCategory },
};
const wrongDeckPath = `${originalDeckId}/${cardId}/${imageName}`;
const event = { p_update_id: updateId };
const categoryAction = { ...event, p_category: cardCategory };
const restoredCount = 8;
const restoredPool = { openness: 8, awareness: 8, engagement: 8 };

function rpcRequest(
  name: string,
  parameters?: {
    p_update_id: number;
    p_category?: string | null;
    p_entry_version?: string | null;
  },
) {
  return {
    url: `${apiUrl}/${rpcPath}/${name}`,
    method: POST,
    body: { p_telegram_user_id: userId, p_deck_id: testDeckId, ...parameters },
  };
}

const categoryDrawRequest = rpcRequest(drawRpc, categoryAction);
const randomDrawRequest = rpcRequest(drawRpc, {
  ...event,
  p_category: null,
});
const categoryDraw = {
  request: categoryDrawRequest,
  category: cardCategory,
} as const;
const randomDraw = { request: randomDrawRequest, category: null };
const versionedReset = {
  entryVersion: resetVersion,
  request: rpcRequest(resetProgressRpc, {
    ...event,
    p_entry_version: resetVersion,
  }),
};
const unversionedReset = {
  entryVersion: null,
  request: rpcRequest(resetProgressRpc, { ...event, p_entry_version: null }),
};
const versionCases = { outcomes: [resetVersion, null], invalidVersion };

export const issuanceAdapterCase = {
  apiUrl,
  serviceKey,
  userId,
  updateId,
  deckId: testDeckId,
  menu: {
    request: rpcRequest(menuStateRpc),
    response: menuSnapshot,
    state: { remaining, isActiveCardAvailable: true },
    rejection: { message: "Reading card menu state failed" },
    invalidResponses: [
      { ...menuSnapshot, is_active_card_available: 1 },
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
        response: drawnCard,
        result: { card: activeCard, exhaustedCategory: null },
      },
      {
        ...categoryDraw,
        response: exhaustedCategory,
        result: { card: null, exhaustedCategory: cardCategory },
      },
      { ...categoryDraw, ...lastCard },
      {
        ...randomDraw,
        response: emptyDraw,
        result: { card: null, exhaustedCategory: null },
      },
      { ...randomDraw, ...lastCard },
    ],
    rejection: { message: "Card draw failed" },
    invalidResponses: [
      { ...exhaustedCategory, exhausted_category: unknownCategory },
      { ...exhaustedCategory, exhausted_category: otherCategory },
      { ...drawnCard, exhausted_category: otherCategory },
      { ...drawnCard, card: { ...activeCard, category: otherCategory } },
      { ...drawnCard, card: { ...activeCard, storage_path: wrongDeckPath } },
    ],
    invalidRandomResponse: exhaustedCategory,
  },
  restart: {
    category: cardCategory,
    request: rpcRequest(restartRpc, categoryAction),
    outcomes: [restoredCount, null],
    rejection: { message: "Card category restart failed" },
    invalidResponses: [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, [
      restoredCount,
    ]],
  },
  resetVersion: {
    ...versionCases,
    title: "адаптер отличает версию запроса сброса от пустой и невалидной",
    request: rpcRequest(resetVersionRpc),
    rejection: { message: "Reading card reset version failed" },
  },
  resetEpoch: {
    ...versionCases,
    title: "адаптер отличает эпоху сброса от пустой и невалидной",
    request: rpcRequest(resetEpochRpc),
    rejection: { message: "Reading card reset epoch failed" },
  },
  reset: {
    outcomes: [
      { ...versionedReset, response: restoredPool },
      { ...unversionedReset, response: restoredPool },
      { ...versionedReset, response: null },
    ],
    invalid: {
      ...versionedReset,
      response: { ...restoredPool, engagement: -1 },
    },
    rejection: { message: "Resetting card progress failed" },
  },
  delivery: {
    request: rpcRequest(checkDeliveryRpc, event),
    outcomes: [true, false],
    invalid: { can_deliver: true },
    rejection: { message: "Checking card update delivery failed" },
  },
} as const;
