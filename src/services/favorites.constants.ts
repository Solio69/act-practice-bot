import { MENU_CALLBACK_SEPARATOR } from "./menu.constants.ts";

export const FAVORITE_CALLBACK_PREFIX = "favorite";
export const FAVORITE_ACTION = { ADD: "add", REMOVE: "remove" } as const;

const { REMOVE } = FAVORITE_ACTION;
export const FAVORITE_VIEW_PREFIX = "favorites";
export const FAVORITE_VIEW_ACTION = {
  PAGE: "page",
  ACTIVATE: "activate",
  REMOVE,
  IDLE: `${FAVORITE_VIEW_PREFIX}${MENU_CALLBACK_SEPARATOR}idle`,
} as const;
export const FAVORITE_VIEW_REFRESH_LIMIT = 2;
export const EMPTY_FAVORITE_KEYBOARD = { inline_keyboard: [] };
export const FAVORITE_VIEW_COPY = {
  title: "⭐ Избранное",
  empty: "В избранном пока нет карт",
  previous: "◀️",
  next: "▶️",
  activate: "🃏 Сделать активной",
  alreadyActive: "✅ Уже активна",
  activated: "Карта стала активной",
  position: (index: number, total: number) => `${index} из ${total}`,
} as const;
export const FAVORITE_KEYBOARD_EDIT_ATTEMPTS = 2;
export const FAVORITE_COPY = {
  add: "⭐ Добавить в избранное",
  remove: "❌ Удалить из избранного",
  added: "Карта добавлена в избранное",
  removed: "Карта удалена из избранного",
} as const;
