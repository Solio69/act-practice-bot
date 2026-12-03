import {
  CARD_CATEGORY,
  type CardCategory,
  type CardDrawResult,
  type CardMenuState,
  type IssuedCard,
} from "../../../types/card-catalog.ts";
import type { DeckId } from "../../../types/deck.ts";
import { isRecord, isSafeInteger, isString } from "../../validation.ts";
import {
  CARD_ISSUANCE_COPY,
  CARD_ISSUANCE_RPC_TIMEOUT_MS,
  CATALOG_CARD_ID_PATTERN,
  CATALOG_CARD_IMAGE_PATTERN,
  DRAW_CARD_WITH_STATUS_RPC,
  READ_ACTIVE_CARD_RPC,
  READ_CARD_MENU_STATE_RPC,
  RESTART_CATEGORY_RPC,
} from "./card-issuance.constants.ts";
import { createCardCatalogClient, createCardImageReader } from "./catalog.ts";

const { drawFailed, restartFailed, menuStateFailed, activeCardFailed } =
  CARD_ISSUANCE_COPY;
const categories: ReadonlySet<string> = new Set(Object.values(CARD_CATEGORY));

const isCardCount = (value: unknown): value is number =>
  isSafeInteger(value) && value >= 0;

function isCardCategory(value: unknown): value is CardCategory {
  return isString(value) && categories.has(value);
}

function readIssuedCard(
  data: unknown,
  deckId: DeckId,
  errorMessage: string,
): IssuedCard | null {
  if (data === null) return null;
  if (!isRecord(data)) throw new Error(errorMessage);
  const { deck_id, id, category, storage_path } = data;
  const isExpectedDeck = deck_id === deckId;
  const isCardId = isString(id) && CATALOG_CARD_ID_PATTERN.test(id);
  const isExpectedCard = isExpectedDeck && isCardId && isCardCategory(category);
  if (!isExpectedCard) throw new Error(errorMessage);

  const prefix = `${deckId}/${id}/`;
  const { length: prefixLength } = prefix;
  const isCardImage = isString(storage_path) &&
    storage_path.startsWith(prefix) &&
    CATALOG_CARD_IMAGE_PATTERN.test(storage_path.slice(prefixLength));
  if (!isCardImage) throw new Error(errorMessage);
  return { deck_id: deckId, id, category, storage_path };
}

const cardActionParameters = (
  userId: number,
  deckId: DeckId,
  updateId: number,
  category: CardCategory | null,
) => ({
  p_telegram_user_id: userId,
  p_deck_id: deckId,
  p_update_id: updateId,
  p_category: category,
});

export function createCardIssuanceState(apiUrl: string, key: string) {
  const client = createCardCatalogClient(apiUrl, key);
  const { storage } = client;

  return {
    async readMenuState(
      userId: number,
      deckId: DeckId,
    ): Promise<CardMenuState> {
      const { data, error } = await client.rpc(READ_CARD_MENU_STATE_RPC, {
        p_telegram_user_id: userId,
        p_deck_id: deckId,
      }).abortSignal(AbortSignal.timeout(CARD_ISSUANCE_RPC_TIMEOUT_MS));
      if (error !== null || !isRecord(data)) throw new Error(menuStateFailed);
      const { remaining, is_active_card_available: isActiveCardAvailable } =
        data;
      const isMenuState = isRecord(remaining) &&
        typeof isActiveCardAvailable === "boolean";
      if (!isMenuState) throw new Error(menuStateFailed);
      const { openness, awareness, engagement } = remaining;
      const isValidRemaining = isCardCount(openness) &&
        isCardCount(awareness) && isCardCount(engagement);
      if (!isValidRemaining) throw new Error(menuStateFailed);
      return {
        remaining: { openness, awareness, engagement },
        isActiveCardAvailable,
      };
    },
    async readActiveCard(
      userId: number,
      deckId: DeckId,
    ): Promise<IssuedCard | null> {
      const { data, error } = await client.rpc(READ_ACTIVE_CARD_RPC, {
        p_telegram_user_id: userId,
        p_deck_id: deckId,
      }).abortSignal(AbortSignal.timeout(CARD_ISSUANCE_RPC_TIMEOUT_MS));
      if (error !== null) throw new Error(activeCardFailed);
      return readIssuedCard(data, deckId, activeCardFailed);
    },
    async drawCard(
      userId: number,
      deckId: DeckId,
      updateId: number,
      category: CardCategory | null,
    ): Promise<CardDrawResult> {
      const parameters = cardActionParameters(
        userId,
        deckId,
        updateId,
        category,
      );
      const { data, error } = await client.rpc(
        DRAW_CARD_WITH_STATUS_RPC,
        parameters,
      )
        .abortSignal(AbortSignal.timeout(CARD_ISSUANCE_RPC_TIMEOUT_MS));
      if (error !== null || !isRecord(data)) throw new Error(drawFailed);
      const { card: cardData, exhausted_category: exhaustedCategory } = data;
      const card = readIssuedCard(cardData, deckId, drawFailed);
      const drawnCategory = card?.category;
      const isExpectedCard = card === null || category === null ||
        drawnCategory === category;
      if (!isExpectedCard) throw new Error(drawFailed);

      const expectedExhaustedCategory = drawnCategory ?? category;
      const isExpectedExhaustedCategory = exhaustedCategory === null ||
        (isCardCategory(exhaustedCategory) &&
          exhaustedCategory === expectedExhaustedCategory);
      if (!isExpectedExhaustedCategory) throw new Error(drawFailed);
      return { card, exhaustedCategory };
    },
    async restartCategory(
      userId: number,
      deckId: DeckId,
      updateId: number,
      category: CardCategory,
    ): Promise<number | null> {
      const parameters = cardActionParameters(
        userId,
        deckId,
        updateId,
        category,
      );
      const { data, error } = await client.rpc(RESTART_CATEGORY_RPC, parameters)
        .abortSignal(AbortSignal.timeout(CARD_ISSUANCE_RPC_TIMEOUT_MS));
      if (error !== null) throw new Error(restartFailed);
      if (data === null) return null;
      const isRestoredCount = isSafeInteger(data) && data > 0;
      if (!isRestoredCount) throw new Error(restartFailed);
      return data;
    },
    readCardImage: createCardImageReader(storage),
  };
}
