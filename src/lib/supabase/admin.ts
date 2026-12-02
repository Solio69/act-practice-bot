import { createClient } from "@supabase/supabase-js";

import {
  HEALTHCHECK_RPC,
  HEALTHCHECK_TIMEOUT_MS,
  SERVER_CLIENT_OPTIONS,
} from "./constants.ts";

export function createDatabaseHealthcheck(url: string, key: string) {
  const client = createClient(url, key, SERVER_CLIENT_OPTIONS);

  return async (): Promise<boolean> => {
    const { data, error } = await client.rpc(HEALTHCHECK_RPC)
      .abortSignal(AbortSignal.timeout(HEALTHCHECK_TIMEOUT_MS));
    return error === null && data === true;
  };
}
