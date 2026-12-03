import { deepStrictEqual, ok, strictEqual } from "node:assert";
import { MENU_DRAW_CALLBACKS } from "../../src/services/menu.constants.ts";
import { renderMenu, resolveDeck } from "../../src/services/menu.ts";
import {
  deckCases,
  drawCallbacks,
  menuScenarioCases,
  telegramLimits,
} from "../fixtures/menu.ts";

const { minTextLength, maxTextLength, minCallbackBytes, maxCallbackBytes } =
  telegramLimits;
const encoder = new TextEncoder();

Deno.test("оригинальная колода доступна только настроенной владелице", () => {
  for (const { telegramUserId, ownerId, expected } of deckCases) {
    strictEqual(resolveDeck(telegramUserId, ownerId), expected);
  }
});

for (const { title, cases } of menuScenarioCases) {
  Deno.test(title, () => {
    for (const { deckId, screen, text, keyboard } of cases) {
      deepStrictEqual(renderMenu(deckId, screen), {
        text,
        replyMarkup: { inline_keyboard: keyboard },
      });
    }
  });
}

Deno.test("набор действий выдачи содержит только четыре кнопки выбора", () => {
  deepStrictEqual(MENU_DRAW_CALLBACKS, new Set(drawCallbacks));
});

Deno.test("тексты и данные кнопок помещаются в лимиты Telegram", () => {
  for (const { cases } of menuScenarioCases) {
    for (const { deckId, screen } of cases) {
      const { text, replyMarkup: { inline_keyboard } } = renderMenu(
        deckId,
        screen,
      );
      const { length } = text;
      const isTextLengthValid = length >= minTextLength &&
        length <= maxTextLength;
      ok(isTextLengthValid);
      for (const { callback_data } of inline_keyboard.flat()) {
        const { byteLength } = encoder.encode(callback_data);
        const isCallbackSizeValid = byteLength >= minCallbackBytes &&
          byteLength <= maxCallbackBytes;
        ok(isCallbackSizeValid);
      }
    }
  }
});
