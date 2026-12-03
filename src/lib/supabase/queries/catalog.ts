import { createClient } from "@supabase/supabase-js";

import type { CardCatalogEntry } from "../../../types/card-catalog.ts";
import { REJECT_REDIRECTS } from "../../http.ts";
import { SERVER_CLIENT_OPTIONS } from "../constants.ts";
import {
  CARD_CATALOG_TABLE,
  CARD_CATALOG_UNIQUE_KEY,
  CARD_PNG_CONTENT_TYPE,
  CARD_STORAGE_BUCKET,
  CATALOG_PUBLISH_COPY,
  CATALOG_REQUEST_TIMEOUT_MS,
  LOCAL_SUPABASE_HOST,
  LOCAL_SUPABASE_PROTOCOL,
  LOCAL_SUPABASE_ROOT_PATH,
} from "./catalog.constants.ts";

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

const fetchLocalCatalog: typeof fetch = (target, options) => {
  const timeout = AbortSignal.timeout(CATALOG_REQUEST_TIMEOUT_MS);
  const signal = options?.signal
    ? AbortSignal.any([options.signal, timeout])
    : timeout;
  return fetch(target, { ...options, signal, redirect: REJECT_REDIRECTS });
};

export function createCatalogPublisher(apiUrl: string, key: string) {
  const origin = getLocalCatalogApiOrigin(apiUrl);
  const client = createClient(origin, key, {
    ...SERVER_CLIENT_OPTIONS,
    global: { fetch: fetchLocalCatalog },
  });
  const { storage } = client;
  const files = storage.from(CARD_STORAGE_BUCKET);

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
      const { data, error } = await files.download(path);
      if (error || data === null) throw new Error(downloadFailed(path));
      return new Uint8Array(await data.arrayBuffer());
    },
    async upsert(entries: readonly CardCatalogEntry[]): Promise<void> {
      const { error } = await client.from(CARD_CATALOG_TABLE)
        .upsert([...entries], { onConflict: CARD_CATALOG_UNIQUE_KEY });
      if (error) throw new Error(publishFailed);
    },
  };
}
