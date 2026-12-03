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
  MENU_CALLBACK,
  MENU_CATEGORIES,
  MENU_COPY,
  MENU_DRAW_ACTIONS,
  MENU_ENTRY_VERSION_PATTERN,
  MENU_LAYOUT,
  MENU_RESET_CONFIRM_PREFIX,
  MENU_SCREEN,
} from "./menu.constants.ts";

const { ORIGINAL, TEST } = DECK_ID;
const { INTRO, MAIN, HELP } = MENU_SCREEN;
const { BACK, ACTIVE_CARD, DRAW_RANDOM, RESET_CANCEL, RESET_CONFIRM } =
  MENU_CALLBACK;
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
  caption: string;
  replyMarkup: MenuMessage["replyMarkup"];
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
    categories.map(({ labelPrefix, name, count, callback }) =>
      createButton(`${labelPrefix}${name}${countSeparator}${count}`, callback)
    ),
  ];
}

const renderBackKeyboard = (): MenuButton[][] => [
  [createButton(returnToMain, BACK)],
];

export function readDrawCategory(action: string | undefined) {
  if (action !== undefined) return MENU_DRAW_ACTIONS.get(action);
}

export function renderCardPhoto(
  deckId: DeckId,
  category: CardCategory,
  photo: Blob,
): CardPhoto {
  const selected = MENU_CATEGORIES.find(({ category: key }) =>
    key === category
  );
  if (!selected) throw new Error(unknownCategory);
  const { decks } = selected;
  const { name: caption } = decks[deckId];
  return {
    photo,
    caption,
    replyMarkup: { inline_keyboard: renderBackKeyboard() },
  };
}

export function renderMenu(
  deckId: DeckId,
  screen: MenuScreen,
  state?: CardMenuState,
): MenuMessage {
  const { remaining, isActiveCardAvailable } = state ?? {};
  const categories = selectCategories(deckId, remaining);
  if (screen === HELP) {
    return {
      ...renderAboutAct(categories),
      replyMarkup: { inline_keyboard: renderBackKeyboard() },
    };
  }
  const keyboard = renderDrawKeyboard(categories);
  const isActiveVisible = screen === MAIN && isActiveCardAvailable === true;
  if (isActiveVisible) keyboard.push([createButton(activeCard, ACTIVE_CARD)]);
  const replyMarkup = { inline_keyboard: keyboard };
  if (screen === MAIN) return { text: main, replyMarkup };

  return { text: intro.join(paragraphBreak), replyMarkup };
}

export function isMenuEntryVersion(value: unknown): value is string {
  return isString(value) && MENU_ENTRY_VERSION_PATTERN.test(value);
}

export function readResetAction(action: string | undefined) {
  const isUnversioned = action === RESET_CANCEL || action === RESET_CONFIRM;
  if (isUnversioned) return { type: action, entryVersion: undefined };

  if (!action?.startsWith(MENU_RESET_CONFIRM_PREFIX)) return;
  const entryVersion = action.slice(resetConfirmPrefixLength);
  const isValidVersion = isMenuEntryVersion(entryVersion);
  if (isValidVersion) return { type: RESET_CONFIRM, entryVersion };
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
