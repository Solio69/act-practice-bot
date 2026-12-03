import { createHash } from "node:crypto";
import { basename, resolve } from "node:path";

import type { CardCatalogEntry } from "../src/types/card-catalog.ts";
import { DECK_ID, type DeckId } from "../src/types/deck.ts";
import { isRecord, isString } from "../src/lib/validation.ts";
import { isIntactPng } from "./card-png.ts";
import {
  CANVAS_FILE_NODE,
  CANVAS_PATH_SEPARATOR,
  CARD_ID_DIGITS,
  CARD_ID_PADDING,
  CARD_SOURCES,
  CARD_TITLE_SEPARATOR,
  IMAGE_HASH_ALGORITHM,
  IMAGE_HASH_ENCODING,
  IMPORT_CARDS_COPY,
  PNG_EXTENSION,
  VAULT_PROJECT_FOLDER,
} from "./import-cards.constants.ts";

const decks = Object.values(DECK_ID);
const { length: titleSeparatorLength } = CARD_TITLE_SEPARATOR;
const { length: pngExtensionLength } = PNG_EXTENSION;
const {
  invalidCanvas,
  invalidInventory,
  invalidCard,
  invalidPng,
  imageMismatch,
} = IMPORT_CARDS_COPY;

export interface CardSourceFiles {
  readTextFile(path: string): Promise<string>;
  readFile(path: string): Promise<Uint8Array<ArrayBuffer>>;
  listPngs(path: string): Promise<readonly string[]>;
}

export interface CardImport {
  entry: CardCatalogEntry;
  png: Uint8Array<ArrayBuffer>;
}

export interface CatalogPublisher {
  assertPrivateBucket(): Promise<void>;
  upload(path: string, png: Uint8Array<ArrayBuffer>): Promise<void>;
  download(path: string): Promise<Uint8Array<ArrayBuffer>>;
  upsert(entries: readonly CardCatalogEntry[]): Promise<void>;
}

function readCanvasNodes(text: string, deckId: DeckId): unknown[] {
  try {
    const parsed: unknown = JSON.parse(text);
    if (isRecord(parsed)) {
      const { nodes } = parsed;
      if (Array.isArray(nodes)) return nodes;
    }
  } catch {
    throw new Error(invalidCanvas(deckId));
  }
  throw new Error(invalidCanvas(deckId));
}

async function readDeck(
  projectRoot: string,
  deckId: DeckId,
  { readTextFile, readFile, listPngs }: CardSourceFiles,
): Promise<CardImport[]> {
  const { canvas, directory, nodePrefix, groups } = CARD_SOURCES[deckId];
  const { length: nodePrefixLength } = nodePrefix;
  const canvasPath = resolve(projectRoot, canvas);
  const pngDirectory = resolve(projectRoot, directory);
  const text = await readTextFile(canvasPath).catch(() => {
    throw new Error(invalidCanvas(deckId));
  });
  const nodes = readCanvasNodes(text, deckId);
  const fileNames = await listPngs(pngDirectory).catch(() => {
    throw new Error(invalidInventory(deckId));
  });
  const unusedFiles = new Set(fileNames);
  const filePrefix =
    `${VAULT_PROJECT_FOLDER}${CANVAS_PATH_SEPARATOR}${directory}${CANVAS_PATH_SEPARATOR}`;
  const { length: filePrefixLength } = filePrefix;
  const expected = new Map<string, (typeof groups)[number]>();
  for (const group of groups) {
    const { letter, count } = group;
    for (let number = 1; number <= count; number++) {
      const id = `${letter}${
        String(number).padStart(CARD_ID_DIGITS, CARD_ID_PADDING)
      }`;
      expected.set(id, group);
    }
  }

  const cards: CardImport[] = [];
  for (const node of nodes) {
    if (!isRecord(node)) continue;
    const { type, id: nodeId, file } = node;
    if (type !== CANVAS_FILE_NODE) continue;

    const isExpectedNode = isString(nodeId) && nodeId.startsWith(nodePrefix);
    const isExpectedPath = isString(file) && file.startsWith(filePrefix);
    const isValidReference = isExpectedNode && isExpectedPath;
    if (!isValidReference) throw new Error(invalidCard(deckId));

    const id = nodeId.slice(nodePrefixLength);
    const group = expected.get(id);
    if (!group) throw new Error(invalidCard(deckId));

    const fileName = file.slice(filePrefixLength);
    const isListedFile = basename(fileName) === fileName &&
      unusedFiles.delete(fileName);
    if (!isListedFile) throw new Error(invalidInventory(deckId));
    const { category, sourceTitlePrefix } = group;
    const titleSeparatorIndex = fileName.indexOf(CARD_TITLE_SEPARATOR);
    const sourcePrefix = fileName.slice(0, titleSeparatorIndex);
    const isPngFileName = fileName.toLowerCase().endsWith(PNG_EXTENSION);
    const hasExpectedTitle = titleSeparatorIndex > 0 &&
      sourcePrefix === (sourceTitlePrefix ?? id);
    const isValidFileName = isPngFileName && hasExpectedTitle;
    if (!isValidFileName) throw new Error(invalidCard(deckId));

    const title = fileName.slice(
      titleSeparatorIndex + titleSeparatorLength,
      -pngExtensionLength,
    ).trim();
    if (!title) throw new Error(invalidCard(deckId));
    const png = await readFile(resolve(pngDirectory, fileName)).catch(() => {
      throw new Error(invalidPng(deckId, id));
    });
    if (!isIntactPng(png)) throw new Error(invalidPng(deckId, id));

    const hash = createHash(IMAGE_HASH_ALGORITHM).update(png).digest(
      IMAGE_HASH_ENCODING,
    );
    const storagePath = `${deckId}/${id}/${hash}${PNG_EXTENSION}`;
    cards.push({
      entry: {
        deck_id: deckId,
        id,
        category,
        title,
        storage_path: storagePath,
      },
      png,
    });
    expected.delete(id);
  }
  const isInventoryComplete = expected.size === 0 && unusedFiles.size === 0;
  if (!isInventoryComplete) throw new Error(invalidInventory(deckId));
  return cards;
}

export async function readCardCatalog(
  projectRoot: string,
  files: CardSourceFiles,
): Promise<CardImport[]> {
  const collections = await Promise.all(
    decks.map((deckId) => readDeck(projectRoot, deckId, files)),
  );
  return collections.flat();
}

export async function publishCardCatalog(
  cards: readonly CardImport[],
  { assertPrivateBucket, upload, download, upsert }: CatalogPublisher,
): Promise<void> {
  await assertPrivateBucket();
  for (const { entry: { storage_path: path }, png } of cards) {
    await upload(path, png);
    const uploaded = await download(path);
    const isUnchanged = uploaded.length === png.length &&
      png.every((byte, index) => byte === uploaded[index]);
    if (!isUnchanged) throw new Error(imageMismatch(path));
  }
  await upsert(cards.map(({ entry }) => entry));
}
