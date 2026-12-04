import { deepStrictEqual, ok, strictEqual } from "node:assert";
import { MENU_DRAW_ACTIONS } from "../../src/services/menu.constants.ts";
import {
  renderMenu,
  renderResetPrompt,
  resolveDeck,
} from "../../src/services/menu.ts";
import {
  deckCases,
  drawCallbacks,
  menuCases,
  menuScenarioCases,
  menuStockCases,
  resetPromptCases,
  telegramLimits,
} from "../fixtures/menu.ts";

const { minTextLength, maxTextLength, minCallbackBytes, maxCallbackBytes } =
  telegramLimits;
const encoder = new TextEncoder();

Deno.test("колода определяется значением доступа", () => {
  for (const { useOriginalDeck, expected } of deckCases) {
    strictEqual(resolveDeck(useOriginalDeck), expected);
  }
});

function assertMenuScenario({ cases }: (typeof menuScenarioCases)[number]) {
  for (const { deckId, screen, expected } of cases) {
    deepStrictEqual(renderMenu(deckId, screen), expected);
  }
}

for (const scenario of menuScenarioCases) {
  const { title } = scenario;
  Deno.test(title, () => assertMenuScenario(scenario));
}

Deno.test("в обеих колодах нулевой и неполные остатки остаются в отдельных рядах", () => {
  for (
    const { deckId, screen, state, keyboard } of Object.values(menuStockCases)
  ) {
    const { replyMarkup: { inline_keyboard } } = renderMenu(
      deckId,
      screen,
      state,
    );
    deepStrictEqual(inline_keyboard, keyboard);
  }
});

Deno.test("набор действий выдачи содержит только четыре кнопки выбора", () =>
  deepStrictEqual(new Set(MENU_DRAW_ACTIONS.keys()), new Set(drawCallbacks)));

Deno.test("тексты и данные кнопок помещаются в лимиты Telegram", () => {
  const menus = [
    ...menuCases.map(({ deckId, screen }) => renderMenu(deckId, screen)),
    ...resetPromptCases.map(({ deckId, version }) =>
      renderResetPrompt(deckId, version)
    ),
  ];
  for (const { text: { length } } of menus) {
    const isTextLengthValid = length >= minTextLength &&
      length <= maxTextLength;
    ok(isTextLengthValid);
  }

  const keyboardRows = menus.flatMap(({ replyMarkup: { inline_keyboard } }) =>
    inline_keyboard
  );
  for (const { callback_data } of keyboardRows.flat()) {
    const { byteLength } = encoder.encode(callback_data);
    const isCallbackSizeValid = byteLength >= minCallbackBytes &&
      byteLength <= maxCallbackBytes;
    ok(isCallbackSizeValid);
  }
});
