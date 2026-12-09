import { CARD_CATEGORY } from "../src/types/card-catalog.ts";
import { DECK_ID } from "../src/types/deck.ts";

const { ORIGINAL, TEST } = DECK_ID;
const { OPENNESS, AWARENESS, ENGAGEMENT } = CARD_CATEGORY;

export const VAULT_PROJECT_FOLDER = "ACT практики бот";
export const CANVAS_FILE_NODE = "file";
export const CANVAS_PATH_SEPARATOR = "/";
export const CARD_TITLE_SEPARATOR = " - ";
export const CARD_SOURCE_ID_PATTERN = /^([A-Z])([0-9]{2})$/u;
export const PNG_EXTENSION = ".png";
export const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10] as const;
export const PNG_CHUNK_FIELD_BYTES = 4;
export const PNG_CHUNK_OVERHEAD = 12;
export const PNG_HEADER_DATA_BYTES = 13;
export const PNG_HEADER_COLOR_TYPE_OFFSET = 9;
export const PNG_COLOR_TYPE_WITH_ALPHA: ReadonlySet<number> = new Set([4, 6]);
export const PNG_OPAQUE_ALPHA = { 8: 255, 16: 65535 } as const;
export const PNG_CHUNK_TYPE = {
  HEADER: "IHDR",
  IMAGE_DATA: "IDAT",
  ANIMATION_CONTROL: "acTL",
  END: "IEND",
} as const;
export const PARENT_PATH_SEGMENT = "..";
export const IMAGE_HASH_ALGORITHM = "sha256";
export const IMAGE_HASH_ENCODING = "hex";

export const CARD_SOURCES = {
  [ORIGINAL]: {
    canvas: "docs/Оригинальный набор.canvas",
    directory: "files/cards",
    nodePrefix: "act-card-",
    groups: [
      { letter: "Y", category: OPENNESS, count: 21, sourceTitlePrefix: null },
      { letter: "B", category: AWARENESS, count: 19, sourceTitlePrefix: null },
      { letter: "R", category: ENGAGEMENT, count: 15, sourceTitlePrefix: null },
    ],
  },
  [TEST]: {
    canvas: "docs/Тестовый набор.canvas",
    directory: "docs/test-cards",
    nodePrefix: "test-card-",
    groups: [
      {
        letter: "O",
        category: OPENNESS,
        count: 8,
        sourceTitlePrefix: "Открытость",
      },
      {
        letter: "M",
        category: AWARENESS,
        count: 8,
        sourceTitlePrefix: "Осознанность",
      },
      {
        letter: "V",
        category: ENGAGEMENT,
        count: 8,
        sourceTitlePrefix: "Вовлечённость",
      },
    ],
  },
} as const;

export const IMPORT_FAILURE_EXIT_CODE = 1;
export const IMPORT_DECK_OPTION = "--deck";
export const IMPORT_CARDS_COPY = {
  invalidPngStructure: "Неверная структура PNG карты.",
  usage:
    `Использование: npm run cards:import -- "путь к папке проекта ACT в Obsidian" [${IMPORT_DECK_OPTION} test|original]`,
  invalidProjectRoot: "Не удалось открыть папку проекта ACT в Obsidian.",
  invalidSourcePath: "Источник находится за пределами папки проекта ACT.",
  invalidCanvas: (deck: string) =>
    `Не удалось прочитать Canvas колоды ${deck}.`,
  invalidInventory: (deck: string) =>
    `PNG и ссылки Canvas колоды ${deck} не совпадают.`,
  invalidCard: (deck: string) =>
    `Некорректная или повторная запись карты в Canvas колоды ${deck}.`,
  invalidPng: (deck: string, id: string) =>
    `Не удалось прочитать PNG карты ${deck}/${id}.`,
  imageMismatch: (path: string) =>
    `Копия PNG в Storage отличается от исходника: ${path}.`,
  unexpectedFailure: "Импорт карт завершился с ошибкой.",
  completed: (original: number, test: number) =>
    `Импорт завершён. Оригинальная колода: ${original} карт. Тестовая колода: ${test} карт.`,
  completedDeck: (deck: string, count: number) =>
    `Импорт колоды ${deck} завершён. Загружено карт: ${count}.`,
} as const;
