import { isCatalogCardId } from "../../../types/card-catalog.ts";
import type { DeckId } from "../../../types/deck.ts";
import {
  type FavoriteCardChange,
  type FavoriteCardScope,
  type FavoriteViewSnapshot,
  isFavoriteSaveOrder,
  type SavedFavorite,
  type SavedFavoriteAction,
} from "../../../types/favorite-card.ts";
import { isBoolean, isRecord } from "../../validation.ts";
import { SUPABASE_RPC_TIMEOUT_MS } from "../constants.ts";
import { createCardCatalogClient, isCatalogImagePath } from "./catalog.ts";
import {
  ACTIVATE_SAVED_FAVORITE_RPC,
  FAVORITE_QUERY_COPY,
  READ_CARD_FAVORITE_RPC,
  READ_FAVORITE_VIEW_RPC,
  REMOVE_SAVED_FAVORITE_RPC,
  SET_CARD_FAVORITE_RPC,
} from "./favorites.constants.ts";

const { readFailed, saveFailed, listFailed, removeFailed, activateFailed } =
  FAVORITE_QUERY_COPY;
const favoriteParameters = ({ userId, deckId, cardId }: FavoriteCardScope) => ({
  p_telegram_user_id: userId,
  p_deck_id: deckId,
  p_card_id: cardId,
});
const savedFavoriteParameters = (
  { saveOrder, updateId, ...scope }: SavedFavoriteAction,
) => ({
  ...favoriteParameters(scope),
  p_save_order: saveOrder,
  p_update_id: updateId,
});

function readFavoriteList(
  data: unknown,
  deckId: DeckId,
): SavedFavorite[] {
  if (!Array.isArray(data)) throw new Error(listFailed);
  const entries: SavedFavorite[] = [];
  const cardIds = new Set<string>();
  for (const item of data) {
    if (!isRecord(item)) throw new Error(listFailed);
    const {
      card_id: cardId,
      storage_path: storagePath,
      save_order: saveOrder,
    } = item;
    const isCatalogEntry = isCatalogCardId(cardId) &&
      isCatalogImagePath(storagePath, deckId, cardId);
    if (!isCatalogEntry || !isFavoriteSaveOrder(saveOrder)) {
      throw new Error(listFailed);
    }
    const previousOrder = entries.at(-1)?.saveOrder;
    const isOrdered = previousOrder === undefined ||
      BigInt(saveOrder) < BigInt(previousOrder);
    if (!isOrdered || cardIds.has(cardId)) throw new Error(listFailed);
    cardIds.add(cardId);
    entries.push({ cardId, storagePath, saveOrder });
  }
  return entries;
}

export function createFavoriteState(url: string, key: string) {
  const client = createCardCatalogClient(url, key);

  async function callFavoriteRpc(
    name: string,
    parameters: Record<string, unknown>,
    message: string,
  ): Promise<unknown> {
    const { data, error } = await client.rpc(name, parameters).abortSignal(
      AbortSignal.timeout(SUPABASE_RPC_TIMEOUT_MS),
    );
    if (error !== null) throw new Error(message);
    return data;
  }

  async function callFavoriteStatus(
    name: string,
    parameters: Record<string, unknown>,
    message: string,
  ): Promise<boolean | null> {
    const data = await callFavoriteRpc(name, parameters, message);
    if (data === null) return null;
    if (!isBoolean(data)) throw new Error(message);
    return data;
  }

  return {
    readFavorite: (scope: FavoriteCardScope) =>
      callFavoriteStatus(
        READ_CARD_FAVORITE_RPC,
        favoriteParameters(scope),
        readFailed,
      ),
    setFavorite: ({ updateId, isFavorite, ...scope }: FavoriteCardChange) =>
      callFavoriteStatus(SET_CARD_FAVORITE_RPC, {
        ...favoriteParameters(scope),
        p_update_id: updateId,
        p_is_favorite: isFavorite,
      }, saveFailed),
    async readFavoriteView(
      userId: number,
      deckId: DeckId,
    ): Promise<FavoriteViewSnapshot | null> {
      const result = await callFavoriteRpc(READ_FAVORITE_VIEW_RPC, {
        p_telegram_user_id: userId,
        p_deck_id: deckId,
      }, listFailed);
      if (result === null) return null;
      if (!isRecord(result)) throw new Error(listFailed);
      const { entries, active_card_id: activeCardId } = result;
      const isActiveId = activeCardId === null || isCatalogCardId(activeCardId);
      if (!isActiveId) throw new Error(listFailed);
      return { entries: readFavoriteList(entries, deckId), activeCardId };
    },
    removeSavedFavorite: (request: SavedFavoriteAction) =>
      callFavoriteStatus(
        REMOVE_SAVED_FAVORITE_RPC,
        savedFavoriteParameters(request),
        removeFailed,
      ),
    activateSavedFavorite: (request: SavedFavoriteAction) =>
      callFavoriteStatus(
        ACTIVATE_SAVED_FAVORITE_RPC,
        savedFavoriteParameters(request),
        activateFailed,
      ),
  };
}
