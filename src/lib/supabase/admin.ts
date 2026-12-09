import { createClient } from "@supabase/supabase-js";

import type { DeckId } from "../../types/deck.ts";
import { isBoolean } from "../validation.ts";
import {
  DECK_ACCESS_READ_FAILED,
  DECK_ACTION,
  ENSURE_USER_DECK_ACCESS_RPC,
  MENU_START_REGISTRATION_FAILED,
  SERVER_CLIENT_OPTIONS,
  SUPABASE_RPC_TIMEOUT_MS,
} from "./constants.ts";
import { applyDeckAction } from "./deck-access.ts";

const { START } = DECK_ACTION;

function readBoolean(data: unknown, errorMessage: string): boolean {
  if (!isBoolean(data)) throw new Error(errorMessage);
  return data;
}

export function createMenuState(url: string, key: string) {
  const client = createClient(url, key, SERVER_CLIENT_OPTIONS);

  return {
    async ensureUserDeckAccess(userId: number): Promise<boolean> {
      const { data, error } = await client.rpc(ENSURE_USER_DECK_ACCESS_RPC, {
        p_telegram_user_id: userId,
      }).abortSignal(AbortSignal.timeout(SUPABASE_RPC_TIMEOUT_MS));
      if (error !== null) throw new Error(DECK_ACCESS_READ_FAILED);
      return readBoolean(data, DECK_ACCESS_READ_FAILED);
    },
    async registerStart(
      userId: number,
      deckId: DeckId,
      updateId: number,
    ): Promise<boolean | null> {
      const outcome = await applyDeckAction(
        client,
        { userId, deckId, updateId, action: START },
        MENU_START_REGISTRATION_FAILED,
      );
      if (outcome === null) return null;
      const { result } = outcome;
      return readBoolean(result, MENU_START_REGISTRATION_FAILED);
    },
  };
}
