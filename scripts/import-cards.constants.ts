import { CARD_CATEGORY } from "../src/types/card-catalog.ts";
import { DECK_ID } from "../src/types/deck.ts";

const { ORIGINAL, TEST } = DECK_ID;
const { OPENNESS, AWARENESS, ENGAGEMENT } = CARD_CATEGORY;

export const VAULT_PROJECT_FOLDER = "ACT практики бот";
export const CANVAS_FILE_NODE = "file";
export const CANVAS_PATH_SEPARATOR = "/";
export const CARD_TITLE_SEPARATOR = " - ";
export const CARD_ID_DIGITS = 2;
export const CARD_ID_PADDING = "0";
export const PNG_EXTENSION = ".png";
export const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10] as const;
export const PNG_CHUNK_FIELD_BYTES = 4;
export const PNG_CHUNK_OVERHEAD = 12;
export const PNG_HEADER_DATA_BYTES = 13;
export const PNG_CHUNK_TYPE = {
  HEADER: "IHDR",
  IMAGE_DATA: "IDAT",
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

export const SUPABASE_STATUS_ARGS = ["status", "--output", "json"];
export const SUPABASE_STATUS_TIMEOUT_MS = 15_000;
export const STDIO_PIPED = "piped";
export const STDIO_NULL = "null";
export const WINDOWS_DENO_OS = "windows";
export const IMPORT_FAILURE_EXIT_CODE = 1;
export const IMPORT_CARDS_COPY = {
  usage:
    'Использование: npm run cards:import -- "путь к папке проекта ACT в Obsidian"',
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
  invalidLocalStatus:
    "Не удалось получить параметры локального Supabase. Проверь, что он запущен.",
  unexpectedFailure: "Импорт карт завершился с ошибкой.",
  completed: (original: number, test: number) =>
    `Импорт завершён. Оригинальная колода: ${original} карт. Тестовая колода: ${test} карт.`,
} as const;
