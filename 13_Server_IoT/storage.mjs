import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import mysql from 'mysql2/promise';

export async function openStorage({ mysqlUrl, sqlitePath = 'data/smartbin.sqlite' } = {}) {
  let sql;
  if (mysqlUrl) {
    const pool = mysql.createPool(mysqlUrl);
    sql = { run: (q, p) => pool.execute(q, p), all: async (q, p) => (await pool.execute(q, p))[0], close: () => pool.end() };
  } else {
    const { DatabaseSync } = await import('node:sqlite');
    if (sqlitePath !== ':memory:') mkdirSync(dirname(sqlitePath), { recursive: true });
    const db = new DatabaseSync(sqlitePath);
    sql = { run: (q, p = []) => db.prepare(q).run(...p), all: (q, p = []) => db.prepare(q).all(...p), close: () => db.close() };
  }

  try {
    for (const ddl of [
      `CREATE TABLE IF NOT EXISTS telemetry (
        bin_id VARCHAR(48) NOT NULL, at_ms BIGINT NOT NULL, session_key_hash CHAR(64) NOT NULL,
        seq BIGINT NOT NULL, fill_level INT, distance_cm DOUBLE, lid_status VARCHAR(8) NOT NULL,
        warning INT NOT NULL, sensor_ok INT NOT NULL, source VARCHAR(12) NOT NULL,
        PRIMARY KEY (bin_id, at_ms, session_key_hash, seq), UNIQUE (bin_id, session_key_hash, seq)
      )`,
      `CREATE TABLE IF NOT EXISTS events (
        id CHAR(36) PRIMARY KEY, bin_id VARCHAR(48) NOT NULL, at_ms BIGINT NOT NULL, kind VARCHAR(24) NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS commands (
        req_id CHAR(36) PRIMARY KEY, bin_id VARCHAR(48) NOT NULL, cmd VARCHAR(12) NOT NULL,
        at_ms BIGINT NOT NULL, finished_ms BIGINT, status VARCHAR(12) NOT NULL, detail VARCHAR(160)
      )`,
    ]) await sql.run(ddl);
  } catch (err) {
    await sql.close();
    throw err;
  }
  return sql;
}
