import { crc32 } from "node:zlib";

import {
  PNG_CHUNK_FIELD_BYTES,
  PNG_CHUNK_OVERHEAD,
  PNG_CHUNK_TYPE,
  PNG_HEADER_DATA_BYTES,
  PNG_SIGNATURE,
} from "./import-cards.constants.ts";

const { length: signatureLength } = PNG_SIGNATURE;
const { HEADER, IMAGE_DATA, END } = PNG_CHUNK_TYPE;
const decoder = new TextDecoder();

export function isIntactPng(png: Uint8Array): boolean {
  const hasSignature = PNG_SIGNATURE.every((byte, index) =>
    byte === png[index]
  );
  if (!hasSignature) return false;

  const { buffer, byteOffset, byteLength } = png;
  const bytes = new DataView(buffer, byteOffset, byteLength);
  let chunkOffset: number = signatureLength;
  let hasImageData = false;

  while (chunkOffset + PNG_CHUNK_OVERHEAD <= byteLength) {
    const dataLength = bytes.getUint32(chunkOffset);
    const typeOffset = chunkOffset + PNG_CHUNK_FIELD_BYTES;
    const dataOffset = typeOffset + PNG_CHUNK_FIELD_BYTES;
    const crcOffset = dataOffset + dataLength;
    const nextChunkOffset = crcOffset + PNG_CHUNK_FIELD_BYTES;
    if (nextChunkOffset > byteLength) return false;

    const type = decoder.decode(png.subarray(typeOffset, dataOffset));
    const isHeader = type === HEADER;
    const isFirstChunk = chunkOffset === signatureLength;
    if (isFirstChunk !== isHeader) return false;
    if (isHeader && dataLength !== PNG_HEADER_DATA_BYTES) return false;

    const checksum = crc32(png.subarray(typeOffset, crcOffset));
    if (checksum !== bytes.getUint32(crcOffset)) return false;

    const isEmptyLastChunk = dataLength === 0 && nextChunkOffset === byteLength;
    if (type === END) return hasImageData && isEmptyLastChunk;
    if (type === IMAGE_DATA && dataLength > 0) hasImageData = true;
    chunkOffset = nextChunkOffset;
  }
  return false;
}
