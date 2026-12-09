import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import {
  type CardCatalogEntry,
  isCatalogCardId,
} from "../../../types/card-catalog.ts";
import type { DeckId } from "../../../types/deck.ts";
import { REJECT_REDIRECTS } from "../../http.ts";
import { isRecord, isString } from "../../validation.ts";
import { SERVER_CLIENT_OPTIONS } from "../constants.ts";
import {
  CARD_CATALOG_ID_COLUMN,
  CARD_CATALOG_PROBE_LIMIT,
  CARD_CATALOG_TABLE,
  CARD_CATALOG_UNIQUE_KEY,
  CARD_PNG_CONTENT_TYPE,
  CARD_STORAGE_BUCKET,
  CATALOG_CARD_IMAGE_PATTERN,
  CATALOG_PUBLISH_COPY,
  CATALOG_REQUEST_TIMEOUT_MS,
  LOCAL_CATALOG_READ_FAILED,
  LOCAL_SUPABASE_HOST,
  LOCAL_SUPABASE_PROTOCOL,
  LOCAL_SUPABASE_ROOT_PATH,
} from "./catalog.constants.ts";

export function isCatalogImagePath(
  value: unknown,
  deckId: DeckId,
  cardId: string,
): value is string {
  const prefix = `${deckId}/${cardId}/`;
  const { length: prefixLength } = prefix;
  const isExpectedPrefix = isString(value) && value.startsWith(prefix);
  return isExpectedPrefix &&
    CATALOG_CARD_IMAGE_PATTERN.test(value.slice(prefixLength));
}

const {
  privateBucketRequired,
  uploadFailed,
  downloadFailed,
  publishFailed,
  invalidLocalUrl,
} = CATALOG_PUBLISH_COPY;

export function getLocalCatalogApiOrigin(apiUrl: string): string {
  const url = URL.parse(apiUrl);
  if (!url) throw new Error(invalidLocalUrl);

  const {
    origin,
    protocol,
    hostname,
    username,
    password,
    pathname,
    search,
    hash,
  } = url;
  const isLoopback = protocol === LOCAL_SUPABASE_PROTOCOL &&
    hostname === LOCAL_SUPABASE_HOST;
  const isPlainOrigin = pathname === LOCAL_SUPABASE_ROOT_PATH && !search &&
    !hash &&
    !username && !password;
  if (!isLoopback || !isPlainOrigin) throw new Error(invalidLocalUrl);
  return origin;
}

export function createCardCatalogClient(
  apiUrl: string,
  key: string,
  request?: typeof fetch,
) {
  const fetchCatalog: typeof fetch = (target, options) => {
    const sendRequest = request ?? fetch;
    const timeout = AbortSignal.timeout(CATALOG_REQUEST_TIMEOUT_MS);
    const signal = options?.signal
      ? AbortSignal.any([options.signal, timeout])
      : timeout;
    return sendRequest(target, {
      ...options,
      signal,
      redirect: REJECT_REDIRECTS,
    });
  };
  return createClient(apiUrl, key, {
    ...SERVER_CLIENT_OPTIONS,
    global: { fetch: fetchCatalog },
  });
}

export async function hasCatalogEntries(
  apiUrl: string,
  key: string,
  signal: AbortSignal,
  request: typeof fetch,
): Promise<boolean> {
  const origin = getLocalCatalogApiOrigin(apiUrl);
  const client = createCardCatalogClient(origin, key, request);
  const { data, error } = await client.from(CARD_CATALOG_TABLE)
    .select(CARD_CATALOG_ID_COLUMN)
    .limit(CARD_CATALOG_PROBE_LIMIT)
    .abortSignal(signal);
  const isExpectedResult = Array.isArray(data) &&
    data.length <= CARD_CATALOG_PROBE_LIMIT &&
    data.every((item) => isRecord(item) && isCatalogCardId(item.id));
  if (error || !isExpectedResult) throw new Error(LOCAL_CATALOG_READ_FAILED);
  return data.length > 0;
}

export function createCardImageReader(storage: SupabaseClient["storage"]) {
  const files = storage.from(CARD_STORAGE_BUCKET);
  return async (path: string): Promise<Blob> => {
    const { data, error } = await files.download(path);
    if (error || data === null) throw new Error(downloadFailed(path));
    return data;
  };
}

export function createCatalogPublisher(
  apiUrl: string,
  key: string,
  request: typeof fetch,
) {
  const origin = getLocalCatalogApiOrigin(apiUrl);
  const client = createCardCatalogClient(origin, key, request);
  const { storage } = client;
  const files = storage.from(CARD_STORAGE_BUCKET);
  const readCardImage = createCardImageReader(storage);

  return {
    async assertPrivateBucket(): Promise<void> {
      const { data, error } = await storage.getBucket(CARD_STORAGE_BUCKET);
      const isPrivateBucket = !error && data?.public === false;
      if (!isPrivateBucket) throw new Error(privateBucketRequired);
    },
    async upload(path: string, png: Uint8Array<ArrayBuffer>): Promise<void> {
      const { error } = await files.upload(path, png, {
        contentType: CARD_PNG_CONTENT_TYPE,
        upsert: true,
      });
      if (error) throw new Error(uploadFailed(path));
    },
    async download(path: string): Promise<Uint8Array<ArrayBuffer>> {
      const photo = await readCardImage(path);
      return new Uint8Array(await photo.arrayBuffer());
    },
    async upsert(entries: readonly CardCatalogEntry[]): Promise<void> {
      const { error } = await client.from(CARD_CATALOG_TABLE)
        .upsert([...entries], { onConflict: CARD_CATALOG_UNIQUE_KEY });
      if (error) throw new Error(publishFailed);
    },
  };
}
