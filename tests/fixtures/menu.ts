const ownerId = 111222333;
const otherUserId = 444555666;
export const originalDeckId = "original";
export const testDeckId = "test";

export const deckCases = [
  { telegramUserId: ownerId, ownerId, expected: originalDeckId },
  { telegramUserId: otherUserId, ownerId, expected: testDeckId },
  { telegramUserId: ownerId, ownerId: undefined, expected: testDeckId },
] as const;

const intro = "intro";
const main = "main";
const help = "help";
export const drawRandom = "menu:draw:random";
const drawOpenness = "menu:draw:openness";
const drawAwareness = "menu:draw:awareness";
const drawEngagement = "menu:draw:engagement";
export const back = "menu:back";

const introTitle = "Что такое ACT";
const testOpennessLabel = "🟢 Любопытство";
const testAwarenessLabel = "🔵 Замечание";
const testEngagementLabel = "🟠 Участие";
const originalOpennessLabel = "🟡 Открытость";
const originalAwarenessLabel = "🔵 Осознанность";
const originalEngagementLabel = "🔴 Вовлечённость";

const testIntro = `${introTitle}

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

const originalIntro = testIntro.replace(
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
  [
    { text: `${originalOpennessLabel} · 21`, callback_data: drawOpenness },
    { text: `${originalAwarenessLabel} · 19`, callback_data: drawAwareness },
    { text: `${originalEngagementLabel} · 15`, callback_data: drawEngagement },
  ],
];
const testKeyboard = [
  [{ text: testRandomButton, callback_data: drawRandom }],
  [
    { text: `${testOpennessLabel} · 8`, callback_data: drawOpenness },
    { text: `${testAwarenessLabel} · 8`, callback_data: drawAwareness },
    { text: `${testEngagementLabel} · 8`, callback_data: drawEngagement },
  ],
];
const mainMenu = "Карты ACT\nВыберите, как получить практику.";
const helpKeyboard = [[{ text: backButton, callback_data: back }]];

export const menuReplies = {
  introTitle,
  mainMenu,
  testOpennessLabel,
  originalOpennessLabel,
  testRandomButton,
  originalRandomButton,
  backButton,
};

const introCases = [
  {
    deckId: originalDeckId,
    screen: intro,
    text: originalIntro,
    keyboard: originalKeyboard,
  },
  {
    deckId: testDeckId,
    screen: intro,
    text: testIntro,
    keyboard: testKeyboard,
  },
] as const;

const mainCases = [
  {
    deckId: originalDeckId,
    screen: main,
    text: mainMenu,
    keyboard: originalKeyboard,
  },
  { deckId: testDeckId, screen: main, text: mainMenu, keyboard: testKeyboard },
] as const;

const helpCases = [
  {
    deckId: originalDeckId,
    screen: help,
    text: originalIntro,
    keyboard: helpKeyboard,
  },
  { deckId: testDeckId, screen: help, text: testIntro, keyboard: helpKeyboard },
] as const;

export const menuScenarioCases = [
  {
    title: "первый экран показывает полный текст и четыре кнопки своей колоды",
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
