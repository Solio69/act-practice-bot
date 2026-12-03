import {
  CARD_CATEGORY,
  type CardCategory,
  type CardRemaining,
  type IssuedCard,
} from "../../../types/card-catalog.ts";
import type { DeckId } from "../../../types/deck.ts";
import { isRecord, isSafeInteger, isString } from "../../validation.ts";
import {
  CARD_ISSUANCE_COPY,
  CARD_ISSUANCE_RPC_TIMEOUT_MS,
  CATALOG_CARD_ID_PATTERN,
  CATALOG_CARD_IMAGE_PATTERN,
  DRAW_CARD_RPC,
  READ_CARD_REMAINING_RPC,
} from "./card-issuance.constants.ts";
import { createCardCatalogClient, createCardImageReader } from "./catalog.ts";

const { drawFailed, remainingFailed } = CARD_ISSUANCE_COPY;
const categories: ReadonlySet<string> = new Set(Object.values(CARD_CATEGORY));

const isCardCount = (value: unknown): value is number =>
  isSafeInteger(value) && value >= 0;

function isCardCategory(value: unknown): value is CardCategory {
  return isString(value) && categories.has(value);
}

function readIssuedCard(data: unknown, deckId: DeckId): IssuedCard | null {
  if (data === null) return null;
  if (!isRecord(data)) throw new Error(drawFailed);
  const { deck_id, id, category, storage_path } = data;
  const isExpectedDeck = deck_id === deckId;
  const isCardId = isString(id) && CATALOG_CARD_ID_PATTERN.test(id);
  const isExpectedCard = isExpectedDeck && isCardId && isCardCategory(category);
  if (!isExpectedCard) throw new Error(drawFailed);

  const prefix = `${deckId}/${id}/`;
  const { length: prefixLength } = prefix;
  const isCardImage = isString(storage_path) &&
    storage_path.startsWith(prefix) &&
    CATALOG_CARD_IMAGE_PATTERN.test(storage_path.slice(prefixLength));
  if (!isCardImage) throw new Error(drawFailed);
  return { deck_id: deckId, id, category, storage_path };
}

export function createCardIssuanceState(apiUrl: string, key: string) {
  const client = createCardCatalogClient(apiUrl, key);
  const { storage } = client;

  return {
    async readRemaining(
      userId: number,
      deckId: DeckId,
    ): Promise<CardRemaining> {
      const { data, error } = await client.rpc(READ_CARD_REMAINING_RPC, {
        p_telegram_user_id: userId,
        p_deck_id: deckId,
      }).abortSignal(AbortSignal.timeout(CARD_ISSUANCE_RPC_TIMEOUT_MS));
      if (error !== null || !isRecord(data)) throw new Error(remainingFailed);
      const { openness, awareness, engagement } = data;
      const isValidRemaining = isCardCount(openness) &&
        isCardCount(awareness) && isCardCount(engagement);
      if (!isValidRemaining) throw new Error(remainingFailed);
      return { openness, awareness, engagement };
    },
    async drawCard(
      userId: number,
      deckId: DeckId,
      updateId: number,
      category: CardCategory | null,
    ): Promise<IssuedCard | null> {
      const { data, error } = await client.rpc(DRAW_CARD_RPC, {
        p_telegram_user_id: userId,
        p_deck_id: deckId,
        p_update_id: updateId,
        p_category: category,
      }).abortSignal(AbortSignal.timeout(CARD_ISSUANCE_RPC_TIMEOUT_MS));
      if (error !== null) throw new Error(drawFailed);
      return readIssuedCard(data, deckId);
    },
    readCardImage: createCardImageReader(storage),
  };
}
