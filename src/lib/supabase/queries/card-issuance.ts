import { isMenuEntryVersion } from "../../../services/menu.ts";
import {
  type ActiveCardReadResult,
  CARD_CATEGORY,
  type CardCategory,
  type CardDrawResult,
  type CardMenuState,
  type CardRemaining,
  type IssuedCard,
} from "../../../types/card-catalog.ts";
import type { DeckId } from "../../../types/deck.ts";
import { isRecord, isSafeInteger, isString } from "../../validation.ts";
import {
  CAN_DELIVER_CARD_UPDATE_RPC,
  CARD_ISSUANCE_COPY,
  CARD_ISSUANCE_RPC_TIMEOUT_MS,
  CATALOG_CARD_ID_PATTERN,
  CATALOG_CARD_IMAGE_PATTERN,
  DRAW_CARD_WITH_STATUS_RPC,
  READ_ACTIVE_CARD_RPC,
  READ_CARD_MENU_STATE_RPC,
  READ_CARD_RESET_EPOCH_RPC,
  READ_CARD_RESET_VERSION_RPC,
  RESET_CARD_PROGRESS_RPC,
  RESTART_CATEGORY_RPC,
} from "./card-issuance.constants.ts";
import { createCardCatalogClient, createCardImageReader } from "./catalog.ts";

const {
  drawFailed,
  restartFailed,
  menuStateFailed,
  activeCardFailed,
  resetVersionFailed,
  resetEpochFailed,
  resetProgressFailed,
  deliveryCheckFailed,
} = CARD_ISSUANCE_COPY;
const categories: ReadonlySet<string> = new Set(Object.values(CARD_CATEGORY));

const isCardCount = (value: unknown): value is number =>
  isSafeInteger(value) && value >= 0;

function isCardCategory(value: unknown): value is CardCategory {
  return isString(value) && categories.has(value);
}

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

const cardScopeParameters = (userId: number, deckId: DeckId) => ({
  p_telegram_user_id: userId,
  p_deck_id: deckId,
});

const cardEventParameters = (
  userId: number,
  deckId: DeckId,
  updateId: number,
) => ({
  ...cardScopeParameters(userId, deckId),
  p_update_id: updateId,
});

const cardActionParameters = (
  userId: number,
  deckId: DeckId,
  updateId: number,
  category: CardCategory | null,
) => ({
  ...cardEventParameters(userId, deckId, updateId),
  p_category: category,
});

export function createCardIssuanceState(apiUrl: string, key: string) {
  const client = createCardCatalogClient(apiUrl, key);
  const { storage } = client;
  const callCardRpc = (name: string, parameters: Record<string, unknown>) =>
    client.rpc(name, parameters).abortSignal(
      AbortSignal.timeout(CARD_ISSUANCE_RPC_TIMEOUT_MS),
    );

  async function readVersion(
    name: string,
    userId: number,
    deckId: DeckId,
    errorMessage: string,
  ) {
    const parameters = cardScopeParameters(userId, deckId);
    const { data, error } = await callCardRpc(name, parameters);
    if (error !== null) throw new Error(errorMessage);
    return readNullableResetVersion(data, errorMessage);
  }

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
      const { remaining, is_active_card_available: isActiveCardAvailable } =
        data;
      const isValidActiveFlag = typeof isActiveCardAvailable === "boolean";
      if (!isValidActiveFlag) throw new Error(menuStateFailed);
      return {
        remaining: readCardRemaining(remaining, menuStateFailed),
        isActiveCardAvailable,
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
    readResetVersion: (userId: number, deckId: DeckId) =>
      readVersion(
        READ_CARD_RESET_VERSION_RPC,
        userId,
        deckId,
        resetVersionFailed,
      ),
    readCardResetEpoch: (userId: number, deckId: DeckId) =>
      readVersion(READ_CARD_RESET_EPOCH_RPC, userId, deckId, resetEpochFailed),
    async resetCardProgress(
      userId: number,
      deckId: DeckId,
      updateId: number,
      entryVersion: string | null,
    ): Promise<CardRemaining | null> {
      const parameters = {
        ...cardEventParameters(userId, deckId, updateId),
        p_entry_version: entryVersion,
      };
      const { data, error } = await callCardRpc(
        RESET_CARD_PROGRESS_RPC,
        parameters,
      );
      if (error !== null) throw new Error(resetProgressFailed);
      if (data === null) return null;
      return readCardRemaining(data, resetProgressFailed);
    },
    async canDeliverCardUpdate(
      userId: number,
      deckId: DeckId,
      updateId: number,
    ): Promise<boolean> {
      const parameters = cardEventParameters(userId, deckId, updateId);
      const { data, error } = await callCardRpc(
        CAN_DELIVER_CARD_UPDATE_RPC,
        parameters,
      );
      const isValidDeliveryCheck = error === null && typeof data === "boolean";
      if (!isValidDeliveryCheck) throw new Error(deliveryCheckFailed);
      return data;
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
      const { data, error } = await callCardRpc(
        DRAW_CARD_WITH_STATUS_RPC,
        parameters,
      );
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
      const { data, error } = await callCardRpc(
        RESTART_CATEGORY_RPC,
        parameters,
      );
      if (error !== null) throw new Error(restartFailed);
      if (data === null) return null;
      const isRestoredCount = isSafeInteger(data) && data > 0;
      if (!isRestoredCount) throw new Error(restartFailed);
      return data;
    },
    readCardImage: createCardImageReader(storage),
  };
}
