/**
 * The subset of Cloudflare's D1 API the server uses, declared here so the
 * server needs no Cloudflare type packages (and can be tested with SQLite).
 */
export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  /** Runs the statements in one transaction. */
  batch(statements: D1PreparedStatement[]): Promise<unknown[]>;
}

export type Env = {
  DB: D1Database;
  /** How many vaults this server accepts (default 5): it's a personal server. */
  MAX_VAULTS?: string;
};
