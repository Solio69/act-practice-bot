import type { DeckId } from "./deck.ts";

export interface FavoriteCardScope {
  userId: number;
  deckId: DeckId;
  cardId: string;
}

export interface FavoriteCardChange extends FavoriteCardScope {
  updateId: number;
  isFavorite: boolean;
}
