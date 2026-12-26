import assert from "node:assert/strict";
import test from "node:test";
import mysql from "mysql2/promise";
import { ensureArticlePublicationTimestamps } from "../src/article-timestamps.mjs";

test("MySQL preserves publication history across every article lifecycle transition", { skip: !process.env.ARTICLE_TIMESTAMP_TEST_SOCKET }, async () => {
  // This optional integration test uses an isolated local database, never production.
  const db = `dc_article_times_${process.pid}_${Date.now()}`;
  const connection = await mysql.createConnection({ socketPath: process.env.ARTICLE_TIMESTAMP_TEST_SOCKET, user: "root", dateStrings: true });
  try {
    await connection.query(`CREATE DATABASE \`${db}\``);
    await connection.query(`USE \`${db}\``);
    await connection.query(`CREATE TABLE articles (
      id INT PRIMARY KEY, status VARCHAR(20) NOT NULL, is_active BOOLEAN NOT NULL,
      content TEXT, created_at DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3), updated_at DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3)
    )`);
    await connection.query("INSERT INTO articles (id,status,is_active,created_at,updated_at) VALUES (1,'Published',1,'2020-01-01','2020-01-02')");
    const client = {
      $queryRawUnsafe: async (sql) => (await connection.query(sql))[0],
      $executeRawUnsafe: async (sql) => (await connection.query(sql))[0],
    };
    const report = { createdRuntimeColumns: [], createdTriggers: [] };
    await ensureArticlePublicationTimestamps(client, (sql) => connection.query(sql), report);
    const row = async (id) => (await connection.execute("SELECT * FROM articles WHERE id = ?", [id]))[0][0];
    assert.equal((await row(1)).published_at, null);
    assert.match((await row(1)).updated_at, /^2020-01-02 00:00:00(?:\.000)?$/);
    await connection.query("UPDATE articles SET content='ordinary edit', published_at='2000-01-01' WHERE id=1");
    assert.equal((await row(1)).published_at, null, "editing legacy live content must not invent its publication time");

    await connection.query("INSERT INTO articles (id,status,is_active,published_at) VALUES (2,'Draft',0,'2000-01-01'),(3,'Published',1,'2000-01-01'),(4,'Published',0,NULL),(5,'Draft',0,NULL)");
    assert.equal((await row(2)).published_at, null, "duplicated or imported drafts cannot inherit a publication timestamp");
    assert.ok((await row(3)).published_at > "2026-01-01", "direct publication uses the database clock");
    assert.equal((await row(4)).published_at, null, "inactive content has not gone public");
    const created = (await row(2)).created_at;
    await connection.query("UPDATE articles SET status='Published',is_active=1 WHERE id IN (2,4,5)");
    for (const id of [2,4,5]) assert.ok((await row(id)).published_at, "bulk publish and activation record every row");
    const published = (await row(2)).published_at;
    await connection.query("UPDATE articles SET content='edited',published_at='2000-01-01' WHERE id=2");
    assert.equal((await row(2)).published_at, published);
    await connection.query("UPDATE articles SET status='Draft',is_active=0,published_at=NULL WHERE id=2");
    assert.equal((await row(2)).published_at, published);
    await connection.query("UPDATE articles SET status='Published',is_active=1 WHERE id=2");
    assert.equal((await row(2)).published_at, published, "republishing preserves the original recorded publication");
    assert.equal((await row(2)).created_at, created);
    await ensureArticlePublicationTimestamps(client, (sql) => connection.query(sql), report);
    assert.equal(report.createdTriggers.length, 2, "repeat migrations leave the triggers in place");
  } finally {
    await connection.query(`DROP DATABASE IF EXISTS \`${db}\``);
    await connection.end();
  }
});
