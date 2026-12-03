import { createClient } from "@supabase/supabase-js";

import { isMenuEntryVersion } from "../../services/menu.ts";
import type { DeckId } from "../../types/deck.ts";
import { isRecord } from "../validation.ts";
import {
  MENU_ENTRIES_COLUMN,
  MENU_ENTRIES_TABLE,
  MENU_START_REGISTRATION_FAILED,
  MENU_START_RESET_FAILED,
  MENU_START_VERSION_READ_FAILED,
  MENU_STATE_TIMEOUT_MS,
  REGISTER_MENU_START_RPC,
  RESET_MENU_START_RPC,
  SERVER_CLIENT_OPTIONS,
} from "./constants.ts";

const {
  userId: userIdColumn,
  deckId: deckIdColumn,
  entryVersion: entryVersionColumn,
} = MENU_ENTRIES_COLUMN;

function readBooleanRpcResult(
  data: unknown,
  error: unknown,
  failureMessage: string,
): boolean {
  const isValidRpcResult = error === null && typeof data === "boolean";
  if (!isValidRpcResult) throw new Error(failureMessage);
  return data;
}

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
      return readBooleanRpcResult(data, error, MENU_START_REGISTRATION_FAILED);
    },
    async readStartVersion(
      telegramUserId: number,
      deckId: DeckId,
    ): Promise<string | null> {
      const { data, error } = await client.from(MENU_ENTRIES_TABLE)
        .select(entryVersionColumn)
        .eq(userIdColumn, telegramUserId)
        .eq(deckIdColumn, deckId)
        .abortSignal(AbortSignal.timeout(MENU_STATE_TIMEOUT_MS))
        .maybeSingle();
      if (error !== null) throw new Error(MENU_START_VERSION_READ_FAILED);
      if (data === null) return null;
      if (!isRecord(data)) throw new Error(MENU_START_VERSION_READ_FAILED);
      const { [entryVersionColumn]: entryVersion } = data;
      const isValidVersion = isMenuEntryVersion(entryVersion);
      if (!isValidVersion) throw new Error(MENU_START_VERSION_READ_FAILED);
      return entryVersion;
    },
    async resetStart(
      telegramUserId: number,
      deckId: DeckId,
      entryVersion: string,
    ): Promise<boolean> {
      const { data, error } = await client.rpc(RESET_MENU_START_RPC, {
        p_telegram_user_id: telegramUserId,
        p_deck_id: deckId,
        p_entry_version: entryVersion,
      }).abortSignal(AbortSignal.timeout(MENU_STATE_TIMEOUT_MS));
      return readBooleanRpcResult(data, error, MENU_START_RESET_FAILED);
    },
  };
}
