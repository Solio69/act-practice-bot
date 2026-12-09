import { isCatalogCardId } from "../types/card-catalog.ts";
import { DECK_ID, type DeckId } from "../types/deck.ts";
import {
  type FavoriteViewSnapshot,
  isFavoriteSaveOrder,
} from "../types/favorite-card.ts";
import {
  FAVORITE_COPY,
  FAVORITE_VIEW_ACTION,
  FAVORITE_VIEW_COPY,
  FAVORITE_VIEW_PREFIX,
} from "./favorites.constants.ts";
import { MENU_CALLBACK_SEPARATOR } from "./menu.constants.ts";

const { ORIGINAL, TEST } = DECK_ID;
const { PAGE, REMOVE, ACTIVATE, IDLE } = FAVORITE_VIEW_ACTION;
const { previous, next, position, activate, alreadyActive } =
  FAVORITE_VIEW_COPY;
const { remove } = FAVORITE_COPY;
const separator = MENU_CALLBACK_SEPARATOR;

type ViewAction = typeof PAGE | typeof REMOVE | typeof ACTIVATE;
type ViewCallbackBase =
  `${typeof FAVORITE_VIEW_PREFIX}${typeof separator}${ViewAction}${typeof separator}${DeckId}${typeof separator}${string}`;
export type FavoriteViewCallback = ViewCallbackBase | typeof IDLE;

function viewCallback(
  action: ViewAction,
  deckId: DeckId,
  saveOrder: string,
): ViewCallbackBase {
  return `${FAVORITE_VIEW_PREFIX}${separator}${action}${separator}${deckId}${separator}${saveOrder}`;
}

export function readFavoriteViewAction(data: string | undefined) {
  if (data === undefined) return;
  const [prefix, action, deckId, saveOrder, cardId, extra] = data.split(
    separator,
  );
  const isKnownDeck = deckId === ORIGINAL || deckId === TEST;
  const isFavoriteView = prefix === FAVORITE_VIEW_PREFIX && isKnownDeck &&
    isFavoriteSaveOrder(saveOrder) && extra === undefined;
  if (!isFavoriteView) return;
  if (action === PAGE && cardId === undefined) {
    return { action, deckId, saveOrder };
  }
  const isCardAction = action === REMOVE || action === ACTIVATE;
  if (isCardAction && isCatalogCardId(cardId)) {
    return { action, deckId, saveOrder, cardId };
  }
}

export function selectFavoriteView(
  { entries, activeCardId }: FavoriteViewSnapshot,
  saveOrder?: string,
) {
  const requestedOrder = saveOrder === undefined
    ? undefined
    : BigInt(saveOrder);
  const candidate = requestedOrder === undefined
    ? 0
    : entries.findIndex(({ saveOrder }) => BigInt(saveOrder) <= requestedOrder);
  const { length: total } = entries;
  const index = candidate < 0 ? total - 1 : candidate;
  const entry = entries[index];
  if (entry === undefined) return;
  return {
    entry,
    isActive: entry.cardId === activeCardId,
    total,
    position: index + 1,
    previousOrder: entries[index - 1]?.saveOrder,
    nextOrder: entries[index + 1]?.saveOrder,
  };
}

export type FavoriteView = NonNullable<ReturnType<typeof selectFavoriteView>>;

export function renderFavoriteViewRows(deckId: DeckId, {
  entry: { cardId, saveOrder },
  isActive,
  total,
  position: index,
  previousOrder,
  nextOrder,
}: FavoriteView) {
  const page = (text: string, order: string | undefined) => ({
    text,
    callback_data: order === undefined
      ? IDLE
      : viewCallback(PAGE, deckId, order),
  });
  const cardAction = (action: typeof REMOVE | typeof ACTIVATE) =>
    `${viewCallback(action, deckId, saveOrder)}${separator}${cardId}` as const;
  const activeRow = [{
    text: isActive ? alreadyActive : activate,
    callback_data: isActive ? IDLE : cardAction(ACTIVATE),
  }];
  const removeRow = [{
    text: remove,
    callback_data: cardAction(REMOVE),
  }];
  const actionRows = [activeRow, removeRow];
  if (total === 1) return actionRows;
  const navigationRow = [
    page(previous, previousOrder),
    page(position(index, total), undefined),
    page(next, nextOrder),
  ];
  return [navigationRow, ...actionRows];
}
