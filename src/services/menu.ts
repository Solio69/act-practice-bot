import { isString } from "../lib/validation.ts";
import { DECK_ID, type DeckId } from "../types/deck.ts";
import {
  MENU_CALLBACK,
  MENU_CATEGORIES,
  MENU_COPY,
  MENU_ENTRY_VERSION_PATTERN,
  MENU_LAYOUT,
  MENU_RESET_CONFIRM_PREFIX,
  MENU_SCREEN,
} from "./menu.constants.ts";

const { ORIGINAL, TEST } = DECK_ID;
const { INTRO, MAIN, HELP } = MENU_SCREEN;
const { BACK, DRAW_RANDOM, RESET_CANCEL, RESET_CONFIRM } = MENU_CALLBACK;
const {
  aboutActOpening,
  aboutActClosing,
  intro,
  main,
  randomCard,
  resetPrompt,
  resetCancel,
  resetConfirm,
  resetCancelled,
  resetConfirmed,
  returnToMain,
} = MENU_COPY;
const { lineBreak, paragraphBreak, countSeparator, questionSeparator } =
  MENU_LAYOUT;
const { length: resetConfirmPrefixLength } = MENU_RESET_CONFIRM_PREFIX;

export type MenuScreen = typeof MENU_SCREEN[keyof typeof MENU_SCREEN];
type MenuCallback =
  | typeof MENU_CALLBACK[keyof typeof MENU_CALLBACK]
  | `${typeof MENU_RESET_CONFIRM_PREFIX}${string}`;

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
  const inlineKeyboard = screen === HELP
    ? [[createButton(returnToMain, BACK)]]
    : renderDrawKeyboard(categories);
  const replyMarkup = { inline_keyboard: inlineKeyboard };
  if (screen === MAIN) return { text: main, replyMarkup };
  if (screen === HELP) return { text: renderAboutAct(categories), replyMarkup };

  return { text: intro.join(paragraphBreak), replyMarkup };
}

export function isMenuEntryVersion(value: unknown): value is string {
  return isString(value) && MENU_ENTRY_VERSION_PATTERN.test(value);
}

export function readResetAction(action: string | undefined) {
  if (action === RESET_CANCEL || action === RESET_CONFIRM) {
    return { type: action, entryVersion: undefined };
  }
  if (!action?.startsWith(MENU_RESET_CONFIRM_PREFIX)) return;
  const entryVersion = action.slice(resetConfirmPrefixLength);
  if (isMenuEntryVersion(entryVersion)) {
    return { type: RESET_CONFIRM, entryVersion };
  }
}

export function renderResetPrompt(entryVersion: string | null): MenuMessage {
  const confirmAction = entryVersion === null
    ? RESET_CONFIRM
    : `${MENU_RESET_CONFIRM_PREFIX}${entryVersion}` as const;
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
): MenuMessage {
  const { text, replyMarkup } = renderMenu(deckId, isConfirmed ? INTRO : MAIN);
  const notice = isConfirmed ? resetConfirmed : resetCancelled;
  return { text: `${notice}${paragraphBreak}${text}`, replyMarkup };
}
