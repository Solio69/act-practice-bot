import type {
  FavoriteCardChange,
  FavoriteCardScope,
} from "../../../types/favorite-card.ts";
import { isBoolean } from "../../validation.ts";
import { SUPABASE_RPC_TIMEOUT_MS } from "../constants.ts";
import { createCardCatalogClient } from "./catalog.ts";
import {
  FAVORITE_QUERY_COPY,
  READ_CARD_FAVORITE_RPC,
  SET_CARD_FAVORITE_RPC,
} from "./favorites.constants.ts";

const { readFailed, saveFailed } = FAVORITE_QUERY_COPY;
const favoriteParameters = ({ userId, deckId, cardId }: FavoriteCardScope) => ({
  p_telegram_user_id: userId,
  p_deck_id: deckId,
  p_card_id: cardId,
});

export function createFavoriteState(url: string, key: string) {
  const client = createCardCatalogClient(url, key);

  async function callFavoriteRpc(
    name: string,
    parameters: Record<string, unknown>,
    message: string,
  ): Promise<boolean | null> {
    const { data, error } = await client.rpc(name, parameters).abortSignal(
      AbortSignal.timeout(SUPABASE_RPC_TIMEOUT_MS),
    );
    if (error !== null) throw new Error(message);
    if (data === null) return null;
    if (!isBoolean(data)) throw new Error(message);
    return data;
  }

  return {
    readFavorite: (scope: FavoriteCardScope) =>
      callFavoriteRpc(
        READ_CARD_FAVORITE_RPC,
        favoriteParameters(scope),
        readFailed,
      ),
    setFavorite: ({ updateId, isFavorite, ...scope }: FavoriteCardChange) =>
      callFavoriteRpc(SET_CARD_FAVORITE_RPC, {
        ...favoriteParameters(scope),
        p_update_id: updateId,
        p_is_favorite: isFavorite,
      }, saveFailed),
  };
}
