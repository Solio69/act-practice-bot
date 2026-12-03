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
