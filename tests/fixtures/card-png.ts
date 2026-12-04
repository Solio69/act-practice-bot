export const cardPngMimeType = "image/png";
export const cardPngExtension = ".png";

function createPngSample(base64: string, hash: string) {
  const bytes = Uint8Array.fromBase64(base64);
  const photo = new Blob([bytes], { type: cardPngMimeType });
  return { bytes, hash, photo };
}

export const cardPngSamples = {
  initial: createPngSample(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGM4EaX8HwAFeAJFKDNdBQAAAABJRU5ErkJggg==",
    "67fe8c8e74e0bb354b85881b1d132313eed68b8eaff5f970a0609550944519a0",
  ),
  revised: createPngSample(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNQjjrxHwAELgJFuNVmlAAAAABJRU5ErkJggg==",
    "cc956aca49768f763fef7a8cd47bd0449af05e7fd05bb20f05ccbf3f8f5a96db",
  ),
} as const;
