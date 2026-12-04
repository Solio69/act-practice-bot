import assert from "node:assert/strict";
import { decode } from "fast-png";

import { prepareTelegramCardPng } from "../../scripts/card-png.ts";
import { cornerProfiles, opaqueCornerPng } from "../fixtures/card-corners.ts";

for (const { title, source, expected, width, height } of cornerProfiles) {
  Deno.test(`${title}: рамка продолжается в углах, остальные пиксели сохраняются`, () => {
    const original = source.slice();
    const prepared = prepareTelegramCardPng(source);
    const result = decode(prepared);
    assert.equal(result.width, width);
    assert.equal(result.height, height);
    assert.deepEqual(result.data, expected);
    assert.deepEqual(source, original);
    assert.deepEqual(prepareTelegramCardPng(prepared), prepared);
  });
}

Deno.test("непрозрачный PNG сохраняет исходные байты", () => {
  assert.deepEqual(prepareTelegramCardPng(opaqueCornerPng), opaqueCornerPng);
});
