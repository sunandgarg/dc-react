// Database triggers cover manual, bulk, review-approved and Studio writes alike.
// No backfill guesses: existing public rows with unknown publication dates stay null.
export const articlePublicationTriggers = [
  ["trg_article_publication_insert_v1", `CREATE TRIGGER \`trg_article_publication_insert_v1\`
    BEFORE INSERT ON \`articles\` FOR EACH ROW
    SET NEW.published_at = IF(NEW.status = 'Published' AND NEW.is_active = 1, UTC_TIMESTAMP(3), NULL)`],
  ["trg_article_publication_update_v1", `CREATE TRIGGER \`trg_article_publication_update_v1\`
    BEFORE UPDATE ON \`articles\` FOR EACH ROW
    BEGIN
      IF OLD.published_at IS NOT NULL THEN
        SET NEW.published_at = OLD.published_at;
      ELSEIF NOT (OLD.status = 'Published' AND OLD.is_active = 1)
        AND NEW.status = 'Published' AND NEW.is_active = 1 THEN
        SET NEW.published_at = UTC_TIMESTAMP(3);
      ELSE
        SET NEW.published_at = NULL;
      END IF;
    END`],
];

export async function ensureArticlePublicationTimestamps(client, executeSql, report) {
  const columns = await client.$queryRawUnsafe(
    "SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'articles' AND column_name = 'published_at'",
  );
  if (!columns.length) {
    await client.$executeRawUnsafe("ALTER TABLE `articles` ADD COLUMN `published_at` DATETIME(3) NULL");
    report.createdRuntimeColumns.push("articles.published_at");
  }
  const triggers = await client.$queryRawUnsafe(
    "SELECT TRIGGER_NAME AS triggerName FROM information_schema.triggers WHERE trigger_schema = DATABASE() AND event_object_table = 'articles'",
  );
  const existing = new Set(triggers.map((row) => row.triggerName));
  for (const [name, sql] of articlePublicationTriggers) {
    if (existing.has(name)) continue;
    await executeSql(sql);
    report.createdTriggers.push(name);
  }
}
