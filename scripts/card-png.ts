import { Buffer } from "node:buffer";
import { crc32 } from "node:zlib";
import { decode, encode } from "fast-png";

import { fillCardCorners } from "./card-corners.ts";
import {
  IMPORT_CARDS_COPY,
  PNG_CHUNK_FIELD_BYTES,
  PNG_CHUNK_OVERHEAD,
  PNG_CHUNK_TYPE,
  PNG_COLOR_TYPE_WITH_ALPHA,
  PNG_HEADER_COLOR_TYPE_OFFSET,
  PNG_HEADER_DATA_BYTES,
  PNG_SIGNATURE,
} from "./import-cards.constants.ts";

const { length: signatureLength } = PNG_SIGNATURE;
const { HEADER, IMAGE_DATA, ANIMATION_CONTROL, END } = PNG_CHUNK_TYPE;
const { invalidPngStructure } = IMPORT_CARDS_COPY;
const decoder = new TextDecoder();

interface PngChunk {
  type: string;
  data: Uint8Array;
  bytes: Uint8Array;
}

function readPngChunks(png: Uint8Array): PngChunk[] {
  const hasSignature = PNG_SIGNATURE.every((byte, index) =>
    byte === png[index]
  );
  if (!hasSignature) throw new Error(invalidPngStructure);

  const { buffer, byteOffset, byteLength } = png;
  const bytes = new DataView(buffer, byteOffset, byteLength);
  let chunkOffset: number = signatureLength;
  let hasImageData = false;
  const chunks: PngChunk[] = [];

  while (chunkOffset + PNG_CHUNK_OVERHEAD <= byteLength) {
    const dataLength = bytes.getUint32(chunkOffset);
    const typeOffset = chunkOffset + PNG_CHUNK_FIELD_BYTES;
    const dataOffset = typeOffset + PNG_CHUNK_FIELD_BYTES;
    const crcOffset = dataOffset + dataLength;
    const nextChunkOffset = crcOffset + PNG_CHUNK_FIELD_BYTES;
    if (nextChunkOffset > byteLength) throw new Error(invalidPngStructure);

    const type = decoder.decode(png.subarray(typeOffset, dataOffset));
    const isHeader = type === HEADER;
    const isFirstChunk = chunkOffset === signatureLength;
    const isExpectedHeader = isFirstChunk === isHeader &&
      (!isHeader || dataLength === PNG_HEADER_DATA_BYTES);
    if (!isExpectedHeader) throw new Error(invalidPngStructure);

    const checksum = crc32(png.subarray(typeOffset, crcOffset));
    if (checksum !== bytes.getUint32(crcOffset)) {
      throw new Error(invalidPngStructure);
    }

    chunks.push({
      type,
      data: png.subarray(dataOffset, crcOffset),
      bytes: png.subarray(chunkOffset, nextChunkOffset),
    });

    const isEndChunk = type === END;
    const isEmptyLastChunk = dataLength === 0 && nextChunkOffset === byteLength;
    if (isEndChunk && hasImageData && isEmptyLastChunk) return chunks;
    if (isEndChunk) break;
    if (type === IMAGE_DATA && dataLength > 0) hasImageData = true;
    chunkOffset = nextChunkOffset;
  }
  throw new Error(invalidPngStructure);
}

export function prepareTelegramCardPng(
  png: Uint8Array<ArrayBuffer>,
): Uint8Array<ArrayBuffer> {
  const chunks = readPngChunks(png);
  const [header] = chunks;
  const hasAlphaChannel = PNG_COLOR_TYPE_WITH_ALPHA.has(
    header.data[PNG_HEADER_COLOR_TYPE_OFFSET],
  );
  const isAnimated = chunks.some(({ type }) => type === ANIMATION_CONTROL);
  if (!hasAlphaChannel || isAnimated) return png;

  const image = decode(png);
  if (!fillCardCorners(image)) return png;

  const { width, height, depth, channels, data } = image;
  const encoded = encode({ width, height, depth, channels, data });
  const [newHeader, ...compressed] = readPngChunks(encoded);
  const firstImageData = chunks.findIndex(({ type }) => type === IMAGE_DATA);
  const before = chunks.slice(1, firstImageData);
  const imageData = compressed.filter(({ type }) => type === IMAGE_DATA);
  const after = chunks.slice(firstImageData + 1).filter(({ type }) =>
    type !== IMAGE_DATA
  );
  return Buffer.concat([
    Buffer.from(PNG_SIGNATURE),
    ...[newHeader, ...before, ...imageData, ...after].map(({ bytes }) => bytes),
  ]);
}
