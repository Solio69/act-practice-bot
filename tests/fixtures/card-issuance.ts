import { HTTP_METHOD } from "../../src/lib/http.ts";
import { cardPngExtension, cardPngSamples } from "./card-png.ts";
import { originalDeckId, testDeckId } from "./menu.ts";

const { POST } = HTTP_METHOD;
const apiUrl = "https://card-state.test";
const serviceKey = "synthetic-service-key";
const userId = 123456;
const rpcPath = "rest/v1/rpc";
const menuStateRpc = "act_read_card_menu_state";
const activeCardRpc = "act_read_active_card";
const cardId = "M02";
const cardCategory = "awareness";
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

function rpcRequest(name: string) {
  return {
    url: `${apiUrl}/${rpcPath}/${name}`,
    method: POST,
    body: { p_telegram_user_id: userId, p_deck_id: testDeckId },
  };
}

export const issuanceAdapterCase = {
  apiUrl,
  serviceKey,
  userId,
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
      storage_path: `${originalDeckId}/${cardId}/${imageName}`,
    },
  },
} as const;
