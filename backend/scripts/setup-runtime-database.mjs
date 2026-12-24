import { spawnSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import "../src/database-url.mjs";
import { ensureLpEnquiryReceipts } from "../src/lp-enquiry.mjs";
import { ensureContentReviewTable } from "../src/content-review.mjs";
import { ensureArticleTranslationQueue } from "../src/article-translation-queue.mjs";
import { prisma as appPrisma } from "../src/db.mjs";

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL or DB_HOST/DB_USER/DB_PASSWORD/DB_NAME must be configured");
  process.exit(1);
}

function run(command, args) {
  const result = spawnSync(command, args, { env: process.env, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}

const prisma = new PrismaClient();
const existingSchema = await prisma.$queryRaw`
  SELECT 1
  FROM information_schema.tables
  WHERE table_schema = DATABASE()
    AND table_name = 'colleges'
    AND table_type = 'BASE TABLE'
  LIMIT 1
`;
await prisma.$disconnect();

if (!existingSchema.length) {
  run(process.execPath, ["./node_modules/prisma/build/index.js", "db", "push"]);
}
run(process.execPath, ["scripts/apply-mysql-parity.mjs"]);
// Run data cleanup explicitly; repeated full-table updates delay the serving database.
// Fail the deploy before reloading the serving API if required setup cannot finish.
try {
  await appPrisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS \`internal_ad_events\` (
    \`id\` CHAR(36) NOT NULL PRIMARY KEY,
    \`ad_id\` CHAR(36) NOT NULL,
    \`event_type\` VARCHAR(16) NOT NULL,
    \`page_url\` VARCHAR(500) NOT NULL,
    \`device\` VARCHAR(16) NOT NULL,
    \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    INDEX \`ix_internal_ad_events_time_ad\` (\`created_at\`, \`ad_id\`)
  )`);
  await ensureLpEnquiryReceipts(appPrisma);
  await ensureContentReviewTable();
  await ensureArticleTranslationQueue(appPrisma);
} finally {
  await appPrisma.$disconnect();
}
