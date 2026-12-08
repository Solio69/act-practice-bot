import { isString } from "../lib/validation.ts";
import type { DeckId } from "./deck.ts";
import {
  FAVORITE_SAVE_ORDER_PATTERN,
  MAX_FAVORITE_SAVE_ORDER,
} from "./favorite-card.constants.ts";

export interface FavoriteCardScope {
  userId: number;
  deckId: DeckId;
  cardId: string;
}

export interface FavoriteCardChange extends FavoriteCardScope {
  updateId: number;
  isFavorite: boolean;
}

export interface SavedFavorite {
  cardId: string;
  storagePath: string;
  saveOrder: string;
}

export interface SavedFavoriteAction extends FavoriteCardScope {
  saveOrder: string;
  updateId: number;
}

export interface FavoriteViewSnapshot {
  entries: readonly SavedFavorite[];
  activeCardId: string | null;
}

export function isFavoriteSaveOrder(value: unknown): value is string {
  const isPositiveBigint = isString(value) &&
    FAVORITE_SAVE_ORDER_PATTERN.test(value);
  return isPositiveBigint && BigInt(value) <= MAX_FAVORITE_SAVE_ORDER;
}
