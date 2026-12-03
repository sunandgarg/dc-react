import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
await import('/opt/dc-react/app/backend/src/database-url.mjs');

const require = createRequire('/opt/dc-react/app/backend/package.json');
const mysql = require('mysql2/promise');
const slug = 'kr-mangalam-university-gurgaon';
const source = JSON.parse(await readFile('/tmp/krmu-fees-2026-27.json', 'utf8'));
if (source.length !== 89 || source.filter(row => row.course_group === 'B.E. / B.Tech').length !== 14) {
  throw new Error('Source fee count or B.Tech grouping changed');
}

const db = await mysql.createConnection(process.env.DATABASE_URL);
try {
  await db.beginTransaction();
  const [old] = await db.query('SELECT * FROM course_fees WHERE college_slug = ? FOR UPDATE', [slug]);
  const updatingPublishedRows = old.length === 89 && old.every(row => row.year === '2026-27')
    && source.every(row => old.some(current => current.course_name === row.course_name && Number(current.fee_amount) === row.fee_amount));
  if (!updatingPublishedRows && (old.length !== 83 || old.some(row => row.year !== '2027'))) {
    throw new Error(`KRMU production fees changed since review: ${old.length} rows; stopped without replacing them`);
  }
  await mkdir('/opt/dc-react/backups', { recursive: true });
  const backup = `/opt/dc-react/backups/krmu-course-fees-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  await writeFile(backup, JSON.stringify(old, null, 2));
  const oldSlugByName = new Map(old.map(row => [String(row.course_name).toLowerCase().replace(/[^a-z0-9]+/g, ''), row.course_slug]));
  if (updatingPublishedRows) {
    for (const row of source) {
      await db.query('UPDATE course_fees SET specialization = ? WHERE college_slug = ? AND course_name = ?', [row.specialization, slug, row.course_name]);
    }
  } else {
    await db.query('DELETE FROM course_fees WHERE college_slug = ?', [slug]);
  const values = source.map(row => [
    randomUUID(), slug,
    oldSlugByName.get(row.course_name.toLowerCase().replace(/[^a-z0-9]+/g, '')) || `${row.course_name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 150)}-${row.number}`,
    row.course_name, row.course_group, row.specialization, row.academic_level,
    row.duration, row.fee_amount, row.fee_type, row.year, new Date(),
  ]);
  await db.query('INSERT INTO course_fees (id, college_slug, course_slug, course_name, course_group, specialization, academic_level, duration, fee_amount, fee_type, year, created_at) VALUES ?', [values]);
  }
  const [[check]] = await db.query('SELECT COUNT(*) AS total, SUM(course_group = ?) AS btech FROM course_fees WHERE college_slug = ?', ['B.E. / B.Tech', slug]);
  if (check.total !== 89 || Number(check.btech) !== 14) throw new Error('Post-insert verification failed');
  await db.commit();
  console.log(JSON.stringify({ mode: updatingPublishedRows ? 'corrected specializations' : 'replaced old fees', previous: old.length, published: check.total, btech: Number(check.btech), backup }));
} catch (error) {
  await db.rollback();
  throw error;
} finally {
  await db.end();
}
