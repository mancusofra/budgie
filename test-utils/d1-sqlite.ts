import fs from 'node:fs';
import path from 'node:path';

import Database from 'better-sqlite3';

import type { D1Database, D1PreparedStatement } from '../server/src/d1';

/** In-memory SQLite behind the D1 API used by the server, with its migrations. */
export function createD1(): D1Database & { close: () => void } {
  const sqlite = new Database(':memory:');
  const dir = path.join(__dirname, '../server/migrations');
  for (const file of fs.readdirSync(dir).sort()) {
    sqlite.exec(fs.readFileSync(path.join(dir, file), 'utf8'));
  }
  const statement = (
    query: string,
    values: unknown[] = [],
  ): D1PreparedStatement & {
    exec: () => void;
  } => {
    const prepared = sqlite.prepare(query);
    const reader = prepared.reader;
    return {
      bind: (...v: unknown[]) => statement(query, v),
      first: async <T>() => (reader ? ((prepared.get(...values) as T) ?? null) : null),
      all: async <T>() => ({ results: (reader ? prepared.all(...values) : []) as T[] }),
      run: async () => (reader ? prepared.all(...values) : prepared.run(...values)),
      exec: () => (reader ? prepared.all(...values) : prepared.run(...values)),
    };
  };
  return {
    prepare: (query) => statement(query),
    batch: async (stmts) =>
      sqlite.transaction(() => stmts.map((s) => (s as never as { exec: () => unknown }).exec()))(),
    close: () => sqlite.close(),
  };
}
