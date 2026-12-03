import { HTTP_METHOD } from "../../src/lib/http.ts";
import { cardPngExtension, cardPngSamples } from "./card-png.ts";
import { originalDeckId, testDeckId } from "./menu.ts";

const { POST } = HTTP_METHOD;
const apiUrl = "https://card-state.test";
const serviceKey = "synthetic-service-key";
const userId = 123456;
const updateId = 123457;
const rpcPath = "rest/v1/rpc";
const menuStateRpc = "act_read_card_menu_state";
const activeCardRpc = "act_read_active_card";
const drawRpc = "act_draw_card_with_status";
const restartRpc = "act_restart_category";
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
const categoryAction = { p_update_id: updateId, p_category: cardCategory };
const restoredCount = 8;

function rpcRequest(
  name: string,
  parameters?: { p_update_id: number; p_category: string | null },
) {
  return {
    url: `${apiUrl}/${rpcPath}/${name}`,
    method: POST,
    body: { p_telegram_user_id: userId, p_deck_id: testDeckId, ...parameters },
  };
}

const categoryDrawRequest = rpcRequest(drawRpc, categoryAction);
const randomDrawRequest = rpcRequest(drawRpc, {
  p_update_id: updateId,
  p_category: null,
});
const categoryDraw = {
  request: categoryDrawRequest,
  category: cardCategory,
} as const;
const randomDraw = { request: randomDrawRequest, category: null };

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
    response: activeCard,
    absent: null,
    rejection: { message: "Reading active card failed" },
    wrongPath: {
      ...activeCard,
      storage_path: wrongDeckPath,
    },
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
} as const;
