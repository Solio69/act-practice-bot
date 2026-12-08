import type { SupabaseClient } from "@supabase/supabase-js";

import type { CardCategory } from "../../types/card-catalog.ts";
import type { DeckId } from "../../types/deck.ts";
import { isRecord } from "../validation.ts";
import {
  APPLY_DECK_ACTION_RPC,
  DECK_ACTION,
  SUPABASE_RPC_TIMEOUT_MS,
} from "./constants.ts";

type DeckAction = typeof DECK_ACTION[keyof typeof DECK_ACTION];

interface DeckActionParameters {
  userId: number;
  deckId: DeckId;
  updateId: number;
  action: DeckAction;
  category?: CardCategory | null;
  entryVersion?: string | null;
}

export async function applyDeckAction(
  client: SupabaseClient,
  { userId, deckId, updateId, action, category = null, entryVersion = null }:
    DeckActionParameters,
  errorMessage: string,
): Promise<{ result: unknown } | null> {
  const { data, error } = await client.rpc(APPLY_DECK_ACTION_RPC, {
    p_telegram_user_id: userId,
    p_deck_id: deckId,
    p_update_id: updateId,
    p_action: action,
    p_category: category,
    p_entry_version: entryVersion,
  }).abortSignal(AbortSignal.timeout(SUPABASE_RPC_TIMEOUT_MS));
  if (error !== null) throw new Error(errorMessage);
  if (data === null) return null;
  if (!isRecord(data)) throw new Error(errorMessage);
  const { result } = data;
  const isExpectedEnvelope = result !== undefined &&
    Object.keys(data).length === 1;
  if (!isExpectedEnvelope) throw new Error(errorMessage);
  return { result };
}
