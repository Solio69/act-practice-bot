import { isString } from "../lib/validation.ts";
import { CATALOG_CARD_ID_PATTERN } from "./card-catalog.constants.ts";
import type { DeckId } from "./deck.ts";

export const CARD_CATEGORY = {
  OPENNESS: "openness",
  AWARENESS: "awareness",
  ENGAGEMENT: "engagement",
} as const;

export type CardCategory = typeof CARD_CATEGORY[keyof typeof CARD_CATEGORY];
const categories: ReadonlySet<string> = new Set(Object.values(CARD_CATEGORY));

export const isCardCategory = (value: unknown): value is CardCategory =>
  isString(value) && categories.has(value);
export const isCatalogCardId = (value: unknown): value is string =>
  isString(value) && CATALOG_CARD_ID_PATTERN.test(value);

export interface CardCatalogEntry {
  deck_id: DeckId;
  id: string;
  title: string;
  category: CardCategory;
  storage_path: string;
}

export type IssuedCard = Pick<
  CardCatalogEntry,
  "deck_id" | "id" | "category" | "storage_path"
>;

export interface CardDrawResult {
  card: IssuedCard | null;
  exhaustedCategory: CardCategory | null;
}

export interface ActiveCardReadResult {
  card: IssuedCard | null;
  resetVersion: string | null;
}

export type CardRemaining = Readonly<Record<CardCategory, number>>;

export interface CardMenuState {
  remaining: CardRemaining;
  isActiveCardAvailable: boolean;
  favoriteCount: number;
}
