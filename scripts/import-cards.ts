import { resolve } from "node:path";

import { createCatalogPublisher } from "../src/lib/supabase/queries/catalog.ts";
import { isRecord, isString } from "../src/lib/validation.ts";
import { DECK_ID } from "../src/types/deck.ts";
import { publishCardCatalog, readCardCatalog } from "./card-catalog.ts";
import { createCardSourceFiles } from "./card-source-files.ts";
import {
  SUPABASE_BIN_DIRECTORY,
  SUPABASE_BINARY,
  WINDOWS_SUPABASE_BINARY,
} from "./dev-telegram.constants.ts";
import {
  IMPORT_CARDS_COPY,
  IMPORT_FAILURE_EXIT_CODE,
  STDIO_NULL,
  STDIO_PIPED,
  SUPABASE_STATUS_ARGS,
  SUPABASE_STATUS_TIMEOUT_MS,
  WINDOWS_DENO_OS,
} from "./import-cards.constants.ts";

const { ORIGINAL, TEST } = DECK_ID;
const { completed, invalidLocalStatus, unexpectedFailure, usage } =
  IMPORT_CARDS_COPY;

async function readLocalSupabaseStatus() {
  const { os } = Deno.build;
  const binary = os === WINDOWS_DENO_OS
    ? WINDOWS_SUPABASE_BINARY
    : SUPABASE_BINARY;
  const command = new Deno.Command(resolve(SUPABASE_BIN_DIRECTORY, binary), {
    args: SUPABASE_STATUS_ARGS,
    stdout: STDIO_PIPED,
    stderr: STDIO_NULL,
    signal: AbortSignal.timeout(SUPABASE_STATUS_TIMEOUT_MS),
  });
  try {
    const { success, stdout } = await command.output();
    if (!success) throw new Error(invalidLocalStatus);
    const status: unknown = JSON.parse(new TextDecoder().decode(stdout));
    if (!isRecord(status)) throw new Error(invalidLocalStatus);
    const { API_URL: apiUrl, SERVICE_ROLE_KEY: key } = status;
    const isValidStatus = isString(apiUrl) && isString(key) && key.length > 0;
    if (!isValidStatus) throw new Error(invalidLocalStatus);
    return { apiUrl, key };
  } catch {
    throw new Error(invalidLocalStatus);
  }
}

async function main(): Promise<void> {
  const [projectRoot, extraArgument] = Deno.args;
  if (!projectRoot || extraArgument !== undefined) throw new Error(usage);

  const files = await createCardSourceFiles(projectRoot);
  const cards = await readCardCatalog(projectRoot, files);
  const { apiUrl, key } = await readLocalSupabaseStatus();
  await publishCardCatalog(cards, createCatalogPublisher(apiUrl, key));
  const originalCount =
    cards.filter(({ entry }) => entry.deck_id === ORIGINAL).length;
  const testCount = cards.filter(({ entry }) => entry.deck_id === TEST).length;
  console.log(completed(originalCount, testCount));
}

function reportImportFailure(error: unknown): void {
  console.error(error instanceof Error ? error.message : unexpectedFailure);
  Deno.exitCode = IMPORT_FAILURE_EXIT_CODE;
}

if (import.meta.main) await main().catch(reportImportFailure);
