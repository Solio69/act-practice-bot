import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { basename, dirname } from "node:path";
import { decode } from "fast-png";

import {
  type CardImport,
  type CardSourceFiles,
  type CatalogPublisher,
  publishCardCatalog,
  readCardCatalog,
} from "../../scripts/card-catalog.ts";
import { readCardImportArgs } from "../../scripts/import-cards.ts";
import {
  getLocalCatalogApiOrigin,
  hasCatalogEntries,
} from "../../src/lib/supabase/queries/catalog.ts";
import type { CardCatalogEntry } from "../../src/types/card-catalog.ts";
import {
  cardImportArguments,
  catalogApiUrls,
  catalogExpected,
  catalogFailures,
  catalogProbe,
  catalogSource,
  invalidCatalogSources,
  projectRoot,
  publicationOperation,
  roundedCardSource,
  testOnlyCatalog,
  updatedPngSource,
} from "../fixtures/card-catalog.ts";

const { bucket, upload, download, mismatch } = publicationOperation;
const { cards: expectedCards, total: totalCards } = catalogExpected;
const {
  bucket: bucketFailure,
  afterFirstUploads: copyFailures,
  firstImportPath,
  mismatchedBytes,
  missingSource,
  missingObject,
} = catalogFailures;
const { source: changedSource, before, after, png: changedBytes } =
  updatedPngSource;

function fromMap<T>(
  map: ReadonlyMap<string, T>,
  path: string,
  message: string,
) {
  const value = map.get(path);
  return value === undefined
    ? Promise.reject(new Error(message))
    : Promise.resolve(value);
}

function sourceFiles(
  { canvases, images }: typeof catalogSource,
): CardSourceFiles {
  return {
    readTextFile: (path) => fromMap(canvases, path, missingSource),
    readFile: (path) => fromMap(images, path, missingSource),
    listPngs: (path) =>
      Promise.resolve(
        [...images.keys()].filter((file) => dirname(file) === path).map((
          file,
        ) => basename(file)),
      ),
  };
}

function cardsByStoragePath(cards: readonly CardImport[]) {
  return new Map(cards.map((card) => [card.entry.storage_path, card]));
}

Deno.test("каталог сохраняет все ID, названия, категории и SHA-256 обеих колод", async () => {
  const cards = await readCardCatalog(projectRoot, sourceFiles(catalogSource));
  assert.equal(cards.length, totalCards);
  assert.deepEqual(
    cardsByStoragePath(cards),
    cardsByStoragePath(expectedCards),
  );
});

Deno.test("замена содержимого PNG меняет только путь и байты этой карты", async () => {
  const changedCards = await readCardCatalog(
    projectRoot,
    sourceFiles(changedSource),
  );
  const expected = cardsByStoragePath(expectedCards);
  const previous = expected.get(before)!;
  expected.delete(before);
  expected.set(after, {
    entry: { ...previous.entry, storage_path: after },
    png: changedBytes,
  });
  assert.equal(changedCards.length, totalCards);
  assert.deepEqual(cardsByStoragePath(changedCards), expected);
});

Deno.test("каталог использует хеш подготовленных байтов и сохраняет его при повторе", async () => {
  const { source, deckId, cardId, expectedPixels, original } =
    roundedCardSource;
  const files = sourceFiles(source);
  const cards = await readCardCatalog(projectRoot, files);
  const card = cards.find(({ entry }) =>
    entry.deck_id === deckId && entry.id === cardId
  );
  assert.ok(card);
  assert.notDeepEqual(card.png, original);
  assert.deepEqual(decode(card.png).data, expectedPixels);
  const hash = createHash("sha256").update(card.png).digest("hex");
  assert.equal(card.entry.storage_path, `${deckId}/${cardId}/${hash}.png`);
  assert.deepEqual(await readCardCatalog(projectRoot, files), cards);
});

for (const { title, canvases, images } of invalidCatalogSources) {
  Deno.test(title, async () => {
    const files = sourceFiles({ canvases, images });
    await assert.rejects(() => readCardCatalog(projectRoot, files));
  });
}

type PublicationFault = (typeof copyFailures)[number] | typeof bucketFailure;

function publisherFixture(fault?: PublicationFault) {
  const objects = new Map<string, Uint8Array<ArrayBuffer>>();
  const checkedPaths = new Set<string>();
  const publications: {
    entries: readonly CardCatalogEntry[];
    verified: Set<string>;
  }[] = [];
  const publisher: CatalogPublisher = {
    assertPrivateBucket: () =>
      fault?.operation === bucket
        ? Promise.reject(new Error(fault.message))
        : Promise.resolve(),
    upload: (path, png) => {
      const isUploadFailure = fault?.operation === upload &&
        path === fault.path;
      if (isUploadFailure) return Promise.reject(new Error(fault.message));
      objects.set(path, png.slice());
      return Promise.resolve();
    },
    download: (path) => {
      const isDownloadFailure = fault?.operation === download &&
        path === fault.path;
      if (isDownloadFailure) return Promise.reject(new Error(fault.message));
      checkedPaths.add(path);
      return fault?.operation === mismatch && path === fault.path
        ? Promise.resolve(mismatchedBytes)
        : fromMap(objects, path, missingObject);
    },
    upsert: (entries) => {
      publications.push({ entries, verified: new Set(checkedPaths) });
      checkedPaths.clear();
      return Promise.resolve();
    },
  };
  return { publisher, objects, publications };
}

Deno.test("импорт дважды публикует полный каталог после сверки всех копий", async () => {
  const { publisher, objects, publications } = publisherFixture();
  await publishCardCatalog(expectedCards, publisher);
  await publishCardCatalog(expectedCards, publisher);
  const expectedObjects = new Map(
    expectedCards.map((
      { entry: { storage_path }, png },
    ) => [storage_path, png]),
  );
  assert.deepEqual(objects, expectedObjects);
  assert.equal(publications.length, 2);
  const expectedEntries = expectedCards.map(({ entry }) => entry);
  const expectedPaths = new Set(expectedObjects.keys());
  for (const { entries, verified } of publications) {
    assert.deepEqual(entries, expectedEntries);
    assert.deepEqual(verified, expectedPaths);
  }
});

Deno.test("импорт тестовой колоды читает её без Canvas оригинала и публикует только её карты", async () => {
  const { deckId, source, cards: expected } = testOnlyCatalog;
  const cards = await readCardCatalog(projectRoot, sourceFiles(source), deckId);
  const { publisher, objects, publications } = publisherFixture();
  await publishCardCatalog(cards, publisher);
  const expectedEntries = expected.map(({ entry }) => entry);
  const expectedPaths = expectedEntries.map(({ storage_path }) => storage_path);
  assert.deepEqual([...objects.keys()], expectedPaths);
  assert.deepEqual(publications, [{
    entries: expectedEntries,
    verified: new Set(expectedPaths),
  }]);
});

Deno.test("выбор колоды сохраняет прежний вызов и отклоняет неполные или неизвестные аргументы", () => {
  const { accepted, rejected, error } = cardImportArguments;
  for (const { args, selection } of accepted) {
    assert.deepEqual(readCardImportArgs(args), selection);
  }
  for (const args of rejected) {
    assert.throws(() => readCardImportArgs(args), error);
  }
});

Deno.test(bucketFailure.title, async () => {
  const { publisher, objects, publications } = publisherFixture(bucketFailure);
  await assert.rejects(() => publishCardCatalog(expectedCards, publisher));
  assert.equal(objects.size, 0);
  assert.deepEqual(publications, []);
});

for (const fault of copyFailures) {
  Deno.test(fault.title, async () => {
    const { publisher, objects, publications } = publisherFixture(fault);
    await assert.rejects(() => publishCardCatalog(expectedCards, publisher));
    assert.ok(objects.has(firstImportPath));
    assert.deepEqual(publications, []);
  });
}

Deno.test("локальный URL принимается, остальные отклоняются без вывода переданной строки", () => {
  const { localApiOrigin, localApiUrl, rejectedUrls, invalidUrlMessage } =
    catalogApiUrls;
  assert.equal(getLocalCatalogApiOrigin(localApiUrl), localApiOrigin);
  for (const url of rejectedUrls) {
    assert.throws(() => getLocalCatalogApiOrigin(url), {
      message: invalidUrlMessage,
    });
  }
});

async function assertCatalogProbe(
  { body, status }: { body: string; status: number },
  verifyResult: (result: Promise<boolean>) => Promise<void>,
) {
  const { localApiUrl } = catalogApiUrls;
  const { key, request } = catalogProbe;
  const requests: Parameters<typeof fetch>[] = [];
  const controller = new AbortController();
  const fetchProbe: typeof fetch = (...incoming) => {
    requests.push(incoming);
    return Promise.resolve(new Response(body, { status }));
  };

  await verifyResult(
    hasCatalogEntries(localApiUrl, key, controller.signal, fetchProbe),
  );

  assert.equal(requests.length, 1);
  const [[target, init]] = requests;
  assert.ok(init);
  const { method, headers, redirect, signal } = init;
  assert.equal(String(target), request.url);
  assert.equal(method, request.method);
  assert.equal(new Headers(headers).get(request.keyHeader), key);
  assert.equal(redirect, request.redirect);
  assert.ok(signal instanceof AbortSignal);
  assert.equal(signal.aborted, false);
  controller.abort();
  assert.equal(signal.aborted, true);
}

for (const probeCase of catalogProbe.successes) {
  const { title, result: expected } = probeCase;
  Deno.test(title, () =>
    assertCatalogProbe(probeCase, async (result) => {
      assert.equal(await result, expected);
    }));
}

for (const probeCase of catalogProbe.failures) {
  Deno.test(
    probeCase.title,
    () =>
      assertCatalogProbe(
        probeCase,
        (result) => assert.rejects(() => result, catalogProbe.error),
      ),
  );
}
