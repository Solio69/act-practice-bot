import { DECK_ID, type DeckId } from "../types/deck.ts";
import {
  MENU_CALLBACK,
  MENU_CATEGORIES,
  MENU_COPY,
  MENU_LAYOUT,
  MENU_SCREEN,
} from "./menu.constants.ts";

const { ORIGINAL, TEST } = DECK_ID;
const { MAIN, HELP } = MENU_SCREEN;
const { BACK, DRAW_RANDOM } = MENU_CALLBACK;
const { aboutActOpening, aboutActClosing, main, randomCard, returnToMain } =
  MENU_COPY;
const { lineBreak, paragraphBreak, countSeparator, questionSeparator } =
  MENU_LAYOUT;

export type MenuScreen = typeof MENU_SCREEN[keyof typeof MENU_SCREEN];
type MenuCallback = typeof MENU_CALLBACK[keyof typeof MENU_CALLBACK];

interface MenuButton {
  text: string;
  callback_data: MenuCallback;
}

export interface MenuMessage {
  text: string;
  replyMarkup: { inline_keyboard: MenuButton[][] };
}

export function resolveDeck(
  telegramUserId: number,
  ownerId: number | undefined,
): DeckId {
  return telegramUserId === ownerId ? ORIGINAL : TEST;
}

const createButton = (text: string, callback: MenuCallback): MenuButton => ({
  text,
  callback_data: callback,
});

function selectCategories(deckId: DeckId) {
  return MENU_CATEGORIES.map(({ callback, decks, question, description }) => ({
    callback,
    question,
    description,
    ...decks[deckId],
  }));
}

type MenuCategory = ReturnType<typeof selectCategories>[number];

function renderAboutAct(categories: readonly MenuCategory[]): string {
  const sections = categories.map(({ label, question, description }) =>
    `${label}${questionSeparator}${question}${lineBreak}${description}`
  );
  return [...aboutActOpening, ...sections, aboutActClosing].join(
    paragraphBreak,
  );
}

function renderDrawKeyboard(
  categories: readonly MenuCategory[],
): MenuButton[][] {
  const total = categories.reduce((sum, { count }) => sum + count, 0);
  return [
    [createButton(`${randomCard}${countSeparator}${total}`, DRAW_RANDOM)],
    categories.map(({ label, count, callback }) =>
      createButton(`${label}${countSeparator}${count}`, callback)
    ),
  ];
}

export function renderMenu(deckId: DeckId, screen: MenuScreen): MenuMessage {
  const categories = selectCategories(deckId);
  const text = screen === MAIN ? main : renderAboutAct(categories);
  const inlineKeyboard = screen === HELP
    ? [[createButton(returnToMain, BACK)]]
    : renderDrawKeyboard(categories);
  return { text, replyMarkup: { inline_keyboard: inlineKeyboard } };
}
