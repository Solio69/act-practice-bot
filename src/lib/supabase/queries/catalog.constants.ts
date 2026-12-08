export const CARD_CATALOG_TABLE = "act_cards";
export const CARD_CATALOG_ID_COLUMN = "id";
export const CATALOG_CARD_IMAGE_PATTERN = /^[0-9a-f]{64}\.png$/u;
export const CARD_CATALOG_PROBE_LIMIT = 1;
export const CARD_CATALOG_UNIQUE_KEY = "deck_id,id";
export const CARD_STORAGE_BUCKET = "act-cards";
export const CARD_PNG_CONTENT_TYPE = "image/png";
export const CATALOG_REQUEST_TIMEOUT_MS = 15_000;
export const LOCAL_SUPABASE_HOST = "127.0.0.1";
export const LOCAL_SUPABASE_PROTOCOL = "http:";
export const LOCAL_SUPABASE_ROOT_PATH = "/";
export const LOCAL_CATALOG_READ_FAILED =
  "Не удалось прочитать локальный каталог карт.";

export const CATALOG_PUBLISH_COPY = {
  invalidLocalUrl:
    `Для импорта нужен локальный Supabase на ${LOCAL_SUPABASE_HOST}.`,
  privateBucketRequired:
    `Для импорта нужен закрытый бакет ${CARD_STORAGE_BUCKET}. Проверь конфигурацию локального Supabase.`,
  uploadFailed: (path: string) => `Не удалось загрузить PNG ${path}.`,
  downloadFailed: (path: string) => `Не удалось прочитать копию PNG ${path}.`,
  publishFailed:
    "Не удалось записать каталог. Проверь, что локальная миграция применена.",
} as const;
