import { join, resolve } from "node:path";

import { HTTP_METHOD, HTTP_STATUS } from "../../src/lib/http.ts";
import { cornerProfiles } from "./card-corners.ts";
import { cardPngExtension, cardPngSamples } from "./card-png.ts";

const projectName = "ACT практики бот";
export const projectRoot = resolve("fixture-vault", projectName);
const decks = {
  original: {
    canvas: "docs/Оригинальный набор.canvas",
    folder: "files/cards",
    nodePrefix: "act-card-",
  },
  test: {
    canvas: "docs/Тестовый набор.canvas",
    folder: "docs/test-cards",
    nodePrefix: "test-card-",
  },
} as const;
type FixtureDeck = keyof typeof decks;

const groups = [
  { deck: "original", prefix: "Y", category: "openness", count: 21 },
  { deck: "original", prefix: "B", category: "awareness", count: 19 },
  { deck: "original", prefix: "R", category: "engagement", count: 15 },
  {
    deck: "test",
    prefix: "O",
    category: "openness",
    count: 8,
    label: "Открытость",
  },
  {
    deck: "test",
    prefix: "M",
    category: "awareness",
    count: 8,
    label: "Осознанность",
  },
  {
    deck: "test",
    prefix: "V",
    category: "engagement",
    count: 8,
    label: "Вовлечённость",
  },
] as const;

const { initial, revised } = cardPngSamples;
const { bytes: originalPng, hash: originalHash } = initial;
const { bytes: replacementPng, hash: replacementHash } = revised;
const invalidPng = Uint8Array.of(0, 1, 2);
const iendChunkLength = 12;
const truncatedPng = originalPng.slice(0, -iendChunkLength);
const idatDataOffset = 41;
const corruptedPng = originalPng.with(
  idatDataOffset,
  originalPng[idatDataOffset] ^ 1,
);
const fileNodeType = "file";
const nodeBounds = { x: 0, y: 0, width: 720, height: 1080 };
const cardNodes = { original: [], test: [] } as Record<
  FixtureDeck,
  { id: string; type: string; file: string }[]
>;
const images = new Map<string, Uint8Array<ArrayBuffer>>();
function buildCardGroup(group: (typeof groups)[number]) {
  const { deck, prefix, category, count } = group;
  const { folder, nodePrefix } = decks[deck];
  return Array.from({ length: count }, (_, index) => {
    const id = `${prefix}${String(index + 1).padStart(2, "0")}`;
    const title = `Учебный пример ${id} - проверка импорта`;
    const filenamePrefix = "label" in group ? group.label : id;
    const basename = `${filenamePrefix} - ${title}${cardPngExtension}`;
    const file = `${folder}/${basename}`;
    cardNodes[deck].push({
      id: `${nodePrefix}${id}`,
      type: fileNodeType,
      file: `${projectName}/${file}`,
      ...nodeBounds,
    });
    images.set(join(projectRoot, folder, basename), originalPng);
    return {
      entry: {
        deck_id: deck,
        id,
        title,
        category,
        storage_path: `${deck}/${id}/${originalHash}${cardPngExtension}`,
      },
      png: originalPng,
    };
  });
}
const cardImports = groups.flatMap(buildCardGroup);

const canvasNote = { id: "note", type: "text", text: "Учебная колода" };
function canvasContents(nodes: readonly unknown[]): string {
  return JSON.stringify({ nodes: [canvasNote, ...nodes], edges: [] });
}

const originalCanvas = join(projectRoot, decks.original.canvas);
const testCanvas = join(projectRoot, decks.test.canvas);
const canvases = new Map([
  [originalCanvas, canvasContents(cardNodes.original)],
  [testCanvas, canvasContents(cardNodes.test)],
]);
export const catalogSource = { canvases, images };
export const catalogExpected = {
  cards: cardImports,
  total: 79,
};

export const testOnlyCatalog = {
  deckId: "test",
  source: {
    canvases: new Map([[testCanvas, canvasContents(cardNodes.test)]]),
    images,
  },
  cards: cardImports.filter(({ entry }) => entry.deck_id === "test"),
} as const;

const deckArgument = "--deck";
const unknownDeck = "other";
export const cardImportArguments = {
  accepted: [
    { args: [projectRoot], selection: { projectRoot } },
    {
      args: [projectRoot, deckArgument, "test"],
      selection: { projectRoot, deckId: "test" },
    },
    {
      args: [projectRoot, deckArgument, "original"],
      selection: { projectRoot, deckId: "original" },
    },
  ],
  rejected: [
    [],
    [projectRoot, unknownDeck],
    [projectRoot, deckArgument],
    [projectRoot, deckArgument, unknownDeck],
    [projectRoot, deckArgument, "test", unknownDeck],
  ],
  error: /npm run cards:import/u,
} as const;

const firstTestPath = [...images.keys()].find((path) =>
  path.startsWith(join(projectRoot, decks.test.folder))
)!;
const [cornerCard] = cornerProfiles;
export const roundedCardSource = {
  source: {
    canvases,
    images: new Map([...images, [firstTestPath, cornerCard.source]]),
  },
  deckId: "test",
  cardId: "O01",
  expectedPixels: cornerCard.expected,
  original: cornerCard.source,
};
const extraPngPath = join(projectRoot, decks.test.folder, "Лишний файл.png");
const [firstTestNode, secondTestNode, ...otherTestNodes] = cardNodes.test;
const missingTestNode = [secondTestNode, ...otherTestNodes];
const repeatedTestId = [
  firstTestNode,
  { ...secondTestNode, id: firstTestNode.id },
  ...otherTestNodes,
];
const repeatedTestFile = [
  firstTestNode,
  { ...secondTestNode, file: firstTestNode.file },
  ...otherTestNodes,
];
const invalidFilePath = `${projectName}/${decks.test.folder}/../Чужой файл.png`;
const invalidTestFile = [
  { ...firstTestNode, file: invalidFilePath },
  secondTestNode,
  ...otherTestNodes,
];

function withTestNodes(nodes: readonly unknown[]) {
  return new Map([...canvases, [testCanvas, canvasContents(nodes)]]);
}

const { nodePrefix: testNodePrefix } = decks.test;
const invalidTestIds = ["O00", "O09", "O1", "O001"] as const;
const invalidIdSources = invalidTestIds.map((id) => ({
  title: `каталог отклоняет ID вне диапазона или формата группы (${id})`,
  canvases: withTestNodes([
    { ...firstTestNode, id: `${testNodePrefix}${id}` },
    secondTestNode,
    ...otherTestNodes,
  ]),
  images,
}));

export const invalidCatalogSources = [
  ...invalidIdSources,
  {
    title: "каталог отклоняет пропущенную ссылку",
    canvases: withTestNodes(missingTestNode),
    images,
  },
  {
    title: "каталог отклоняет повтор ID карты",
    canvases: withTestNodes(repeatedTestId),
    images,
  },
  {
    title: "каталог отклоняет повтор пути к PNG",
    canvases: withTestNodes(repeatedTestFile),
    images,
  },
  {
    title: "каталог отклоняет ссылку за пределы папки карт",
    canvases: withTestNodes(invalidTestFile),
    images,
  },
  {
    title: "каталог отклоняет отсутствующий PNG",
    canvases,
    images: new Map([...images].filter(([path]) => path !== firstTestPath)),
  },
  {
    title: "каталог отклоняет лишний PNG без ссылки",
    canvases,
    images: new Map([...images, [extraPngPath, originalPng]]),
  },
  {
    title: "каталог отклоняет файл с неверной PNG-сигнатурой",
    canvases,
    images: new Map([...images, [firstTestPath, invalidPng]]),
  },
  {
    title: "каталог отклоняет обрезанный PNG с правильной сигнатурой",
    canvases,
    images: new Map([...images, [firstTestPath, truncatedPng]]),
  },
  {
    title: "каталог отклоняет PNG с повреждённым CRC блока",
    canvases,
    images: new Map([...images, [firstTestPath, corruptedPng]]),
  },
] as const;

const firstTestCard = cardImports.find(({ entry: { deck_id } }) =>
  deck_id === "test"
)!;
const editedStoragePath = `test/O01/${replacementHash}${cardPngExtension}`;
export const updatedPngSource = {
  source: {
    canvases,
    images: new Map([...images, [firstTestPath, replacementPng]]),
  },
  before: firstTestCard.entry.storage_path,
  after: editedStoragePath,
  png: replacementPng,
};

const firstImportPath = cardImports[0].entry.storage_path;
const lastImportPath = cardImports.at(-1)!.entry.storage_path;
export const publicationOperation = {
  bucket: "bucket",
  upload: "upload",
  download: "download",
  mismatch: "mismatch",
} as const;
const { bucket, upload, download, mismatch } = publicationOperation;

export const catalogFailures = {
  bucket: {
    title: "открытый бакет блокирует импорт",
    operation: bucket,
    message: "Бакет доступен публично",
  },
  afterFirstUploads: [
    {
      title: "ошибка загрузки блокирует публикацию каталога",
      operation: upload,
      path: lastImportPath,
      message: "Загрузка PNG отклонена",
    },
    {
      title: "ошибка чтения копии блокирует публикацию каталога",
      operation: download,
      path: lastImportPath,
      message: "Чтение копии PNG отклонено",
    },
    {
      title: "несовпадающие байты копии блокируют публикацию каталога",
      operation: mismatch,
      path: lastImportPath,
      message: "Байты PNG не совпадают",
    },
  ],
  firstImportPath,
  mismatchedBytes: replacementPng,
  missingSource: "Синтетический исходник отсутствует",
  missingObject: "Копия ещё не загружена",
} as const;

const localApiOrigin = "http://127.0.0.1:55321";
export const catalogApiUrls = {
  localApiOrigin,
  localApiUrl: `${localApiOrigin}/`,
  rejectedUrls: [
    "http://[masked-example",
    "https://example.invalid",
    "http://masked-user:masked-example@127.0.0.1:55321",
    `${localApiOrigin}/rest/v1`,
    `${localApiOrigin}?key=masked-example`,
  ],
  invalidUrlMessage: "Для импорта нужен локальный Supabase на 127.0.0.1.",
} as const;

const { GET } = HTTP_METHOD;
const { OK, UNAUTHORIZED } = HTTP_STATUS;
const catalogProbeKey = "fixture-catalog-service-key";
const probeRestPath = "rest/v1/act_cards?select=id&limit=1";
const populatedResult = [{ id: "O01" }];
const catalogProbeError = {
  message: "Не удалось прочитать локальный каталог карт.",
};

export const catalogProbe = {
  key: catalogProbeKey,
  request: {
    url: `${localApiOrigin}/${probeRestPath}`,
    method: GET,
    keyHeader: "apikey",
    redirect: "error",
  },
  successes: [
    {
      title: "проверка видит непустой каталог",
      body: JSON.stringify(populatedResult),
      status: OK,
      result: true,
    },
    {
      title: "проверка видит пустой каталог",
      body: "[]",
      status: OK,
      result: false,
    },
  ],
  failures: [
    {
      title: "ошибка REST не считается пустым каталогом",
      body: JSON.stringify({ message: catalogProbeKey }),
      status: UNAUTHORIZED,
    },
    {
      title: "повреждённый JSON не считается пустым каталогом",
      body: "[",
      status: OK,
    },
    {
      title: "неверная форма ответа не считается пустым каталогом",
      body: JSON.stringify({ id: 1 }),
      status: OK,
    },
    {
      title: "неверная строка не считается непустым каталогом",
      body: JSON.stringify([{ id: null }]),
      status: OK,
    },
    {
      title: "ID вне формата карточки не считается подтверждением каталога",
      body: JSON.stringify([{ id: "?" }]),
      status: OK,
    },
  ],
  error: catalogProbeError,
} as const;
