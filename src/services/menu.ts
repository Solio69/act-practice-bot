import { isString } from "../lib/validation.ts";
import { EMPTY_STRING } from "../telegram/constants.ts";
import { BOLD_TEXT_ENTITY } from "../telegram/protocol.ts";
import type {
  CardCategory,
  CardMenuState,
  CardRemaining,
} from "../types/card-catalog.ts";
import { DECK_ID, type DeckId } from "../types/deck.ts";
import {
  type FavoriteView,
  type FavoriteViewCallback,
  renderFavoriteViewRows,
} from "./favorite-view.ts";
import { FAVORITE_VIEW_COPY } from "./favorites.constants.ts";
import {
  favoriteButton,
  type FavoriteCallback,
  type FavoritePhotoCard,
} from "./favorites.ts";
import {
  LEGACY_RESET_CONFIRM_ACTION,
  MENU_CALLBACK,
  MENU_CALLBACK_SEPARATOR,
  MENU_CARD_COUNT_FORMS,
  MENU_CARD_COUNT_RULES,
  MENU_CATEGORIES,
  MENU_CATEGORIES_BY_ID,
  MENU_COPY,
  MENU_DRAW_ACTIONS,
  MENU_ENTRY_VERSION_PATTERN,
  MENU_LAYOUT,
  MENU_RESET_CONFIRM_PREFIX,
  MENU_RESTART_CATEGORY_ACTIONS,
  MENU_RESTART_CATEGORY_PREFIX,
  MENU_SCREEN,
} from "./menu.constants.ts";

const { ORIGINAL, TEST } = DECK_ID;
const { INTRO, MAIN, HELP } = MENU_SCREEN;
const {
  BACK,
  ACTIVE_CARD,
  FAVORITES,
  DRAW_FAVORITE,
  DRAW_RANDOM,
  RESET_CANCEL,
  RESET_CONFIRM,
} = MENU_CALLBACK;
const { title: favoritesTitle, empty: emptyFavorites } = FAVORITE_VIEW_COPY;
const {
  activeCard,
  aboutActTitle,
  aboutActNamePrefix,
  aboutActFullName,
  aboutActNameSuffix,
  aboutActIntroduction,
  aboutActClosing,
  intro,
  main,
  randomCard,
  randomFavorite,
  restartCategory,
  categoryExhausted,
  categoryRestarted,
  categoryStockRestored,
  cardCountDefaultForm,
  resetPrompt,
  resetCancel,
  resetConfirm,
  resetCancelled,
  resetConfirmed,
  returnToMain,
  unknownCategory,
} = MENU_COPY;
const {
  lineBreak,
  paragraphBreak,
  countSeparator,
  questionSeparator,
  categoryLabelSeparator,
} = MENU_LAYOUT;
const { length: resetConfirmPrefixLength } = MENU_RESET_CONFIRM_PREFIX;

export type MenuScreen = typeof MENU_SCREEN[keyof typeof MENU_SCREEN];
type MenuCallback =
  | typeof MENU_CALLBACK[keyof typeof MENU_CALLBACK]
  | FavoriteCallback
  | FavoriteViewCallback
  | `${typeof MENU_RESTART_CATEGORY_PREFIX}${CardCategory}`
  | `${typeof MENU_RESET_CONFIRM_PREFIX}${string}`;

interface MenuButton {
  text: string;
  callback_data: MenuCallback;
}

interface MenuTextEntity {
  type: typeof BOLD_TEXT_ENTITY;
  offset: number;
  length: number;
}

export interface MenuMessage {
  text: string;
  entities?: readonly MenuTextEntity[];
  replyMarkup: { inline_keyboard: MenuButton[][] };
}

export interface CardPhoto {
  photo: Blob;
  replyMarkup: MenuMessage["replyMarkup"];
}

export function resolveDeck(useOriginalDeck: boolean): DeckId {
  return useOriginalDeck ? ORIGINAL : TEST;
}

const createButton = (text: string, callback: MenuCallback): MenuButton => ({
  text,
  callback_data: callback,
});

function selectCategories(deckId: DeckId, remaining?: CardRemaining) {
  return MENU_CATEGORIES.map(
    ({ callback, category, decks, question, description }) => {
      const { circle, name, count: startCount } = decks[deckId];
      return {
        callback,
        question,
        description,
        name,
        count: remaining?.[category] ?? startCount,
        labelPrefix: `${circle}${categoryLabelSeparator}`,
      };
    },
  );
}

type MenuCategory = ReturnType<typeof selectCategories>[number];

function renderAboutAct(categories: readonly MenuCategory[]) {
  let text = EMPTY_STRING;
  const entities: MenuTextEntity[] = [];

  function appendBold(fragment: string) {
    const { length: offset } = text;
    const { length } = fragment;
    entities.push({ type: BOLD_TEXT_ENTITY, offset, length });
    text = `${text}${fragment}`;
  }

  appendBold(aboutActTitle);
  text = `${text}${paragraphBreak}${aboutActNamePrefix}`;
  appendBold(aboutActFullName);
  text = [`${text}${aboutActNameSuffix}`, ...aboutActIntroduction].join(
    paragraphBreak,
  );

  for (const { labelPrefix, name, question, description } of categories) {
    text = `${text}${paragraphBreak}${labelPrefix}`;
    appendBold(name);
    text = `${text}${questionSeparator}${question}${lineBreak}${description}`;
  }

  return { text: `${text}${paragraphBreak}${aboutActClosing}`, entities };
}

function renderDrawKeyboard(
  categories: readonly MenuCategory[],
): MenuButton[][] {
  const total = categories.reduce((sum, { count }) => sum + count, 0);
  return [
    [createButton(`${randomCard}${countSeparator}${total}`, DRAW_RANDOM)],
    ...categories.map(({ labelPrefix, name, count, callback }) => [
      createButton(`${labelPrefix}${name}${countSeparator}${count}`, callback),
    ]),
  ];
}

const renderBackKeyboard = (): MenuButton[][] => [
  [createButton(returnToMain, BACK)],
];

export function readDrawCategory(action: string | undefined) {
  if (action !== undefined) return MENU_DRAW_ACTIONS.get(action);
}

export function readCategoryRestart(action: string | undefined) {
  if (action !== undefined) return MENU_RESTART_CATEGORY_ACTIONS.get(action);
}

function getCategoryName(deckId: DeckId, category: CardCategory): string {
  const selected = MENU_CATEGORIES_BY_ID.get(category);
  if (!selected) throw new Error(unknownCategory);
  const { decks } = selected;
  const { name } = decks[deckId];
  return name;
}

const renderRestartKeyboard = (category: CardCategory): MenuButton[][] => [
  [createButton(restartCategory, `${MENU_RESTART_CATEGORY_PREFIX}${category}`)],
  ...renderBackKeyboard(),
];

export function renderCategoryRestartOffer(
  deckId: DeckId,
  category: CardCategory,
): MenuMessage {
  const name = getCategoryName(deckId, category);
  return {
    text: categoryExhausted(name),
    replyMarkup: { inline_keyboard: renderRestartKeyboard(category) },
  };
}

export function renderCategoryRestartResult(
  deckId: DeckId,
  category: CardCategory,
  count: number,
): MenuMessage {
  const name = getCategoryName(deckId, category);
  const plural = MENU_CARD_COUNT_RULES.select(count);
  const word = MENU_CARD_COUNT_FORMS.get(plural) ?? cardCountDefaultForm;
  return {
    text: [categoryRestarted(name), categoryStockRestored(count, word)].join(
      lineBreak,
    ),
    replyMarkup: { inline_keyboard: renderBackKeyboard() },
  };
}

export function renderCardPhoto(
  photo: Blob,
  card: FavoritePhotoCard,
  isFavorite: boolean,
): CardPhoto {
  return { photo, replyMarkup: renderCardKeyboard(card, isFavorite) };
}

export function renderCardKeyboard(
  card: FavoritePhotoCard,
  isFavorite: boolean,
): CardPhoto["replyMarkup"] {
  const { restartableCategory } = card;
  const keyboard = restartableCategory === null
    ? renderBackKeyboard()
    : renderRestartKeyboard(restartableCategory);
  return { inline_keyboard: [[favoriteButton(card, isFavorite)], ...keyboard] };
}

export function renderFavoritePhoto(
  deckId: DeckId,
  photo: Blob,
  view: FavoriteView,
): CardPhoto {
  return { photo, replyMarkup: renderFavoriteKeyboard(deckId, view) };
}

export function renderFavoriteKeyboard(
  deckId: DeckId,
  view: FavoriteView,
): CardPhoto["replyMarkup"] {
  const keyboard = [
    ...renderFavoriteViewRows(deckId, view),
    ...renderBackKeyboard(),
  ];
  return { inline_keyboard: keyboard };
}

export function renderEmptyFavorites(): MenuMessage {
  return {
    text: emptyFavorites,
    replyMarkup: { inline_keyboard: renderBackKeyboard() },
  };
}

export function renderMenu(
  deckId: DeckId,
  screen: MenuScreen,
  state?: CardMenuState,
): MenuMessage {
  const { remaining, isActiveCardAvailable, favoriteCount = 0 } = state ?? {};
  const categories = selectCategories(deckId, remaining);
  if (screen === HELP) {
    return {
      ...renderAboutAct(categories),
      replyMarkup: { inline_keyboard: renderBackKeyboard() },
    };
  }
  const keyboard = renderDrawKeyboard(categories);
  const isActiveVisible = screen === MAIN && isActiveCardAvailable === true;
  const isFavoritesVisible = screen === MAIN && favoriteCount > 0;
  if (isFavoritesVisible) {
    keyboard.push([createButton(randomFavorite, DRAW_FAVORITE)]);
  }
  if (isActiveVisible) keyboard.push([createButton(activeCard, ACTIVE_CARD)]);
  if (isFavoritesVisible) {
    const text = `${favoritesTitle}${countSeparator}${favoriteCount}`;
    keyboard.push([createButton(text, FAVORITES)]);
  }
  const replyMarkup = { inline_keyboard: keyboard };
  if (screen === MAIN) return { text: main, replyMarkup };

  return { text: intro.join(paragraphBreak), replyMarkup };
}

export function isMenuEntryVersion(value: unknown): value is string {
  return isString(value) && MENU_ENTRY_VERSION_PATTERN.test(value);
}

export function readResetAction(action: string | undefined) {
  if (action === RESET_CANCEL) return { type: RESET_CANCEL } as const;
  if (action === RESET_CONFIRM) return LEGACY_RESET_CONFIRM_ACTION;

  if (!action?.startsWith(MENU_RESET_CONFIRM_PREFIX)) return;
  const target = action.slice(resetConfirmPrefixLength);
  const isLegacyConfirmation = MENU_ENTRY_VERSION_PATTERN.test(target);
  if (isLegacyConfirmation) return LEGACY_RESET_CONFIRM_ACTION;

  const [deckId, version, extra] = target.split(MENU_CALLBACK_SEPARATOR, 3);
  const isKnownDeck = deckId === ORIGINAL || deckId === TEST;
  const isInvalidVersion = version !== undefined &&
    !isMenuEntryVersion(version);
  if (!isKnownDeck || extra !== undefined || isInvalidVersion) return;
  return { type: RESET_CONFIRM, deckId, entryVersion: version ?? null };
}

export function renderResetPrompt(
  deckId: DeckId,
  entryVersion: string | null,
): MenuMessage {
  const deckAction = `${MENU_RESET_CONFIRM_PREFIX}${deckId}` as const;
  const confirmAction = entryVersion === null
    ? deckAction
    : `${deckAction}${MENU_CALLBACK_SEPARATOR}${entryVersion}` as const;
  return {
    text: resetPrompt,
    replyMarkup: {
      inline_keyboard: [[
        createButton(resetCancel, RESET_CANCEL),
        createButton(resetConfirm, confirmAction),
      ]],
    },
  };
}

export function renderResetResult(
  deckId: DeckId,
  isConfirmed: boolean,
  state: CardMenuState,
): MenuMessage {
  const { text, replyMarkup } = renderMenu(
    deckId,
    isConfirmed ? INTRO : MAIN,
    state,
  );
  const notice = isConfirmed ? resetConfirmed : resetCancelled;
  return { text: `${notice}${paragraphBreak}${text}`, replyMarkup };
}
