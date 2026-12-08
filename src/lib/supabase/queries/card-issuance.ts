import { isMenuEntryVersion } from "../../../services/menu.ts";
import {
  type ActiveCardReadResult,
  type CardCategory,
  type CardDrawResult,
  type CardMenuState,
  type CardRemaining,
  isCardCategory,
  isCatalogCardId,
  type IssuedCard,
} from "../../../types/card-catalog.ts";
import type { DeckId } from "../../../types/deck.ts";
import { isBoolean, isRecord, isSafeInteger } from "../../validation.ts";
import { DECK_ACTION, SUPABASE_RPC_TIMEOUT_MS } from "../constants.ts";
import { applyDeckAction } from "../deck-access.ts";
import {
  CAN_DELIVER_DECK_RESPONSE_RPC,
  CARD_ISSUANCE_COPY,
  DRAW_FAVORITE_RPC,
  READ_ACTIVE_CARD_RPC,
  READ_CARD_MENU_STATE_RPC,
  READ_CARD_RESET_VERSION_RPC,
} from "./card-issuance.constants.ts";
import {
  createCardCatalogClient,
  createCardImageReader,
  isCatalogImagePath,
} from "./catalog.ts";

const {
  drawFailed,
  favoriteDrawFailed,
  restartFailed,
  menuStateFailed,
  activeCardFailed,
  resetVersionFailed,
  resetProgressFailed,
  deliveryCheckFailed,
} = CARD_ISSUANCE_COPY;
const { DRAW, RESTART, RESET } = DECK_ACTION;

const isCardCount = (value: unknown): value is number =>
  isSafeInteger(value) && value >= 0;

function readCardRemaining(data: unknown, errorMessage: string): CardRemaining {
  if (!isRecord(data)) throw new Error(errorMessage);
  const { openness, awareness, engagement } = data;
  const isValidRemaining = isCardCount(openness) &&
    isCardCount(awareness) && isCardCount(engagement);
  if (!isValidRemaining) throw new Error(errorMessage);
  return { openness, awareness, engagement };
}

function readNullableResetVersion(data: unknown, errorMessage: string) {
  if (data === null) return null;
  if (!isMenuEntryVersion(data)) throw new Error(errorMessage);
  return data;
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
  const isExpectedCard = isExpectedDeck && isCatalogCardId(id) &&
    isCardCategory(category);
  if (!isExpectedCard) throw new Error(errorMessage);

  if (!isCatalogImagePath(storage_path, deckId, id)) {
    throw new Error(errorMessage);
  }
  return { deck_id: deckId, id, category, storage_path };
}

const cardScopeParameters = (userId: number, deckId: DeckId) => ({
  p_telegram_user_id: userId,
  p_deck_id: deckId,
});

export function createCardIssuanceState(apiUrl: string, key: string) {
  const client = createCardCatalogClient(apiUrl, key);
  const { storage } = client;
  const callCardRpc = (name: string, parameters: Record<string, unknown>) =>
    client.rpc(name, parameters).abortSignal(
      AbortSignal.timeout(SUPABASE_RPC_TIMEOUT_MS),
    );

  return {
    async readMenuState(
      userId: number,
      deckId: DeckId,
    ): Promise<CardMenuState> {
      const parameters = cardScopeParameters(userId, deckId);
      const { data, error } = await callCardRpc(
        READ_CARD_MENU_STATE_RPC,
        parameters,
      );
      if (error !== null || !isRecord(data)) throw new Error(menuStateFailed);
      const {
        remaining,
        is_active_card_available: isActiveCardAvailable,
        favorite_count: favoriteCount,
      } = data;
      const isValidMenuSummary = isBoolean(isActiveCardAvailable) &&
        isCardCount(favoriteCount);
      if (!isValidMenuSummary) throw new Error(menuStateFailed);
      return {
        remaining: readCardRemaining(remaining, menuStateFailed),
        isActiveCardAvailable,
        favoriteCount,
      };
    },
    async readActiveCard(
      userId: number,
      deckId: DeckId,
    ): Promise<ActiveCardReadResult> {
      const parameters = cardScopeParameters(userId, deckId);
      const { data, error } = await callCardRpc(
        READ_ACTIVE_CARD_RPC,
        parameters,
      );
      if (error !== null || !isRecord(data)) throw new Error(activeCardFailed);
      const { card: cardData, reset_version: resetVersionData } = data;
      return {
        card: readIssuedCard(cardData, deckId, activeCardFailed),
        resetVersion: readNullableResetVersion(
          resetVersionData,
          activeCardFailed,
        ),
      };
    },
    async readResetVersion(userId: number, deckId: DeckId) {
      const parameters = cardScopeParameters(userId, deckId);
      const { data, error } = await callCardRpc(
        READ_CARD_RESET_VERSION_RPC,
        parameters,
      );
      if (error !== null) throw new Error(resetVersionFailed);
      return readNullableResetVersion(data, resetVersionFailed);
    },
    async resetCardProgress(
      userId: number,
      deckId: DeckId,
      updateId: number,
      entryVersion: string | null,
    ): Promise<CardRemaining | null> {
      const outcome = await applyDeckAction(
        client,
        { userId, deckId, updateId, entryVersion, action: RESET },
        resetProgressFailed,
      );
      const result = outcome?.result ?? null;
      if (result === null) return null;
      return readCardRemaining(result, resetProgressFailed);
    },
    async canDeliverDeckResponse(
      userId: number,
      deckId: DeckId,
      updateId: number | null,
      resetVersion: string | null,
    ): Promise<boolean> {
      const parameters = {
        ...cardScopeParameters(userId, deckId),
        p_update_id: updateId,
        p_reset_version: resetVersion,
      };
      const { data, error } = await callCardRpc(
        CAN_DELIVER_DECK_RESPONSE_RPC,
        parameters,
      );
      const isValidDeliveryCheck = error === null && isBoolean(data);
      if (!isValidDeliveryCheck) throw new Error(deliveryCheckFailed);
      return data;
    },
    async drawFavorite(
      userId: number,
      deckId: DeckId,
      updateId: number,
    ): Promise<IssuedCard | null> {
      const { data, error } = await callCardRpc(DRAW_FAVORITE_RPC, {
        ...cardScopeParameters(userId, deckId),
        p_update_id: updateId,
      });
      if (error !== null) throw new Error(favoriteDrawFailed);
      return readIssuedCard(data, deckId, favoriteDrawFailed);
    },
    async drawCard(
      userId: number,
      deckId: DeckId,
      updateId: number,
      category: CardCategory | null,
    ): Promise<CardDrawResult> {
      const outcome = await applyDeckAction(
        client,
        { userId, deckId, updateId, category, action: DRAW },
        drawFailed,
      );
      if (outcome === null) return { card: null, exhaustedCategory: null };
      const { result } = outcome;
      if (!isRecord(result)) throw new Error(drawFailed);
      const { card: cardData, exhausted_category: exhaustedCategory } = result;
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
      const outcome = await applyDeckAction(
        client,
        { userId, deckId, updateId, category, action: RESTART },
        restartFailed,
      );
      const result = outcome?.result ?? null;
      if (result === null) return null;
      const isRestoredCount = isSafeInteger(result) && result > 0;
      if (!isRestoredCount) throw new Error(restartFailed);
      return result;
    },
    readCardImage: createCardImageReader(storage),
  };
}
