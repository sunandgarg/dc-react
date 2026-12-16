import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { renderSocialJpeg } from "../src/storage.mjs";

test("social preview converts an article WebP cover to a 1200 by 675 JPEG", async () => {
  const cover = await sharp({ create: { width: 1600, height: 900, channels: 4, background: { r: 30, g: 70, b: 120, alpha: 0.5 } } }).webp().toBuffer();
  const preview = await renderSocialJpeg(cover);
  assert.equal(preview[0], 0xff);
  assert.equal(preview[1], 0xd8);
  assert.deepEqual(await sharp(preview).metadata().then(({ format, width, height }) => ({ format, width, height })), {
    format: "jpeg", width: 1200, height: 675,
  });
});
