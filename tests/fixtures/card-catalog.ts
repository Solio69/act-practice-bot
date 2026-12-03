import { join, resolve } from "node:path";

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

const originalPng = Uint8Array.fromBase64(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGM4EaX8HwAFeAJFKDNdBQAAAABJRU5ErkJggg==",
);
const originalHash =
  "67fe8c8e74e0bb354b85881b1d132313eed68b8eaff5f970a0609550944519a0";
const replacementPng = Uint8Array.fromBase64(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNQjjrxHwAELgJFuNVmlAAAAABJRU5ErkJggg==",
);
const replacementHash =
  "cc956aca49768f763fef7a8cd47bd0449af05e7fd05bb20f05ccbf3f8f5a96db";
const invalidPng = Uint8Array.of(0, 1, 2);
const iendChunkLength = 12;
const truncatedPng = originalPng.slice(0, -iendChunkLength);
const idatDataOffset = 41;
const corruptedPng = originalPng.with(
  idatDataOffset,
  originalPng[idatDataOffset] ^ 1,
);
const fileNodeType = "file";
const pngExtension = ".png";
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
    const basename = `${filenamePrefix} - ${title}${pngExtension}`;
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
        storage_path: `${deck}/${id}/${originalHash}${pngExtension}`,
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

const firstTestPath = [...images.keys()].find((path) =>
  path.startsWith(join(projectRoot, decks.test.folder))
)!;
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
const editedStoragePath = `test/O01/${replacementHash}${pngExtension}`;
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
