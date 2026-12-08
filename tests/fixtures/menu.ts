import type { MenuMessage } from "../../src/services/menu.ts";

type InlineKeyboard = MenuMessage["replyMarkup"]["inline_keyboard"];

export const originalDeckId = "original";
export const testDeckId = "test";

export const deckCases = [
  { useOriginalDeck: true, expected: originalDeckId },
  { useOriginalDeck: false, expected: testDeckId },
] as const;

const intro = "intro";
const main = "main";
const help = "help";
export const drawRandom = "menu:draw:random";
const drawOpenness = "menu:draw:openness";
const drawAwareness = "menu:draw:awareness";
const drawEngagement = "menu:draw:engagement";
export const back = "menu:back";

const menuTitle = "Карты ACT";
const helpTitle = "Что такое ACT";
export const helpCommand = "/help";
const onboardingPrefix = `${menuTitle}

Это колода практик терапии принятия и ответственности. Карты помогают замечать свои мысли и чувства и выбирать, как действовать с учётом того, что тебе важно.

В главном меню выбери случайную карту или одну из трёх категорий.

Подробную информацию об ACT и картах покажет команда`;
const onboarding = `${onboardingPrefix} ${helpCommand}.`;
const testOpennessLabel = "🟢 Любопытство";
const testAwarenessLabel = "🔵 Замечание";
const testEngagementLabel = "🟠 Участие";
const originalOpennessLabel = "🟡 Открытость";
const originalAwarenessLabel = "🔵 Осознанность";
const originalEngagementLabel = "🔴 Вовлечённость";

const testHelp = `${helpTitle}

Полное название ACT (Acceptance and Commitment Therapy) переводится как «терапия принятия и ответственности». В этом подходе учатся замечать свои мысли и чувства и выбирать, как поступить, даже когда внутри много сомнений или тревоги. Эту способность называют психологической гибкостью.

Принятие начинается с вопроса «Что я сейчас чувствую?». Иногда уже в ответе слышна привычная оценка вроде «стыдно злиться» или «глупо бояться». В ACT учатся узнавать такие суждения и давать себе время понять само переживание. Затем можно спросить «Что для меня важно в этой ситуации?». Ответ помогает выбрать следующий шаг, даже если чувство всё ещё с тобой.

В колоде три группы практик. У каждой группы свой вопрос.

${testOpennessLabel}: «Как я отношусь к себе, когда мне трудно?»
Карты предлагают с теплом и любопытством исследовать свой опыт. В этих практиках ты подбираешь слова для чувств, замечаешь, какие из них тебе трудно принять, и ищешь способ поддержать себя в моменты, когда привычнее себя критиковать.

${testAwarenessLabel}: «Что я обычно делаю в такие моменты?»
Карты этой группы помогают замечать то, что повторяется. Ты наблюдаешь, какие мысли возвращаются, как ты обычно отвечаешь на раздражение или тревогу и в какой момент действуешь уже по привычке. Так становится легче распознать знакомую реакцию в следующий раз.

${testEngagementLabel}: «Что мне важно и как это проявляется в моих поступках?»
В этой части колоды собраны вопросы для размышления и мысленные эксперименты. Можно вспомнить человека, которым ты восхищаешься, и понять, какое его качество тебе особенно близко. Дальше ты выбираешь, в каком своём поступке можешь проявить это качество сегодня.

В главном меню нажми «Случайная карта» или выбери одну из трёх категорий. Прочитай практику и попробуй её в подходящий момент дня. Чтобы вернуться к ней позже, нажми «🃏 Активная карта».`;

const originalHelp = testHelp.replace(
  testOpennessLabel,
  originalOpennessLabel,
)
  .replace(testAwarenessLabel, originalAwarenessLabel)
  .replace(testEngagementLabel, originalEngagementLabel);

const originalRandomButton = "🎲 Случайная карта · 55";
const testRandomButton = "🎲 Случайная карта · 24";
const backButton = "🏠 Главное меню";

const originalKeyboard = [
  [{ text: originalRandomButton, callback_data: drawRandom }],
  [{ text: `${originalOpennessLabel} · 21`, callback_data: drawOpenness }],
  [{ text: `${originalAwarenessLabel} · 19`, callback_data: drawAwareness }],
  [{ text: `${originalEngagementLabel} · 15`, callback_data: drawEngagement }],
] satisfies InlineKeyboard;
const testKeyboard = [
  [{ text: testRandomButton, callback_data: drawRandom }],
  [{ text: `${testOpennessLabel} · 8`, callback_data: drawOpenness }],
  [{ text: `${testAwarenessLabel} · 8`, callback_data: drawAwareness }],
  [{ text: `${testEngagementLabel} · 8`, callback_data: drawEngagement }],
] satisfies InlineKeyboard;

const partialState = {
  remaining: { openness: 0, awareness: 5, engagement: 7 },
  isActiveCardAvailable: false,
  favoriteCount: 0,
};
const partialRandomRow = [{
  text: "🎲 Случайная карта · 12",
  callback_data: drawRandom,
}];
export const menuStockCases = {
  [originalDeckId]: {
    deckId: originalDeckId,
    screen: main,
    state: partialState,
    keyboard: [
      partialRandomRow,
      [{ text: `${originalOpennessLabel} · 0`, callback_data: drawOpenness }],
      [{ text: `${originalAwarenessLabel} · 5`, callback_data: drawAwareness }],
      [{
        text: `${originalEngagementLabel} · 7`,
        callback_data: drawEngagement,
      }],
    ],
  },
  [testDeckId]: {
    deckId: testDeckId,
    screen: main,
    state: partialState,
    keyboard: [
      partialRandomRow,
      [{ text: `${testOpennessLabel} · 0`, callback_data: drawOpenness }],
      [{ text: `${testAwarenessLabel} · 5`, callback_data: drawAwareness }],
      [{ text: `${testEngagementLabel} · 7`, callback_data: drawEngagement }],
    ],
  },
} as const;
const mainMenu = `${menuTitle}\nВыберите, как получить практику.`;
const helpKeyboard = [[
  {
    text: backButton,
    callback_data: back,
  } as const,
]] satisfies InlineKeyboard;
const originalMainMenu = {
  text: mainMenu,
  replyMarkup: { inline_keyboard: originalKeyboard },
};
const testMainMenu = {
  text: mainMenu,
  replyMarkup: { inline_keyboard: testKeyboard },
};
const originalOnboarding = {
  ...originalMainMenu,
  text: onboarding,
};
const testOnboarding = {
  ...testMainMenu,
  text: onboarding,
};
const bold = "bold";
const commonHelpEntities = [
  { type: bold, offset: 0, length: 13 },
  { type: bold, offset: 31, length: 39 },
] as const;
const originalHelpMenu = {
  text: originalHelp,
  replyMarkup: { inline_keyboard: helpKeyboard },
  entities: [
    ...commonHelpEntities,
    { type: bold, offset: 725, length: 10 },
    { type: bold, offset: 1018, length: 12 },
    { type: bold, offset: 1334, length: 13 },
  ] as const,
};
const testHelpMenu = {
  text: testHelp,
  replyMarkup: { inline_keyboard: helpKeyboard },
  entities: [
    ...commonHelpEntities,
    { type: bold, offset: 725, length: 11 },
    { type: bold, offset: 1019, length: 9 },
    { type: bold, offset: 1332, length: 7 },
  ] as const,
};

export const menuReplies = {
  mainMenu,
  originalMainMenu,
  testMainMenu,
  originalOnboarding,
  testOnboarding,
  testHelpMenu,
};

export const resetVersion = "a3f68445-d566-40be-80ab-891d712e80bd";
const resetCancel = "menu:reset:cancel";
const resetConfirm = "menu:reset:confirm";
export const resetCallbacks = {
  cancel: resetCancel,
  confirm: resetConfirm,
  legacyWithVersion: `${resetConfirm}:${resetVersion}`,
  withoutEntry: `${resetConfirm}:${testDeckId}`,
  versionedConfirm: `${resetConfirm}:${testDeckId}:${resetVersion}`,
  originalVersionedConfirm: `${resetConfirm}:${originalDeckId}:${resetVersion}`,
};
const resetPromptText =
  "Сбросить прогресс?\nВся колода снова будет доступна. Бот сбросит активную карту и очистит избранное.";
const resetCancelButton = { text: "↩️ Отмена", callback_data: resetCancel };
const resetConfirmLabel = "🗑️ Сбросить всё";
const resetDone = "Прогресс сброшен.";
const resetCancelled = "Сброс отменён";

export const resetReplies = {
  prompt: {
    text: resetPromptText,
    replyMarkup: {
      inline_keyboard: [[
        resetCancelButton,
        {
          text: resetConfirmLabel,
          callback_data: resetCallbacks.versionedConfirm,
        },
      ]],
    },
  },
  noEntryPrompt: {
    text: resetPromptText,
    replyMarkup: {
      inline_keyboard: [[
        resetCancelButton,
        { text: resetConfirmLabel, callback_data: resetCallbacks.withoutEntry },
      ]],
    },
  },
  cancelled: { ...testMainMenu, text: `${resetCancelled}\n\n${mainMenu}` },
  confirmed: { ...testOnboarding, text: `${resetDone}\n\n${onboarding}` },
  ownerConfirmed: {
    ...originalOnboarding,
    text: `${resetDone}\n\n${onboarding}`,
  },
};

export const resetPromptCases = ([testDeckId, originalDeckId] as const).flatMap(
  (
    deckId,
  ) => [
    { deckId, version: null },
    { deckId, version: resetVersion },
  ],
);

const introCases = [
  {
    deckId: originalDeckId,
    screen: intro,
    expected: originalOnboarding,
  },
  {
    deckId: testDeckId,
    screen: intro,
    expected: testOnboarding,
  },
] as const;

const mainCases = [
  {
    deckId: originalDeckId,
    screen: main,
    expected: originalMainMenu,
  },
  { deckId: testDeckId, screen: main, expected: testMainMenu },
] as const;

const helpCases = [
  {
    deckId: originalDeckId,
    screen: help,
    expected: originalHelpMenu,
  },
  { deckId: testDeckId, screen: help, expected: testHelpMenu },
] as const;

export const menuScenarioCases = [
  {
    title:
      "первый экран показывает общий онбординг с /help и четыре кнопки своей колоды",
    cases: introCases,
  },
  {
    title: "обычное меню показывает короткий текст и те же четыре кнопки",
    cases: mainCases,
  },
  {
    title: "справка показывает полный текст и кнопку возврата в меню",
    cases: helpCases,
  },
] as const;

type MenuCase = (typeof menuScenarioCases)[number]["cases"][number];
export const menuCases = menuScenarioCases.flatMap<MenuCase>(({ cases }) =>
  cases
);

export const drawCallbacks = [
  drawRandom,
  drawOpenness,
  drawAwareness,
  drawEngagement,
];

export const telegramLimits = {
  minTextLength: 1,
  maxTextLength: 4096,
  minCallbackBytes: 1,
  maxCallbackBytes: 64,
} as const;
