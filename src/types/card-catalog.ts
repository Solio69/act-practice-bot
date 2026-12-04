import type { DeckId } from "./deck.ts";

export const CARD_CATEGORY = {
  OPENNESS: "openness",
  AWARENESS: "awareness",
  ENGAGEMENT: "engagement",
} as const;

export type CardCategory = typeof CARD_CATEGORY[keyof typeof CARD_CATEGORY];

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
}
