import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { ensureArticlePublicationTimestamps } from "../src/article-timestamps.mjs";

test("publication schema setup is additive, repeatable and does not backdate existing rows", async () => {
  let columns = [], triggers = [];
  const writes = [];
  const client = {
    $queryRawUnsafe: async (sql) => sql.includes("information_schema.columns") ? columns : triggers,
    $executeRawUnsafe: async (sql) => writes.push(sql),
  };
  const report = { createdRuntimeColumns: [], createdTriggers: [] };
  await ensureArticlePublicationTimestamps(client, async (sql) => writes.push(sql), report);
  assert.deepEqual(report.createdRuntimeColumns, ["articles.published_at"]);
  assert.equal(report.createdTriggers.length, 2);
  assert.ok(writes.every((sql) => /^(ALTER TABLE|CREATE TRIGGER)/.test(sql)));
  columns = [{}];
  triggers = report.createdTriggers.map((triggerName) => ({ triggerName }));
  writes.length = 0;
  await ensureArticlePublicationTimestamps(client, async (sql) => writes.push(sql), report);
  assert.equal(writes.length, 0);
});

test("publication timestamp is nullable in both Prisma and the REST metadata", async () => {
  const metadata = JSON.parse(await readFile(new URL("../prisma/schema-metadata.json", import.meta.url), "utf8"));
  assert.equal(metadata.articles.fields.published_at.type, "DateTime");
  assert.equal(metadata.articles.fields.published_at.nullable, true);
  assert.equal(metadata.articles.fields.published_at.default, null);
  const schema = await readFile(new URL("../prisma/schema.prisma", import.meta.url), "utf8");
  assert.match(schema, /published_at\s+DateTime\?\s+@db.DateTime\(3\)/);
});
