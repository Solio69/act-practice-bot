import { createClient } from "@supabase/supabase-js";

import type { DeckId } from "../../types/deck.ts";
import {
  MENU_START_REGISTRATION_FAILED,
  MENU_STATE_TIMEOUT_MS,
  REGISTER_MENU_START_RPC,
  SERVER_CLIENT_OPTIONS,
} from "./constants.ts";

export function createMenuState(url: string, key: string) {
  const client = createClient(url, key, SERVER_CLIENT_OPTIONS);

  return {
    async registerStart(
      telegramUserId: number,
      deckId: DeckId,
      updateId: number,
    ): Promise<boolean> {
      const { data, error } = await client.rpc(REGISTER_MENU_START_RPC, {
        p_telegram_user_id: telegramUserId,
        p_deck_id: deckId,
        p_update_id: updateId,
      }).abortSignal(AbortSignal.timeout(MENU_STATE_TIMEOUT_MS));
      const isValidRpcResult = error === null && typeof data === "boolean";
      if (!isValidRpcResult) throw new Error(MENU_START_REGISTRATION_FAILED);
      return data;
    },
  };
}
