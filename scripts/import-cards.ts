import { createCatalogPublisher } from "../src/lib/supabase/queries/catalog.ts";
import { DECK_ID } from "../src/types/deck.ts";
import { publishCardCatalog, readCardCatalog } from "./card-catalog.ts";
import { createCardSourceFiles } from "./card-source-files.ts";
import {
  IMPORT_CARDS_COPY,
  IMPORT_FAILURE_EXIT_CODE,
} from "./import-cards.constants.ts";
import { withLocalSupabase } from "./local-supabase.ts";

const { ORIGINAL, TEST } = DECK_ID;
const { completed, unexpectedFailure, usage } = IMPORT_CARDS_COPY;

async function main(): Promise<void> {
  const [projectRoot, extraArgument] = Deno.args;
  if (!projectRoot || extraArgument !== undefined) throw new Error(usage);

  const files = await createCardSourceFiles(projectRoot);
  const cards = await readCardCatalog(projectRoot, files);
  await withLocalSupabase(({ apiUrl, key, request }) =>
    publishCardCatalog(cards, createCatalogPublisher(apiUrl, key, request))
  );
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
