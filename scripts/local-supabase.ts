import { resolve } from "node:path";

import {
  LOCAL_CATALOG_READ_FAILED,
  LOCAL_SUPABASE_HOST,
} from "../src/lib/supabase/queries/catalog.constants.ts";
import { hasCatalogEntries } from "../src/lib/supabase/queries/catalog.ts";
import { isRecord, isString } from "../src/lib/validation.ts";
import {
  PROJECT_DIR,
  SUPABASE_BIN_DIRECTORY,
  SUPABASE_BINARY,
  WINDOWS_SUPABASE_BINARY,
} from "./dev-telegram.constants.ts";
import {
  INVALID_LOCAL_SUPABASE_STATUS,
  LOCAL_SUPABASE_STATUS_FIELDS,
  NO_PROXY_ENV,
  SUPABASE_STATUS_ARGS,
  SUPABASE_STATUS_ENV,
  SUPABASE_STATUS_STDIO,
  SUPABASE_STATUS_TIMEOUT_MS,
  WINDOWS_DENO_OS,
} from "./local-supabase.constants.ts";

const { API_URL, SERVICE_ROLE_KEY } = LOCAL_SUPABASE_STATUS_FIELDS;

export function resolveLocalSupabaseBinary(): string {
  const { os } = Deno.build;
  const binary = os === WINDOWS_DENO_OS
    ? WINDOWS_SUPABASE_BINARY
    : SUPABASE_BINARY;
  return resolve(SUPABASE_BIN_DIRECTORY, binary);
}

async function readLocalSupabaseStatus(signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(SUPABASE_STATUS_TIMEOUT_MS);
  const statusSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  try {
    statusSignal.throwIfAborted();
    const command = new Deno.Command(resolveLocalSupabaseBinary(), {
      args: SUPABASE_STATUS_ARGS,
      cwd: PROJECT_DIR,
      env: SUPABASE_STATUS_ENV,
      ...SUPABASE_STATUS_STDIO,
      signal: statusSignal,
    });
    const { success, stdout } = await command.output();
    if (!success) throw new Error(INVALID_LOCAL_SUPABASE_STATUS);
    const status: unknown = JSON.parse(new TextDecoder().decode(stdout));
    if (!isRecord(status)) throw new Error(INVALID_LOCAL_SUPABASE_STATUS);
    const { [API_URL]: apiUrl, [SERVICE_ROLE_KEY]: key } = status;
    const isValidStatus = isString(apiUrl) && isString(key) && key.length > 0;
    if (!isValidStatus) throw new Error(INVALID_LOCAL_SUPABASE_STATUS);
    return { apiUrl, key };
  } catch {
    throw new Error(INVALID_LOCAL_SUPABASE_STATUS);
  }
}

interface LocalSupabaseConnection {
  apiUrl: string;
  key: string;
  request: typeof fetch;
}

function createLoopbackHttpClient(): Deno.HttpClient {
  const previousNoProxy = Deno.env.get(NO_PROXY_ENV);
  Deno.env.set(NO_PROXY_ENV, LOCAL_SUPABASE_HOST);

  try {
    return Deno.createHttpClient({ localAddress: LOCAL_SUPABASE_HOST });
  } finally {
    if (previousNoProxy === undefined) Deno.env.delete(NO_PROXY_ENV);
    else Deno.env.set(NO_PROXY_ENV, previousNoProxy);
  }
}

export function createLoopbackTransport() {
  const client = createLoopbackHttpClient();
  const request: typeof fetch = (target, options) => {
    const localOptions = { ...options, client };
    return fetch(target, localOptions);
  };

  return { request, close: () => client.close() };
}

export async function withLocalSupabase<T>(
  execute: (connection: LocalSupabaseConnection) => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  const { apiUrl, key } = await readLocalSupabaseStatus(signal);
  const { request, close } = createLoopbackTransport();
  try {
    return await execute({ apiUrl, key, request });
  } finally {
    close();
  }
}

export async function hasLocalCards(signal: AbortSignal): Promise<boolean> {
  try {
    return await withLocalSupabase(
      ({ apiUrl, key, request }) =>
        hasCatalogEntries(apiUrl, key, signal, request),
      signal,
    );
  } catch {
    throw new Error(LOCAL_CATALOG_READ_FAILED);
  }
}
