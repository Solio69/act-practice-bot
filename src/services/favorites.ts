import {
  type CardCategory,
  isCardCategory,
  isCatalogCardId,
} from "../types/card-catalog.ts";
import { DECK_ID, type DeckId } from "../types/deck.ts";
import {
  FAVORITE_ACTION,
  FAVORITE_CALLBACK_PREFIX,
  FAVORITE_COPY,
} from "./favorites.constants.ts";
import { MENU_CALLBACK_SEPARATOR } from "./menu.constants.ts";

const { ADD, REMOVE } = FAVORITE_ACTION;
const { ORIGINAL, TEST } = DECK_ID;
const { add, remove } = FAVORITE_COPY;
const separator = MENU_CALLBACK_SEPARATOR;

type FavoriteAction = typeof FAVORITE_ACTION[keyof typeof FAVORITE_ACTION];

export type FavoriteCallback =
  `${typeof FAVORITE_CALLBACK_PREFIX}${typeof separator}${FavoriteAction}${typeof separator}${DeckId}${typeof separator}${string}`;

export interface FavoritePhotoCard {
  deckId: DeckId;
  cardId: string;
  restartableCategory: CardCategory | null;
}

export function readFavoriteAction(action: string | undefined) {
  if (action === undefined) return;
  const [prefix, change, deckId, cardId, category, extra] = action.split(
    separator,
  );
  const isExpectedAction = change === ADD || change === REMOVE;
  const isExpectedDeck = deckId === ORIGINAL || deckId === TEST;
  const isExpectedCard = isCatalogCardId(cardId);
  const isExpectedCategory = category === undefined || isCardCategory(category);
  const isFavoriteAction = prefix === FAVORITE_CALLBACK_PREFIX &&
    isExpectedAction && isExpectedDeck && isExpectedCard &&
    isExpectedCategory && extra === undefined;
  if (!isFavoriteAction) return;
  return {
    deckId,
    cardId,
    restartableCategory: category ?? null,
    isFavorite: change === ADD,
  };
}

export function favoriteButton(
  { deckId, cardId, restartableCategory }: FavoritePhotoCard,
  isFavorite: boolean,
) {
  const action = isFavorite ? REMOVE : ADD;
  const callback: FavoriteCallback =
    `${FAVORITE_CALLBACK_PREFIX}${separator}${action}${separator}${deckId}${separator}${cardId}`;
  const callbackData: FavoriteCallback = restartableCategory === null
    ? callback
    : `${callback}${separator}${restartableCategory}`;
  return { text: isFavorite ? remove : add, callback_data: callbackData };
}
