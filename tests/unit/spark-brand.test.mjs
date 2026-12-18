import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const bytes = p => readFileSync(new URL("../../" + p, import.meta.url));

test("Spark assets share a canonical vector and Windows has multiple icon sizes", () => {
  const mark = bytes("src/assets/comet/spark.svg").toString();
  const tile = bytes("public/app-icons/spark.svg").toString();
  const path = mark.match(/<path[^>]+>/)?.[0];
  assert.ok(path && tile.includes(path));
  assert.equal(bytes("public/logo.svg").toString(), tile);
  const icon = bytes("src-tauri/icons/icon.ico");
  assert.equal(icon.readUInt16LE(2), 1);
  const count = icon.readUInt16LE(4);
  const sizes = new Set(Array.from({length:count}, (_,i) => icon[6+i*16] || 256));
  for (const size of [16,32,48,256]) assert.ok(sizes.has(size), "missing ICO size " + size);
  assert.deepEqual(bytes("src-tauri/icons/icon.png"), bytes("public/app-icons/spark-512.png"));
  assert.deepEqual(bytes("src-tauri/icons/128x128@2x.png"), bytes("public/app-icons/spark.png"));
});
