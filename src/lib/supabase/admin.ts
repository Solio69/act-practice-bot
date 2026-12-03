import { createClient } from "@supabase/supabase-js";

import type { DeckId } from "../../types/deck.ts";
import {
  MENU_START_REGISTRATION_FAILED,
  REGISTER_MENU_START_RPC,
  REGISTER_MENU_START_TIMEOUT_MS,
  SERVER_CLIENT_OPTIONS,
} from "./constants.ts";

export function createMenuStartRegistration(url: string, key: string) {
  const client = createClient(url, key, SERVER_CLIENT_OPTIONS);

  return async (
    telegramUserId: number,
    deckId: DeckId,
    updateId: number,
  ): Promise<boolean> => {
    const { data, error } = await client.rpc(REGISTER_MENU_START_RPC, {
      p_telegram_user_id: telegramUserId,
      p_deck_id: deckId,
      p_update_id: updateId,
    }).abortSignal(AbortSignal.timeout(REGISTER_MENU_START_TIMEOUT_MS));
    const isValidRpcResult = error === null && typeof data === "boolean";
    if (!isValidRpcResult) throw new Error(MENU_START_REGISTRATION_FAILED);
    return data;
  };
}
