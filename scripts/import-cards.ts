import { createCatalogPublisher } from "../src/lib/supabase/queries/catalog.ts";
import { DECK_ID, type DeckId } from "../src/types/deck.ts";
import { publishCardCatalog, readCardCatalog } from "./card-catalog.ts";
import { createCardSourceFiles } from "./card-source-files.ts";
import {
  IMPORT_CARDS_COPY,
  IMPORT_DECK_OPTION,
  IMPORT_FAILURE_EXIT_CODE,
} from "./import-cards.constants.ts";
import { withLocalSupabase } from "./local-supabase.ts";

const { ORIGINAL, TEST } = DECK_ID;
const { completed, completedDeck, unexpectedFailure, usage } =
  IMPORT_CARDS_COPY;

export function readCardImportArgs(
  [projectRoot, option, deckId, extraArgument]: readonly string[],
): { projectRoot: string; deckId?: DeckId } {
  if (!projectRoot) throw new Error(usage);
  if (option === undefined) return { projectRoot };
  const isKnownDeck = deckId === ORIGINAL || deckId === TEST;
  const isValidSelection = option === IMPORT_DECK_OPTION && isKnownDeck &&
    extraArgument === undefined;
  if (!isValidSelection) throw new Error(usage);
  return { projectRoot, deckId };
}

async function main(): Promise<void> {
  const { projectRoot, deckId } = readCardImportArgs(Deno.args);
  const files = await createCardSourceFiles(projectRoot);
  const cards = await readCardCatalog(projectRoot, files, deckId);
  await withLocalSupabase(({ apiUrl, key, request }) =>
    publishCardCatalog(cards, createCatalogPublisher(apiUrl, key, request))
  );
  if (deckId !== undefined) {
    console.log(completedDeck(deckId, cards.length));
    return;
  }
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
