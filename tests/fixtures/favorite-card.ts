import type { CardCategory } from "../../src/types/card-catalog.ts";
import type { DeckId } from "../../src/types/deck.ts";

const favoritePrefix = "favorite";
const add = "add";
const remove = "remove";
const addLabel = "⭐ Добавить в избранное";
export const favoriteRemoveLabel = "❌ Удалить из избранного";
const added = "Карта добавлена в избранное";
const removed = "Карта удалена из избранного";

export function favoriteButton(
  deckId: DeckId,
  cardId: string,
  isFavorite = false,
  restartableCategory: CardCategory | null = null,
) {
  const action = isFavorite ? remove : add;
  const callback = `${favoritePrefix}:${action}:${deckId}:${cardId}` as const;
  return {
    text: isFavorite ? favoriteRemoveLabel : addLabel,
    callback_data: restartableCategory === null
      ? callback
      : `${callback}:${restartableCategory}` as const,
  };
}

export const favoriteNotifications = { added, removed };
