import type { DecodedPng } from "fast-png";

import { PNG_OPAQUE_ALPHA } from "./import-cards.constants.ts";

interface Corner {
  start: number;
  horizontalStep: number;
  verticalStep: number;
}

function paintCorner(
  { width, height, channels, data }: DecodedPng,
  { start, horizontalStep, verticalStep }: Corner,
  opaque: number,
): boolean {
  const alphaOffset = channels - 1;

  const findOpaque = (edge: number, step: number, limit: number) => {
    for (let distance = 0; distance <= limit; distance++) {
      const alpha = data[edge + distance * step + alphaOffset];
      if (alpha === opaque) return distance;
    }
  };

  const horizontalLimit = Math.floor(width / 2);
  const verticalLimit = Math.floor(height / 2);
  const horizontalReach = findOpaque(start, horizontalStep, horizontalLimit);
  const verticalReach = findOpaque(start, verticalStep, verticalLimit);
  if (!horizontalReach || !verticalReach) return false;

  const columnReaches = Array.from(
    { length: horizontalReach },
    (_, column) =>
      findOpaque(
        start + column * horizontalStep,
        verticalStep,
        verticalReach,
      ) ?? verticalReach,
  );
  const paintRow = (row: number): boolean => {
    const rowEdge = start + row * verticalStep;
    const frameDistance = findOpaque(rowEdge, horizontalStep, horizontalLimit);
    if (!frameDistance) return false;

    const frameIndex = rowEdge + frameDistance * horizontalStep;
    const columnLimit = Math.min(frameDistance, horizontalReach);
    let isRowChanged = false;
    for (let column = 0; column < columnLimit; column++) {
      if (row >= columnReaches[column]) continue;
      data.copyWithin(
        rowEdge + column * horizontalStep,
        frameIndex,
        frameIndex + channels,
      );
      isRowChanged = true;
    }
    return isRowChanged;
  };

  let isChanged = false;
  for (let row = 0; row < verticalReach; row++) {
    if (paintRow(row)) isChanged = true;
  }
  return isChanged;
}

export function fillCardCorners(image: DecodedPng): boolean {
  const { width, height, channels, depth } = image;
  if (depth !== 8 && depth !== 16) return false;

  const rowLength = width * channels;
  const rightEdge = rowLength - channels;
  const lastRow = (height - 1) * rowLength;
  const corners: readonly Corner[] = [
    { start: 0, horizontalStep: channels, verticalStep: rowLength },
    { start: rightEdge, horizontalStep: -channels, verticalStep: rowLength },
    { start: lastRow, horizontalStep: channels, verticalStep: -rowLength },
    {
      start: lastRow + rightEdge,
      horizontalStep: -channels,
      verticalStep: -rowLength,
    },
  ];
  const opaque = PNG_OPAQUE_ALPHA[depth];
  let isChanged = false;
  for (const corner of corners) {
    if (paintCorner(image, corner, opaque)) isChanged = true;
  }
  return isChanged;
}
