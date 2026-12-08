import { HELP_COMMAND } from "../telegram/protocol.ts";
import { CARD_CATEGORY, type CardCategory } from "../types/card-catalog.ts";
import { DECK_ID } from "../types/deck.ts";

export const MENU_SCREEN = {
  INTRO: "intro",
  MAIN: "main",
  HELP: "help",
} as const;

export const MENU_CALLBACK = {
  BACK: "menu:back",
  ACTIVE_CARD: "menu:active-card",
  FAVORITES: "menu:favorites",
  RESET_CANCEL: "menu:reset:cancel",
  RESET_CONFIRM: "menu:reset:confirm",
  DRAW_RANDOM: "menu:draw:random",
  DRAW_FAVORITE: "menu:draw:favorite",
  DRAW_OPENNESS: "menu:draw:openness",
  DRAW_AWARENESS: "menu:draw:awareness",
  DRAW_ENGAGEMENT: "menu:draw:engagement",
} as const;

const { ORIGINAL, TEST } = DECK_ID;
const { OPENNESS, AWARENESS, ENGAGEMENT } = CARD_CATEGORY;
const { RESET_CONFIRM } = MENU_CALLBACK;
const { DRAW_RANDOM, DRAW_OPENNESS, DRAW_AWARENESS, DRAW_ENGAGEMENT } =
  MENU_CALLBACK;
export const MENU_CALLBACK_SEPARATOR = ":";
export const MENU_RESET_CONFIRM_PREFIX =
  `${RESET_CONFIRM}${MENU_CALLBACK_SEPARATOR}` as const;
export const LEGACY_RESET_CONFIRM_ACTION = {
  type: RESET_CONFIRM,
  deckId: null,
  entryVersion: null,
} as const;
export const MENU_RESTART_CATEGORY_PREFIX = "menu:restart:";
export const MENU_RESTART_CATEGORY_ACTIONS: ReadonlyMap<string, CardCategory> =
  new Map(
    Object.values(CARD_CATEGORY).map((category) => [
      `${MENU_RESTART_CATEGORY_PREFIX}${category}`,
      category,
    ]),
  );
export const MENU_ENTRY_VERSION_PATTERN =
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;

export const MENU_LAYOUT = {
  lineBreak: "\n",
  paragraphBreak: "\n\n",
  countSeparator: " · ",
  questionSeparator: ": ",
  categoryLabelSeparator: " ",
} as const;

const { lineBreak } = MENU_LAYOUT;
const menuTitle = "Карты ACT";
const activeCard = "🃏 Активная карта";

export const MENU_CARD_COUNT_RULES = new Intl.PluralRules("ru");
export const MENU_CARD_COUNT_FORMS = new Map<Intl.LDMLPluralRule, string>([
  ["one", "карта"],
  ["few", "карты"],
]);

export const MENU_COPY = {
  intro: [
    menuTitle,
    "Это колода практик терапии принятия и ответственности. Карты помогают замечать свои мысли и чувства и выбирать, как действовать с учётом того, что тебе важно.",
    "В главном меню выбери случайную карту или одну из трёх категорий.",
    `Подробную информацию об ACT и картах покажет команда ${HELP_COMMAND}.`,
  ],
  main: `${menuTitle}${lineBreak}Выберите, как получить практику.`,
  resetPrompt:
    `Сбросить прогресс?${lineBreak}Вся колода снова будет доступна. Бот сбросит активную карту и очистит избранное.`,
  resetCancel: "↩️ Отмена",
  resetConfirm: "🗑️ Сбросить всё",
  resetCancelled: "Сброс отменён",
  resetConfirmed: "Прогресс сброшен.",
  randomCard: "🎲 Случайная карта",
  randomFavorite: "🔀 Случайная из избранного",
  activeCard,
  restartCategory: "🔄 Начать категорию заново",
  categoryExhausted: (name: string) =>
    `Все карты категории «${name}» получены.`,
  categoryRestarted: (name: string) => `Категория «${name}» начата заново.`,
  categoryStockRestored: (count: number, word: string) =>
    `В ней снова ${count} ${word}.`,
  cardCountDefaultForm: "карт",
  returnToMain: "🏠 Главное меню",
  unknownCategory: "Категория карты отсутствует в настройках меню.",
  aboutActTitle: "Что такое ACT",
  aboutActNamePrefix: "Полное название ",
  aboutActFullName: "ACT (Acceptance and Commitment Therapy)",
  aboutActNameSuffix:
    " переводится как «терапия принятия и ответственности». В этом подходе учатся замечать свои мысли и чувства и выбирать, как поступить, даже когда внутри много сомнений или тревоги. Эту способность называют психологической гибкостью.",
  aboutActIntroduction: [
    "Принятие начинается с вопроса «Что я сейчас чувствую?». Иногда уже в ответе слышна привычная оценка вроде «стыдно злиться» или «глупо бояться». В ACT учатся узнавать такие суждения и давать себе время понять само переживание. Затем можно спросить «Что для меня важно в этой ситуации?». Ответ помогает выбрать следующий шаг, даже если чувство всё ещё с тобой.",
    "В колоде три группы практик. У каждой группы свой вопрос.",
  ],
  aboutActClosing:
    `В главном меню нажми «Случайная карта» или выбери одну из трёх категорий. Прочитай практику и попробуй её в подходящий момент дня. Чтобы вернуться к ней позже, нажми «${activeCard}».`,
} as const;

const awarenessCircle = "🔵";

export const MENU_CATEGORIES = [
  {
    category: OPENNESS,
    callback: DRAW_OPENNESS,
    question: "«Как я отношусь к себе, когда мне трудно?»",
    description:
      "Карты предлагают с теплом и любопытством исследовать свой опыт. В этих практиках ты подбираешь слова для чувств, замечаешь, какие из них тебе трудно принять, и ищешь способ поддержать себя в моменты, когда привычнее себя критиковать.",
    decks: {
      [ORIGINAL]: { circle: "🟡", name: "Открытость", count: 21 },
      [TEST]: { circle: "🟢", name: "Любопытство", count: 8 },
    },
  },
  {
    category: AWARENESS,
    callback: DRAW_AWARENESS,
    question: "«Что я обычно делаю в такие моменты?»",
    description:
      "Карты этой группы помогают замечать то, что повторяется. Ты наблюдаешь, какие мысли возвращаются, как ты обычно отвечаешь на раздражение или тревогу и в какой момент действуешь уже по привычке. Так становится легче распознать знакомую реакцию в следующий раз.",
    decks: {
      [ORIGINAL]: { circle: awarenessCircle, name: "Осознанность", count: 19 },
      [TEST]: { circle: awarenessCircle, name: "Замечание", count: 8 },
    },
  },
  {
    category: ENGAGEMENT,
    callback: DRAW_ENGAGEMENT,
    question: "«Что мне важно и как это проявляется в моих поступках?»",
    description:
      "В этой части колоды собраны вопросы для размышления и мысленные эксперименты. Можно вспомнить человека, которым ты восхищаешься, и понять, какое его качество тебе особенно близко. Дальше ты выбираешь, в каком своём поступке можешь проявить это качество сегодня.",
    decks: {
      [ORIGINAL]: { circle: "🔴", name: "Вовлечённость", count: 15 },
      [TEST]: { circle: "🟠", name: "Участие", count: 8 },
    },
  },
] as const;

export const MENU_CATEGORIES_BY_ID: ReadonlyMap<
  CardCategory,
  (typeof MENU_CATEGORIES)[number]
> = new Map(MENU_CATEGORIES.map((entry) => [entry.category, entry]));

export const MENU_DRAW_ACTIONS: ReadonlyMap<string, CardCategory | null> =
  new Map<string, CardCategory | null>([
    [DRAW_RANDOM, null],
    ...MENU_CATEGORIES.map(({ callback, category }) =>
      [callback, category] as const
    ),
  ]);
