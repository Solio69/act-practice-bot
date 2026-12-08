import { isCatalogCardId } from "../../../types/card-catalog.ts";
import type { DeckId } from "../../../types/deck.ts";
import {
  type FavoriteCardChange,
  type FavoriteCardScope,
  isFavoriteSaveOrder,
  type SavedFavorite,
  type SavedFavoriteRemoval,
} from "../../../types/favorite-card.ts";
import { isBoolean, isRecord } from "../../validation.ts";
import { SUPABASE_RPC_TIMEOUT_MS } from "../constants.ts";
import { createCardCatalogClient, isCatalogImagePath } from "./catalog.ts";
import {
  FAVORITE_QUERY_COPY,
  READ_CARD_FAVORITE_RPC,
  READ_FAVORITES_RPC,
  REMOVE_SAVED_FAVORITE_RPC,
  SET_CARD_FAVORITE_RPC,
} from "./favorites.constants.ts";

const { readFailed, saveFailed, listFailed, removeFailed } =
  FAVORITE_QUERY_COPY;
const favoriteParameters = ({ userId, deckId, cardId }: FavoriteCardScope) => ({
  p_telegram_user_id: userId,
  p_deck_id: deckId,
  p_card_id: cardId,
});

function readFavoriteList(
  data: unknown,
  deckId: DeckId,
): SavedFavorite[] | null {
  if (data === null) return null;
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
    async readFavorites(userId: number, deckId: DeckId) {
      const result = await callFavoriteRpc(READ_FAVORITES_RPC, {
        p_telegram_user_id: userId,
        p_deck_id: deckId,
      }, listFailed);
      return readFavoriteList(result, deckId);
    },
    removeSavedFavorite: (
      { saveOrder, updateId, ...scope }: SavedFavoriteRemoval,
    ) =>
      callFavoriteStatus(REMOVE_SAVED_FAVORITE_RPC, {
        ...favoriteParameters(scope),
        p_save_order: saveOrder,
        p_update_id: updateId,
      }, removeFailed),
  };
}
