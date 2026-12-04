import { encode } from "fast-png";

const width = 11;
const height = 11;
const channels = 4;
const opaque = 255;
const translucent = 116;
const interiorHole = [5, 5] as const;
const isolatedEdgeHole = [0, 5] as const;

const color = (x: number, y: number) => [64 + x * 4, 82 + y * 11, 92 + x + y];

function makeFixture(profile: readonly number[]) {
  const exteriorSpans: number[] = [];
  let previousSpan = width;
  for (const span of profile) {
    previousSpan = Math.min(previousSpan, span);
    exteriorSpans.push(previousSpan);
  }

  const source: number[] = [];
  const expected: number[] = [];
  const pixelCount = width * height;
  const [interiorX, interiorY] = interiorHole;
  const [edgeX, edgeY] = isolatedEdgeHole;
  for (let pixel = 0; pixel < pixelCount; pixel++) {
    const x = pixel % width;
    const y = Math.floor(pixel / width);
    const row = Math.min(y, height - 1 - y);
    const side = Math.min(x, width - 1 - x);
    const span = profile[row] ?? 0;
    const isCorner = side < span;
    const isInteriorHole = x === interiorX && y === interiorY;
    const isEdgeHole = x === edgeX && y === edgeY;
    const isTransparent = isCorner || isInteriorHole || isEdgeHole;
    const edgeAlpha = side === span - 1 ? translucent : 0;
    const alpha = isTransparent ? edgeAlpha : opaque;
    const pixelColor = color(x, y);
    source.push(...pixelColor, alpha);

    const isFilled = side < (exteriorSpans[row] ?? 0);
    const frameX = x < width / 2 ? span : width - 1 - span;
    expected.push(
      ...(isFilled ? color(frameX, y) : pixelColor),
      isFilled ? opaque : alpha,
    );
  }
  return {
    width,
    height,
    source: Uint8Array.from(
      encode({ width, height, channels, data: Uint8Array.from(source) }),
    ),
    expected: Uint8Array.from(expected),
  };
}

const opaqueData = Uint8Array.from([41, 52, 67, 255]);
export const opaqueCornerPng = Uint8Array.from(
  encode({ width: 1, height: 1, channels, data: opaqueData }),
);
export const cornerProfiles = [
  { title: "широкий радиус", ...makeFixture([4, 3, 1]) },
  { title: "малый радиус", ...makeFixture([2, 1]) },
  {
    title: "рамка соседнего ряда дальше внешнего скругления",
    ...makeFixture([2, 3, 1]),
  },
  {
    title: "прозрачность за непрозрачным участком края",
    ...makeFixture([4, 1, 3]),
  },
];
