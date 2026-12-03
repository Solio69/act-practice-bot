export const DECK_ID = { ORIGINAL: "original", TEST: "test" } as const;

export type DeckId = typeof DECK_ID[keyof typeof DECK_ID];
